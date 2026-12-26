import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import multer from 'multer';
import {
  buildServiceRequestItem,
  serviceRequestToSheetRow,
} from './src/services/serviceRequestHelpers';
import {
  aggregateQuizLeaderboard,
  buildQuizAttemptRecord,
  findRecoverableParticipants,
  mergeQuizAttempts,
  QuizLeaderboardSortKey,
  quizAttemptToSheetRow,
} from './src/services/quizLeaderboardHelpers';
import {
  assertSafeSubpath,
  extractYoutubeVideoId,
  sanitizeFilename,
  sanitizeFolderName,
} from './src/services/mediaStorageHelpers';
import {
  ServerMediaManager,
  getGalleryMediaType,
  isAllowedAudioFile,
} from './serverMediaManager';
import type { QuizAttemptRecord, SermonAudioItem, UserRole } from './src/types';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProduction = process.env.NODE_ENV === 'production';
const CACHE_TTL_MS = Math.max(
  15_000,
  Number.parseInt(process.env.PORTAL_CACHE_TTL_MS || '300000', 10) || 300_000
);
const FORCE_REFRESH_COOLDOWN_MS = 15_000;
const ALLOWED_GAS_HOSTS = new Set(['script.google.com', 'script.googleusercontent.com']);

interface PortalCacheEntry {
  data: Record<string, unknown>;
  fetchedAt: number;
}

let portalCache: PortalCacheEntry | null = null;
let lastAttemptAt = 0;

const quizDataDir = path.resolve(
  (process.env.QUIZ_DATA_DIR || '').trim() || path.resolve(process.cwd(), 'data')
);
const quizAttemptsFile = path.resolve(quizDataDir, 'quiz-attempts.json');

function loadQuizAttemptsFromDisk(): QuizAttemptRecord[] {
  try {
    if (!fs.existsSync(quizAttemptsFile)) return [];
    const raw = fs.readFileSync(quizAttemptsFile, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QuizAttemptRecord[]) : [];
  } catch {
    return [];
  }
}

function saveQuizAttemptsToDisk(attempts: QuizAttemptRecord[]): void {
  try {
    fs.mkdirSync(quizDataDir, { recursive: true });
    const tmpFile = `${quizAttemptsFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(attempts), 'utf8');
    fs.renameSync(tmpFile, quizAttemptsFile);
  } catch (err) {
    console.warn(
      'Unable to persist quiz attempts to disk:',
      err instanceof Error ? err.message : 'Unknown error'
    );
  }
}

let quizAttemptsStore: QuizAttemptRecord[] = loadQuizAttemptsFromDisk();
const mediaManager = new ServerMediaManager(quizDataDir);

// Run 6-month (180-day) cleanup on startup and every 12 hours for Galeri/<activity>/semua foto/
mediaManager.runStagingCleanup('auto');
setInterval(() => {
  mediaManager.runStagingCleanup('auto');
}, 12 * 60 * 60 * 1000).unref();

function extractBearerOrQueryToken(req: Request): string {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const headerToken = req.headers['x-media-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  const q = req.query.token;
  return typeof q === 'string' ? q.trim() : '';
}

function requireAdminRole(allowedRoles: Exclude<UserRole, 'jemaat'>[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const token = extractBearerOrQueryToken(req);
    const verified = mediaManager.verifyToken(token);
    if (!verified || !allowedRoles.includes(verified.role)) {
      return res.status(401).json({
        ok: false,
        error: 'Sesi admin berakhir atau tidak memiliki izin. Silakan login ulang di Dashboard.',
      });
    }
    return next();
  };
}

const audioUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(mediaManager.audioDir, { recursive: true });
      cb(null, mediaManager.audioDir);
    },
    filename: (_req, file, cb) => {
      const safe = sanitizeFilename(file.originalname);
      const ext = path.extname(safe) || '.mp3';
      const stem = path.basename(safe, ext);
      cb(null, `${new Date().toISOString().slice(0, 10)}-${stem}-${Date.now().toString(36)}${ext}`);
    },
  }),
  limits: { fileSize: 120 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!isAllowedAudioFile(file.originalname)) {
      cb(new Error('Format audio harus .mp3, .m4a, .aac, .ogg, atau .wav.'));
      return;
    }
    cb(null, true);
  },
});

const galleryStagingUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      try {
        const cleanFolder = sanitizeFolderName(decodeURIComponent(String(req.params.folder || '')));
        if (!cleanFolder) {
          cb(new Error('Nama folder kegiatan tidak valid.'), '');
          return;
        }
        mediaManager.ensureActivityFolder({ folderName: cleanFolder });
        const stagingDir = assertSafeSubpath(mediaManager.galeriDir, cleanFolder, 'semua foto');
        fs.mkdirSync(stagingDir, { recursive: true });
        cb(null, stagingDir);
      } catch (err) {
        cb(err instanceof Error ? err : new Error('Folder tidak valid'), '');
      }
    },
    filename: (_req, file, cb) => {
      const safe = sanitizeFilename(file.originalname);
      const ext = path.extname(safe) || '.jpg';
      const stem = path.basename(safe, ext);
      cb(null, `${stem}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}${ext}`);
    },
  }),
  limits: { fileSize: 100 * 1024 * 1024, files: 30 },
  fileFilter: (_req, file, cb) => {
    if (!getGalleryMediaType(file.originalname)) {
      cb(new Error('Format file harus foto (.jpg/.png/.webp) atau video (.mp4/.mov/.webm).'));
      return;
    }
    cb(null, true);
  },
});

function getValidatedGasUrl(action: 'pull' | 'raw' = 'pull'): string | null {
  const raw = (process.env.GOOGLE_APPS_SCRIPT_URL || '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_GAS_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    if (action === 'pull') {
      parsed.searchParams.set('action', 'pull');
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

const FALLBACK_BANK = [
  {
    devotion: {
      title: 'Kekuatan di Tengah Badai Kehidupan',
      scripture: 'Markus 4:39',
      content:
        'Ia bangun, menghardik angin itu dan berkata kepada danau itu: "Diam! Tenanglah!" Lalu angin itu reda dan danau itu menjadi teduh sekali. Yesus menyertai perahu kehidupan kita. Apapun badai pergumulan—baik ekonomi, kesehatan, maupun keluarga—Tuhan berkuasa mendatangkan ketenangan.',
      reflection: 'Sudahkah kita menyerahkan kekuatiran kita kepada Tuhan dalam doa hari ini?',
    },
    quiz: {
      question: 'Siapakah yang menenangkan badai di Danau Galilea bersama para murid?',
      options: ['Musa', 'Yesus Kristus', 'Elia', 'Daud'],
      correctAnswerIndex: 1,
      explanation:
        'Yesus Kristus menunjukkan kuasa-Nya atas alam semesta dengan menghardik angin dan danau hingga tenang.',
      bibleReference: 'Markus 4:39',
    },
  },
  {
    devotion: {
      title: 'Kasih yang Menyatukan dan Mengampuni',
      scripture: 'Kolose 3:14',
      content:
        'Dan di atas semuanya itu: kenakanlah kasih, sebagai pengikat yang mempersatukan. Sebagai jemaat GKI Viadolorosa Malatiulus, kasih Kristus adalah dasar persekutuan kita dalam melayani sesama di Klasis Sorong.',
      reflection: 'Bagaimana kita dapat menunjukkan kasih kepada sesama anggota jemaat minggu ini?',
    },
    quiz: {
      question: 'Menurut Surat Kolose 3:14, apakah pengikat yang mempersatukan orang percaya?',
      options: ['Kekayaan', 'Kasih', 'Kecerdasan', 'Kekuasaan'],
      correctAnswerIndex: 1,
      explanation:
        'Kasih adalah pengikat utama yang menyatukan tubuh Kristus dalam ikatan kesempurnaan.',
      bibleReference: 'Kolose 3:14',
    },
  },
  {
    devotion: {
      title: 'Harapan Baru di Setiap Pagi',
      scripture: 'Ratapan 3:22–23',
      content:
        'Tak berkesudahan kasih setia TUHAN, tak habis-habisnya rahmat-Nya, selalu baru tiap pagi; besar kesetiaan-Mu! Setiap hari baru mengingatkan kita akan kesetiaan Allah yang tak pernah gagal.',
      reflection: 'Sebutkan satu berkat baru yang Anda syukuri hari ini.',
    },
    quiz: {
      question: 'Berapa sering rahmat dan kasih setia Tuhan diperbaharui bagi umat-Nya?',
      options: ['Setiap tahun', 'Setiap bulan', 'Tiap pagi', 'Setiap hari sabat'],
      correctAnswerIndex: 2,
      explanation: 'Rahmat Tuhan selalu baru tiap pagi, membuktikan kesetiaan-Nya yang besar.',
      bibleReference: 'Ratapan 3:23',
    },
  },
];

function getDailyFallback() {
  const dayOfYear = Math.floor(
    (Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000
  );
  return FALLBACK_BANK[dayOfYear % FALLBACK_BANK.length];
}

function getDistDir(): string {
  const adjacent = path.resolve(__dirname, 'dist');
  if (fs.existsSync(adjacent)) return adjacent;
  return path.resolve(__dirname, '..', 'dist');
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
  const ai = geminiApiKey
    ? new GoogleGenAI({
        apiKey: geminiApiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      })
    : null;

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: isProduction ? 'production' : 'development',
      gasConfigured: Boolean(getValidatedGasUrl()),
      geminiConfigured: Boolean(ai),
      cacheAgeMs: portalCache ? Date.now() - portalCache.fetchedAt : null,
    });
  });

  // Read-only cached proxy for church data from Google Apps Script Web App.
  app.get('/api/portal-data', async (req, res) => {
    const gasUrl = getValidatedGasUrl();
    if (!gasUrl) {
      return res.json({
        ok: true,
        configured: false,
        data: null,
        message: 'URL Google Apps Script belum dipasang di .env server.',
      });
    }

    const now = Date.now();
    const forceRefresh = req.query.refresh === '1';
    const isFresh = portalCache && now - portalCache.fetchedAt < CACHE_TTL_MS;
    const isCooldownActive = now - lastAttemptAt < FORCE_REFRESH_COOLDOWN_MS;

    if (portalCache && (isFresh || (forceRefresh && isCooldownActive))) {
      return res.json({
        ok: true,
        configured: true,
        cached: true,
        data: portalCache.data,
        updatedAt: new Date(portalCache.fetchedAt).toISOString(),
        message: 'Data dimuat dari cache server gereja.',
      });
    }

    lastAttemptAt = now;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);

    try {
      const upstream = await fetch(gasUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!upstream.ok) {
        throw new Error(`HTTP ${upstream.status}`);
      }
      const json = (await upstream.json()) as { ok?: boolean; data?: Record<string, unknown> };
      if (!json?.data || typeof json.data !== 'object') {
        throw new Error('Format JSON Google Apps Script tidak sesuai');
      }
      portalCache = {
        data: json.data,
        fetchedAt: Date.now(),
      };
      return res.json({
        ok: true,
        configured: true,
        cached: false,
        data: portalCache.data,
        updatedAt: new Date(portalCache.fetchedAt).toISOString(),
        message: 'Data terbaru berhasil ditarik dari Google Sheets.',
      });
    } catch (err) {
      console.warn(
        'Google Sheets pull failed:',
        err instanceof Error ? err.message : 'Unknown error'
      );
      if (portalCache) {
        return res.json({
          ok: true,
          configured: true,
          cached: true,
          stale: true,
          data: portalCache.data,
          updatedAt: new Date(portalCache.fetchedAt).toISOString(),
          message: 'Menampilkan cache server terbaru karena Google Sheets sedang sibuk.',
        });
      }
      return res.status(502).json({
        ok: false,
        configured: true,
        data: null,
        message: 'Gagal menghubungi Google Apps Script saat ini.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  // Auto-save Layanan Jemaat submissions directly to Google Sheets via Google Apps Script
  app.post('/api/layanan-submit', async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    const rawCategory = typeof body?.category === 'string' ? body.category.trim() : '';
    if (rawCategory !== 'doa' && rawCategory !== 'sakit' && rawCategory !== 'sakramen') {
      return res.status(400).json({ ok: false, error: 'Kategori layanan tidak valid.' });
    }

    const applicantName = typeof body?.applicantName === 'string' ? body.applicantName.trim() : '';
    const contactPhone = typeof body?.contactPhone === 'string' ? body.contactPhone.trim() : '';
    const details = typeof body?.details === 'string' ? body.details.trim() : '';
    const wilayah = typeof body?.wilayah === 'string' ? body.wilayah.trim() : 'Rayon I · KSP 1';
    const serviceType = typeof body?.serviceType === 'string' ? body.serviceType.trim() : '';
    const careLocation = typeof body?.careLocation === 'string' ? body.careLocation.trim() : '';

    if (!applicantName || !contactPhone || !details) {
      return res.status(400).json({
        ok: false,
        error: 'Nama pemohon, nomor kontak, dan keterangan permohonan wajib diisi.',
      });
    }
    if (rawCategory === 'sakit' && !careLocation) {
      return res.status(400).json({
        ok: false,
        error: 'Lokasi perawatan / RS wajib diisi untuk laporan jemaat sakit.',
      });
    }

    const item = buildServiceRequestItem({
      category: rawCategory,
      serviceType,
      applicantName,
      contactPhone,
      wilayah,
      careLocation,
      details,
    });

    const gasUrl = getValidatedGasUrl('raw');
    if (!gasUrl) {
      return res.json({
        ok: true,
        configured: false,
        synced: false,
        item,
        message: 'Tersimpan lokal. URL Google Apps Script belum dipasang di server.',
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const upstream = await fetch(gasUrl, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'appendLayanan',
          writeToken: (process.env.GOOGLE_APPS_SCRIPT_WRITE_TOKEN || '').trim(),
          updatedAt: new Date().toISOString(),
          item,
          row: serviceRequestToSheetRow(item),
        }),
      });
      if (!upstream.ok) {
        throw new Error(`HTTP ${upstream.status}`);
      }
      const upstreamJson = (await upstream.json().catch(() => ({ ok: true }))) as {
        ok?: boolean;
        error?: string;
      };
      if (upstreamJson?.ok === false) {
        throw new Error(upstreamJson.error || 'Apps Script menolak permintaan.');
      }

      portalCache = null;
      return res.json({
        ok: true,
        configured: true,
        synced: true,
        item,
        message: 'Permohonan tersimpan otomatis ke tab Layanan Google Sheets.',
      });
    } catch (err) {
      console.warn(
        'Layanan Google Sheets append failed:',
        err instanceof Error ? err.message : 'Unknown error'
      );
      return res.status(502).json({
        ok: false,
        configured: true,
        synced: false,
        item,
        message: 'Gagal mengirim ke Google Sheets saat ini, data tetap tercatat lokal.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/quiz-leaderboard', (req, res) => {
    const rawStart = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
    const rawEnd = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';
    const startDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStart) ? rawStart : '';
    const endDate = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) ? rawEnd : '';
    const rayonFilter = typeof req.query.rayon === 'string' ? req.query.rayon.trim().slice(0, 40) : '';
    const rawSort = typeof req.query.sortBy === 'string' ? req.query.sortBy.trim() : '';
    const sortBy: QuizLeaderboardSortKey =
      rawSort === 'bestStreak' || rawSort === 'currentStreak' || rawSort === 'activeDays'
        ? rawSort
        : 'score';

    const cachedSheetKuis = Array.isArray(portalCache?.data?.Kuis)
      ? (portalCache.data.Kuis as QuizAttemptRecord[])
      : [];
    const merged = mergeQuizAttempts(quizAttemptsStore, cachedSheetKuis);
    if (merged.length !== quizAttemptsStore.length) {
      quizAttemptsStore = merged;
      saveQuizAttemptsToDisk(quizAttemptsStore);
    }

    const leaderboard = aggregateQuizLeaderboard(quizAttemptsStore, {
      startDate,
      endDate,
      rayonFilter,
      sortBy,
    });

    return res.json({
      ok: true,
      attempts: quizAttemptsStore.slice(0, 500),
      leaderboard,
    });
  });

  app.get('/api/quiz-recover', (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const wilayahFilter =
      typeof req.query.wilayah === 'string' ? req.query.wilayah.trim().slice(0, 80) : '';

    const cachedSheetKuis = Array.isArray(portalCache?.data?.Kuis)
      ? (portalCache.data.Kuis as QuizAttemptRecord[])
      : [];
    const merged = mergeQuizAttempts(quizAttemptsStore, cachedSheetKuis);
    if (merged.length !== quizAttemptsStore.length) {
      quizAttemptsStore = merged;
      saveQuizAttemptsToDisk(quizAttemptsStore);
    }

    const candidates = findRecoverableParticipants(quizAttemptsStore, {
      query,
      wilayahFilter,
      limit: 25,
    });

    return res.json({
      ok: true,
      candidates,
    });
  });

  app.post('/api/quiz-submit', async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    const fullName =
      typeof body?.fullName === 'string' ? body.fullName.trim().slice(0, 120) : '';
    const wilayah =
      typeof body?.wilayah === 'string' && body.wilayah.trim()
        ? body.wilayah.trim().slice(0, 80)
        : 'Rayon I · KSP 1';
    const participantId =
      typeof body?.participantId === 'string' ? body.participantId.trim().slice(0, 64) : '';
    const phone =
      typeof body?.phone === 'string' ? body.phone.trim().slice(0, 30) : '';
    const question =
      typeof body?.question === 'string' ? body.question.trim().slice(0, 300) : '';
    const bibleReference =
      typeof body?.bibleReference === 'string' ? body.bibleReference.trim().slice(0, 120) : '-';
    const isCorrect = body?.isCorrect === true;

    if (!fullName || typeof body?.isCorrect !== 'boolean') {
      return res.status(400).json({
        ok: false,
        error: 'Nama lengkap peserta dan status jawaban kuis wajib diisi.',
      });
    }

    const item = buildQuizAttemptRecord(
      {
        participant: {
          participantId,
          fullName,
          wilayah,
          phone: phone || undefined,
        },
        question,
        bibleReference,
        isCorrect,
      },
      quizAttemptsStore
    );

    quizAttemptsStore = mergeQuizAttempts(quizAttemptsStore, [item]);
    saveQuizAttemptsToDisk(quizAttemptsStore);

    const leaderboard = aggregateQuizLeaderboard(quizAttemptsStore);
    const gasUrl = getValidatedGasUrl('raw');
    if (!gasUrl) {
      return res.json({
        ok: true,
        configured: false,
        synced: false,
        item,
        leaderboard,
        message: 'Skor kuis tersimpan di server gereja.',
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const upstream = await fetch(gasUrl, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'appendKuis',
          writeToken: (process.env.GOOGLE_APPS_SCRIPT_WRITE_TOKEN || '').trim(),
          updatedAt: new Date().toISOString(),
          item,
          row: quizAttemptToSheetRow(item),
        }),
      });
      if (!upstream.ok) {
        throw new Error(`HTTP ${upstream.status}`);
      }
      const upstreamJson = (await upstream.json().catch(() => ({ ok: true }))) as {
        ok?: boolean;
        error?: string;
      };
      if (upstreamJson?.ok === false) {
        throw new Error(upstreamJson.error || 'Apps Script menolak permintaan.');
      }

      portalCache = null;
      return res.json({
        ok: true,
        configured: true,
        synced: true,
        item,
        leaderboard,
        message: 'Skor kuis tersimpan otomatis ke server & tab Kuis Google Sheets.',
      });
    } catch (err) {
      console.warn(
        'Kuis Google Sheets append failed:',
        err instanceof Error ? err.message : 'Unknown error'
      );
      return res.json({
        ok: true,
        configured: true,
        synced: false,
        item,
        leaderboard,
        message: 'Skor kuis tersimpan di server gereja (Google Sheets sedang sibuk).',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  // ---------------- ADMIN MEDIA AUTH ----------------
  app.post('/api/admin/auth', (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username || !password) {
      return res.status(400).json({ ok: false, error: 'Username dan kata sandi wajib diisi.' });
    }
    const authResult = mediaManager.authenticateAdmin(username, password);
    if (!authResult) {
      return res.status(401).json({ ok: false, error: 'Username atau kata sandi tidak sesuai.' });
    }
    return res.json({ ok: true, ...authResult });
  });

  app.post('/api/admin/passwords', requireAdminRole(['superuser']), (req, res) => {
    const updates = req.body as Record<string, unknown> | undefined;
    if (!updates || typeof updates !== 'object') {
      return res.status(400).json({ ok: false, error: 'Data pembaruan sandi tidak valid.' });
    }
    mediaManager.updateAdminPasswords({
      admin1: typeof updates.admin1 === 'string' ? updates.admin1 : undefined,
      admin2: typeof updates.admin2 === 'string' ? updates.admin2 : undefined,
      multimedia: typeof updates.multimedia === 'string' ? updates.multimedia : undefined,
      superuser: typeof updates.superuser === 'string' ? updates.superuser : undefined,
    });
    return res.json({ ok: true, message: 'Kata sandi server diperbarui.' });
  });

  // ---------------- WARTA SUARA MEDIA ROUTES ----------------
  app.get('/api/media/sermons', (_req, res) => {
    return res.json({
      ok: true,
      sermons: mediaManager.listSermons(),
    });
  });

  app.get('/api/media/audio/:filename', (req, res) => {
    try {
      const cleanName = sanitizeFilename(decodeURIComponent(req.params.filename || ''));
      if (!cleanName || !isAllowedAudioFile(cleanName)) {
        return res.status(400).json({ ok: false, error: 'Nama file audio tidak valid.' });
      }
      const target = assertSafeSubpath(mediaManager.audioDir, cleanName);
      if (!fs.existsSync(target)) {
        return res.status(404).json({ ok: false, error: 'File audio tidak ditemukan.' });
      }
      res.setHeader('Cache-Control', 'public, max-age=604800');
      return res.sendFile(target);
    } catch {
      return res.status(400).json({ ok: false, error: 'Permintaan file audio tidak valid.' });
    }
  });

  app.post(
    '/api/media/sermons/upload',
    requireAdminRole(['multimedia', 'superuser']),
    audioUpload.single('audio'),
    (req, res) => {
      const body = req.body as Record<string, unknown> | undefined;
      const title = typeof body?.title === 'string' ? body.title.trim() : '';
      const preacher = typeof body?.preacher === 'string' ? body.preacher.trim() : '';
      const dateLabel = typeof body?.dateLabel === 'string' ? body.dateLabel.trim() : '';
      const scripture = typeof body?.scripture === 'string' ? body.scripture.trim() : '-';
      const description = typeof body?.description === 'string' ? body.description.trim() : '';
      const rawCat = typeof body?.category === 'string' ? body.category.trim() : 'Khotbah Minggu';
      const category: SermonAudioItem['category'] =
        rawCat === 'Khotbah Unsur' || rawCat === 'Renungan Suara' ? rawCat : 'Khotbah Minggu';
      const durationSeconds = Math.max(
        60,
        Number.parseInt(String(body?.durationSeconds || '600'), 10) || 600
      );
      const rawKeyPoints = typeof body?.keyPoints === 'string' ? body.keyPoints : '';
      const keyPoints = rawKeyPoints
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const externalAudioUrl =
        typeof body?.externalAudioUrl === 'string' && /^https:\/\//i.test(body.externalAudioUrl.trim())
          ? body.externalAudioUrl.trim()
          : undefined;

      if (!title || !preacher || (!req.file && !externalAudioUrl)) {
        if (req.file && fs.existsSync(req.file.path)) {
          fs.unlinkSync(req.file.path);
        }
        return res.status(400).json({
          ok: false,
          error: 'Judul khotbah, nama pengkhotbah, dan file audio (.mp3/.m4a) wajib diisi.',
        });
      }

      const item = mediaManager.addUploadedSermon({
        title,
        category,
        preacher,
        dateLabel: dateLabel || new Date().toLocaleDateString('id-ID'),
        scripture,
        durationSeconds,
        description: description || `Rekaman ${category} di GKI Viadolorosa Malatiulus.`,
        keyPoints: keyPoints.length > 0 ? keyPoints : ['Dengarkan firman Tuhan dengan penuh syukur.'],
        filename: req.file?.filename,
        sizeBytes: req.file?.size,
        externalAudioUrl,
      });

      return res.json({
        ok: true,
        sermon: item,
        message: 'Rekaman khotbah tersimpan ke server CasaOS.',
      });
    }
  );

  app.delete(
    '/api/media/sermons/:id',
    requireAdminRole(['multimedia', 'superuser']),
    (req, res) => {
      const removed = mediaManager.deleteSermon(String(req.params.id || ''));
      if (!removed) {
        return res.status(404).json({ ok: false, error: 'Rekaman khotbah tidak ditemukan.' });
      }
      return res.json({ ok: true, message: 'Rekaman khotbah dihapus dari server.' });
    }
  );

  // ---------------- GALERI & MULTIMEDIA FOLDERS ROUTES ----------------
  app.get('/api/media/gallery-public', (_req, res) => {
    return res.json({
      ok: true,
      items: mediaManager.listPublicGalleryItems(),
    });
  });

  app.get('/api/media/gallery-files/:folder/:scope/:filename', (req, res) => {
    try {
      const cleanFolder = sanitizeFolderName(decodeURIComponent(req.params.folder || ''));
      const rawScope = String(req.params.scope || '');
      const cleanFile = sanitizeFilename(decodeURIComponent(req.params.filename || ''));
      if (!cleanFolder || !cleanFile || !getGalleryMediaType(cleanFile)) {
        return res.status(400).json({ ok: false, error: 'Parameter file galeri tidak valid.' });
      }

      if (rawScope === 'staging') {
        const token = extractBearerOrQueryToken(req);
        const verified = mediaManager.verifyToken(token);
        if (!verified) {
          return res.status(401).json({ ok: false, error: 'Akses pratinjau membutuhkan login Multimedia/Admin.' });
        }
        const target = assertSafeSubpath(mediaManager.galeriDir, cleanFolder, 'semua foto', cleanFile);
        if (!fs.existsSync(target)) {
          return res.status(404).json({ ok: false, error: 'File sementara tidak ditemukan.' });
        }
        res.setHeader('Cache-Control', 'private, max-age=3600');
        return res.sendFile(target);
      }

      if (rawScope === 'upload') {
        const target = assertSafeSubpath(mediaManager.galeriDir, cleanFolder, 'upload', cleanFile);
        if (!fs.existsSync(target)) {
          return res.status(404).json({ ok: false, error: 'File galeri tidak ditemukan.' });
        }
        res.setHeader('Cache-Control', 'public, max-age=604800');
        return res.sendFile(target);
      }

      return res.status(400).json({ ok: false, error: 'Scope folder galeri tidak dikenali.' });
    } catch {
      return res.status(400).json({ ok: false, error: 'Akses file galeri tidak valid.' });
    }
  });

  app.get(
    '/api/media/gallery/folders',
    requireAdminRole(['multimedia', 'superuser', 'admin1', 'admin2']),
    (_req, res) => {
      return res.json({
        ok: true,
        folders: mediaManager.listFolders(),
        storage: mediaManager.getStorageSummary(),
      });
    }
  );

  app.post(
    '/api/media/gallery/folders',
    requireAdminRole(['multimedia', 'superuser', 'admin1', 'admin2']),
    (req, res) => {
      try {
        const folderName = sanitizeFolderName(String(req.body?.folderName || ''));
        const category = typeof req.body?.category === 'string' ? req.body.category.trim() : 'Ibadah Raya';
        const dateLabel = typeof req.body?.dateLabel === 'string' ? req.body.dateLabel.trim() : '';
        if (!folderName) {
          return res.status(400).json({ ok: false, error: 'Nama kegiatan folder wajib diisi.' });
        }
        mediaManager.ensureActivityFolder({ folderName, category, dateLabel });
        return res.json({
          ok: true,
          folders: mediaManager.listFolders(),
          storage: mediaManager.getStorageSummary(),
          message: `Folder kegiatan "${folderName}" (sub-folder semua foto & upload) siap digunakan.`,
        });
      } catch (err) {
        return res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal membuat folder.',
        });
      }
    }
  );

  app.post(
    '/api/media/gallery/folders/:folder/staging',
    requireAdminRole(['multimedia', 'superuser', 'admin1', 'admin2']),
    galleryStagingUpload.array('files', 30),
    (req, res) => {
      try {
        const cleanFolder = sanitizeFolderName(decodeURIComponent(req.params.folder || ''));
        mediaManager.recordStagingUpload(cleanFolder);
        const uploadedCount = Array.isArray(req.files) ? req.files.length : 0;
        return res.json({
          ok: true,
          uploadedCount,
          folders: mediaManager.listFolders(),
          storage: mediaManager.getStorageSummary(),
          message: `${uploadedCount} file berhasil diunggah ke "${cleanFolder}/semua foto" (disimpan sementara 6 bulan).`,
        });
      } catch (err) {
        return res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal mengunggah file ke folder.',
        });
      }
    }
  );

  app.post(
    '/api/media/gallery/folders/:folder/publish',
    requireAdminRole(['multimedia', 'superuser', 'admin1', 'admin2']),
    (req, res) => {
      try {
        const cleanFolder = sanitizeFolderName(decodeURIComponent(req.params.folder || ''));
        const filenames = Array.isArray(req.body?.filenames)
          ? req.body.filenames.map((s: unknown) => String(s))
          : [];
        if (!cleanFolder || filenames.length === 0) {
          return res.status(400).json({ ok: false, error: 'Pilih minimal 1 file untuk ditayangkan ke Galeri.' });
        }
        const title = typeof req.body?.title === 'string' ? req.body.title : undefined;
        const caption = typeof req.body?.caption === 'string' ? req.body.caption : undefined;
        const category = typeof req.body?.category === 'string' ? req.body.category : undefined;
        const dateLabel = typeof req.body?.dateLabel === 'string' ? req.body.dateLabel : undefined;

        const result = mediaManager.publishFromStaging({
          folderName: cleanFolder,
          filenames,
          title,
          caption,
          category,
          dateLabel,
        });

        return res.json({
          ok: true,
          movedCount: result.movedCount,
          folders: mediaManager.listFolders(),
          items: mediaManager.listPublicGalleryItems(),
          storage: mediaManager.getStorageSummary(),
          message: `${result.movedCount} file pilihan dipindahkan ke "${cleanFolder}/upload" & tayang permanen di Galeri Jemaat.`,
        });
      } catch (err) {
        return res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal memindahkan file ke Galeri.',
        });
      }
    }
  );

  app.post(
    '/api/media/gallery/folders/:folder/youtube',
    requireAdminRole(['multimedia', 'superuser', 'admin1', 'admin2']),
    (req, res) => {
      try {
        const cleanFolder = sanitizeFolderName(decodeURIComponent(req.params.folder || ''));
        const rawUrl = typeof req.body?.youtubeUrl === 'string' ? req.body.youtubeUrl : '';
        const ytId = extractYoutubeVideoId(rawUrl);
        if (!cleanFolder || !ytId) {
          return res.status(400).json({
            ok: false,
            error: 'Masukkan tautan YouTube yang valid (youtube.com atau youtu.be).',
          });
        }
        const title = typeof req.body?.title === 'string' ? req.body.title : cleanFolder;
        const category = typeof req.body?.category === 'string' ? req.body.category : undefined;
        const dateLabel = typeof req.body?.dateLabel === 'string' ? req.body.dateLabel : undefined;

        mediaManager.addYoutubeToFolder({
          folderName: cleanFolder,
          youtubeId: ytId,
          title,
          category,
          dateLabel,
        });

        return res.json({
          ok: true,
          folders: mediaManager.listFolders(),
          items: mediaManager.listPublicGalleryItems(),
          storage: mediaManager.getStorageSummary(),
          message: 'Tautan video YouTube berhasil ditambahkan ke Galeri (hemat disk CasaOS).',
        });
      } catch (err) {
        return res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal menyimpan tautan video.',
        });
      }
    }
  );

  app.delete(
    '/api/media/gallery/folders/:folder/staging/:filename',
    requireAdminRole(['multimedia', 'superuser']),
    (req, res) => {
      try {
        const cleanFolder = sanitizeFolderName(decodeURIComponent(req.params.folder || ''));
        const cleanFile = sanitizeFilename(decodeURIComponent(req.params.filename || ''));
        const deleted = mediaManager.deleteStagingFile(cleanFolder, cleanFile);
        if (!deleted) {
          return res.status(404).json({ ok: false, error: 'File sementara tidak ditemukan.' });
        }
        return res.json({
          ok: true,
          folders: mediaManager.listFolders(),
          storage: mediaManager.getStorageSummary(),
          message: 'File sementara dihapus dari folder semua foto.',
        });
      } catch {
        return res.status(400).json({ ok: false, error: 'Gagal menghapus file sementara.' });
      }
    }
  );

  app.post(
    '/api/media/gallery/folders/:folder/empty-staging',
    requireAdminRole(['multimedia', 'superuser']),
    (req, res) => {
      try {
        const cleanFolder = sanitizeFolderName(decodeURIComponent(req.params.folder || ''));
        const result = mediaManager.emptyStagingFolder(cleanFolder);
        return res.json({
          ok: true,
          ...result,
          folders: mediaManager.listFolders(),
          storage: mediaManager.getStorageSummary(),
          message: `${result.deletedFiles} file sisa di "${cleanFolder}/semua foto" berhasil dibersihkan. Folder upload tetap aman.`,
        });
      } catch (err) {
        return res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal membersihkan folder.',
        });
      }
    }
  );

  app.delete(
    '/api/media/gallery/folders/:folder/published/:itemId',
    requireAdminRole(['multimedia', 'superuser', 'admin1', 'admin2']),
    (req, res) => {
      try {
        const cleanFolder = sanitizeFolderName(decodeURIComponent(req.params.folder || ''));
        const itemId = decodeURIComponent(req.params.itemId || '');
        const deleted = mediaManager.deletePublishedItem(cleanFolder, itemId);
        if (!deleted) {
          return res.status(404).json({ ok: false, error: 'Item galeri tidak ditemukan.' });
        }
        return res.json({
          ok: true,
          folders: mediaManager.listFolders(),
          items: mediaManager.listPublicGalleryItems(),
          storage: mediaManager.getStorageSummary(),
          message: 'Item galeri dihapus dari folder upload.',
        });
      } catch {
        return res.status(400).json({ ok: false, error: 'Gagal menghapus item galeri.' });
      }
    }
  );

  app.post('/api/media/cleanup', requireAdminRole(['multimedia', 'superuser']), (_req, res) => {
    const log = mediaManager.runStagingCleanup('manual');
    return res.json({
      ok: true,
      log,
      folders: mediaManager.listFolders(),
      storage: mediaManager.getStorageSummary(),
      message:
        log.deletedFiles > 0
          ? `${log.deletedFiles} file kadaluwarsa (>6 bulan) di folder semua foto telah dihapus permanen.`
          : 'Tidak ada file sementara yang melewati batas 6 bulan saat ini.',
    });
  });

  app.use('/api/media', (err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          ok: false,
          error: 'Ukuran file melebihi batas maksimal server (maks 100 MB untuk foto/video pendek, 120 MB untuk audio khotbah).',
        });
      }
      return res.status(400).json({ ok: false, error: `Gagal mengunggah file: ${err.message}` });
    }
    if (err instanceof Error) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    return next(err);
  });

  app.post('/api/gemini/quiz-devotion', async (req, res) => {
    try {
      if (!ai) {
        return res.json({ ok: true, data: getDailyFallback() });
      }

      const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      const prompt =
        rawPrompt.slice(0, 800) ||
        'Berikan Kuis Alkitab interaktif harian (pilihan ganda 4 opsi) dan Renungan Rohani singkat yang mendalam untuk warga jemaat GKI di Tanah Papua dalam bahasa Indonesia yang ramah, hangat, dan teologis.';

      let responseText = '';
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: prompt,
          config: {
            systemInstruction:
              'Anda adalah Asisten Teologi dan Pembina Rohani Kristen Protestan (GKI di Tanah Papua). Buatlah Renungan Harian yang menyentuh hati serta Kuis Alkitab interaktif dengan 4 pilihan jawaban, indeks jawaban benar (0-3), penjelasan teologis, dan referensi Alkitab. Berikan hasil dalam format JSON.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                devotion: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    scripture: { type: Type.STRING },
                    content: { type: Type.STRING },
                    reflection: { type: Type.STRING },
                  },
                  required: ['title', 'scripture', 'content', 'reflection'],
                },
                quiz: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    correctAnswerIndex: { type: Type.INTEGER },
                    explanation: { type: Type.STRING },
                    bibleReference: { type: Type.STRING },
                  },
                  required: [
                    'question',
                    'options',
                    'correctAnswerIndex',
                    'explanation',
                    'bibleReference',
                  ],
                },
              },
              required: ['devotion', 'quiz'],
            },
          },
        });
        responseText = response.text || '';
      } catch (aiErr: unknown) {
        const message = aiErr instanceof Error ? aiErr.message : 'Unknown error';
        console.warn('Gemini primary call failed (using fallback bank):', message);
        return res.json({ ok: true, data: getDailyFallback() });
      }

      const data = JSON.parse(responseText || '{}');
      if (!data.devotion || !data.quiz) {
        throw new Error('Invalid JSON structure from model');
      }
      res.json({ ok: true, data });
    } catch (error: unknown) {
      console.error('Gemini Quiz API error:', error);
      res.json({ ok: true, data: getDailyFallback() });
    }
  });

  // Dynamic Digital Asset Links JSON for Android TWA when fingerprint is provided via .env
  app.get('/.well-known/assetlinks.json', (_req, res, next) => {
    const fingerprints = (process.env.ANDROID_SHA256_CERT_FINGERPRINT || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (fingerprints.length === 0) {
      return next();
    }

    const packageName =
      (process.env.ANDROID_PACKAGE_NAME || 'id.my.viadolorosamalatiulus.database').trim() ||
      'id.my.viadolorosamalatiulus.database';

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: packageName,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ]);
  });

  if (isProduction) {
    const distDir = getDistDir();

    app.use('/api', (_req, res) => {
      res.status(404).json({ ok: false, error: 'Endpoint tidak ditemukan.' });
    });

    app.use(
      express.static(distDir, {
        index: 'index.html',
        dotfiles: 'allow',
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (
            normalized.endsWith('/index.html') ||
            normalized.endsWith('/sw.js') ||
            normalized.endsWith('/registerSW.js') ||
            normalized.endsWith('/manifest.webmanifest') ||
            /\/workbox-[^/]+\.js$/i.test(normalized)
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            return;
          }
          if (normalized.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            return;
          }
          res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        },
      })
    );

    app.get('/.well-known/*', (_req, res) => {
      res.status(404).json({ ok: false, error: 'File .well-known tidak ditemukan.' });
    });

    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
    });

    // In Vite 8, @vite/client still calls transport.connect() in middlewareMode
    // even when hmr/ws are false, which throws "WebSocket closed without opened."
    // Keep all style/overlay exports intact while skipping the WS handshake.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed?.code) {
          return next();
        }
        const patched = transformed.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* WebSocket disabled in middleware mode */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(patched);
      } catch {
        next();
      }
    });

    app.use(vite.middlewares);
  }

  const port = Number.parseInt(process.env.PORT || '3000', 10) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(
      `GKI Viadolorosa Malatiulus server running on port ${port} (${isProduction ? 'production' : 'development'})`
    );
  });
}

startServer();
