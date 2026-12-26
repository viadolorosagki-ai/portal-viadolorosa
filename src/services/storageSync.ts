import { PortalState, QuizAttemptRecord, QuizParticipantProfile, ServiceRequestItem } from '../types';
import { INITIAL_PORTAL_STATE } from '../data/initialData';
import {
  DEFAULT_WHATSAPP_SECRETARIAT,
  LAYANAN_SHEET_HEADERS,
  serviceRequestToSheetRow,
} from './serviceRequestHelpers';
import {
  mergeQuizAttempts,
  QUIZ_SHEET_HEADERS,
  RecoverableParticipantCandidate,
  findRecoverableParticipants,
  quizAttemptToSheetRow,
} from './quizLeaderboardHelpers';

const STORAGE_KEY = 'gki_viadolorosa_malatiulus_db_v3';
const FONT_SCALE_KEY = 'gki_viadolorosa_malatiulus_font_scale';
const THEME_KEY = 'gki_viadolorosa_malatiulus_theme';
const ALLOWED_GAS_HOSTS = new Set(['script.google.com', 'script.googleusercontent.com']);

function isValidGasUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' && ALLOWED_GAS_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function loadPortalState(): PortalState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_PORTAL_STATE));
      return INITIAL_PORTAL_STATE;
    }
    const parsed = JSON.parse(raw) as Partial<PortalState>;
    const mergedProfile = { ...INITIAL_PORTAL_STATE.profile, ...(parsed.profile || {}) };
    if (!mergedProfile.whatsappSecretariat || mergedProfile.whatsappSecretariat === '6281248001956') {
      mergedProfile.whatsappSecretariat = DEFAULT_WHATSAPP_SECRETARIAT;
    }
    return {
      ...INITIAL_PORTAL_STATE,
      ...parsed,
      profile: mergedProfile,
      liturgy: { ...INITIAL_PORTAL_STATE.liturgy, ...(parsed.liturgy || {}) },
      warta: { ...INITIAL_PORTAL_STATE.warta, ...(parsed.warta || {}) },
      finance: { ...INITIAL_PORTAL_STATE.finance, ...(parsed.finance || {}) },
      statistics: { ...INITIAL_PORTAL_STATE.statistics, ...(parsed.statistics || {}) },
      syncConfig: { ...INITIAL_PORTAL_STATE.syncConfig, ...(parsed.syncConfig || {}) },
      schedules: parsed.schedules?.length ? parsed.schedules : INITIAL_PORTAL_STATE.schedules,
      hymns: parsed.hymns?.length ? parsed.hymns : INITIAL_PORTAL_STATE.hymns,
      bibleBooks: parsed.bibleBooks?.length ? parsed.bibleBooks : INITIAL_PORTAL_STATE.bibleBooks,
      gallery: parsed.gallery?.length ? parsed.gallery : INITIAL_PORTAL_STATE.gallery,
      serviceRequests: Array.isArray(parsed.serviceRequests)
        ? parsed.serviceRequests
        : INITIAL_PORTAL_STATE.serviceRequests,
      quizAttempts: Array.isArray(parsed.quizAttempts)
        ? parsed.quizAttempts
        : INITIAL_PORTAL_STATE.quizAttempts,
      sermons: Array.isArray(parsed.sermons) && parsed.sermons.length > 0
        ? parsed.sermons
        : INITIAL_PORTAL_STATE.sermons,
      users: (() => {
        const savedUsers = Array.isArray(parsed.users) ? parsed.users : [];
        const byUsername = new Map(savedUsers.map((u) => [u.username, u]));
        for (const def of INITIAL_PORTAL_STATE.users) {
          if (!byUsername.has(def.username)) {
            byUsername.set(def.username, def);
          }
        }
        return Array.from(byUsername.values());
      })(),
    };
  } catch {
    return INITIAL_PORTAL_STATE;
  }
}

export function savePortalState(state: PortalState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues safely
  }
}

export function loadFontScale(): number {
  try {
    const raw = localStorage.getItem(FONT_SCALE_KEY);
    const val = raw ? parseFloat(raw) : 1;
    return [1, 1.15, 1.3, 1.5].includes(val) ? val : 1;
  } catch {
    return 1;
  }
}

export function saveFontScale(scale: number): void {
  try {
    localStorage.setItem(FONT_SCALE_KEY, String(scale));
  } catch {
    // ignore
  }
}

export function loadThemePreference(): 'light' | 'dark' {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    return raw === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export async function pushStateToGoogleSheets(
  state: PortalState,
  tabName?: string
): Promise<{ ok: boolean; message: string; syncedAt: string }> {
  const syncedAt = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (!state.syncConfig.gasWebAppUrl.trim()) {
    return {
      ok: true,
      syncedAt,
      message: 'Tersimpan di LocalStorage perangkat. URL Google Apps Script belum diisi.',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      syncedAt,
      message: 'Sedang offline — data aman tersimpan di LocalStorage dan siap disinkronkan saat online.',
    };
  }

  try {
    const payload = {
      action: 'push',
      tab: tabName || 'ALL',
      updatedAt: new Date().toISOString(),
      data: {
        Jadwal: state.schedules,
        Warta: state.warta,
        Liturgi: state.liturgy,
        Keuangan: state.finance,
        Statistik: state.statistics,
        Galeri: state.gallery,
        Layanan: state.serviceRequests || [],
        Kuis: state.quizAttempts || [],
        Users: state.users.map((u) => ({
          username: u.username,
          displayName: u.displayName,
          roleTitle: u.roleTitle,
          role: u.role,
        })),
      },
    };

    const res = await fetch(state.syncConfig.gasWebAppUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    return {
      ok: true,
      syncedAt,
      message: `Sinkronisasi Google Sheets (${tabName || 'Semua Tab'}) berhasil.`,
    };
  } catch (err) {
    return {
      ok: false,
      syncedAt,
      message: `Data tersimpan lokal. Gagal menghubungi Google Apps Script: ${
        err instanceof Error ? err.message : 'Koneksi terputus'
      }`,
    };
  }
}

function mapSheetDataToPortalState(rawData: Record<string, unknown>): Partial<PortalState> {
  const mapped: Partial<PortalState> = {};
  if (Array.isArray(rawData.Jadwal)) mapped.schedules = rawData.Jadwal as PortalState['schedules'];
  if (rawData.Warta && typeof rawData.Warta === 'object') mapped.warta = rawData.Warta as PortalState['warta'];
  if (rawData.Liturgi && typeof rawData.Liturgi === 'object') mapped.liturgy = rawData.Liturgi as PortalState['liturgy'];
  if (rawData.Keuangan && typeof rawData.Keuangan === 'object') mapped.finance = rawData.Keuangan as PortalState['finance'];
  if (rawData.Statistik && typeof rawData.Statistik === 'object') mapped.statistics = rawData.Statistik as PortalState['statistics'];
  if (Array.isArray(rawData.Galeri)) mapped.gallery = rawData.Galeri as PortalState['gallery'];
  if (Array.isArray(rawData.Layanan)) {
    mapped.serviceRequests = rawData.Layanan as ServiceRequestItem[];
  }
  if (Array.isArray(rawData.Kuis)) {
    mapped.quizAttempts = rawData.Kuis as QuizAttemptRecord[];
  }
  return mapped;
}

export async function submitQuizAttemptToServer(
  input: {
    participant: QuizParticipantProfile;
    question: string;
    bibleReference: string;
    isCorrect: boolean;
  },
  fallbackLocalAttempt: QuizAttemptRecord,
  gasWebAppUrl = ''
): Promise<{
  item: QuizAttemptRecord;
  synced: boolean;
  attempts?: QuizAttemptRecord[];
  message: string;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      item: fallbackLocalAttempt,
      synced: false,
      message: 'Offline — skor kuis tersimpan di HP dan siap disinkronkan.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch('/api/quiz-submit', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        participantId: input.participant.participantId,
        fullName: input.participant.fullName,
        wilayah: input.participant.wilayah,
        phone: input.participant.phone || '',
        question: input.question,
        bibleReference: input.bibleReference,
        isCorrect: input.isCorrect,
      }),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        ok?: boolean;
        synced?: boolean;
        configured?: boolean;
        item?: QuizAttemptRecord;
        message?: string;
      };
      if (json.ok && json.item) {
        if (!json.synced && !json.configured && gasWebAppUrl.trim() && isValidGasUrl(gasWebAppUrl)) {
          try {
            await fetch(gasWebAppUrl.trim(), {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({
                action: 'appendKuis',
                updatedAt: new Date().toISOString(),
                item: json.item,
                row: quizAttemptToSheetRow(json.item),
              }),
            });
            return {
              item: json.item,
              synced: true,
              message: 'Skor kuis tersimpan otomatis ke server & tab Kuis Google Sheets.',
            };
          } catch {
            // keep server-saved item
          }
        }
        return {
          item: json.item,
          synced: true,
          message: json.message || 'Skor kuis tersimpan ke server portal.',
        };
      }
    }
  } catch {
    // Fall back to direct GAS if configured
  } finally {
    clearTimeout(timer);
  }

  const cleanGasUrl = gasWebAppUrl.trim();
  if (cleanGasUrl && isValidGasUrl(cleanGasUrl)) {
    try {
      const gasRes = await fetch(cleanGasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'appendKuis',
          updatedAt: new Date().toISOString(),
          item: fallbackLocalAttempt,
          row: quizAttemptToSheetRow(fallbackLocalAttempt),
        }),
      });
      if (gasRes.ok) {
        return {
          item: fallbackLocalAttempt,
          synced: true,
          message: 'Skor kuis tersimpan otomatis ke tab Kuis Google Sheets.',
        };
      }
    } catch {
      // ignore
    }
  }

  return {
    item: fallbackLocalAttempt,
    synced: false,
    message: 'Skor kuis tersimpan lokal di perangkat.',
  };
}

export async function recoverQuizParticipantsFromServer(
  query: string,
  wilayahFilter: string,
  fallbackAttempts: QuizAttemptRecord[]
): Promise<RecoverableParticipantCandidate[]> {
  if (typeof navigator === 'undefined' || navigator.onLine) {
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (wilayahFilter && wilayahFilter !== 'Semua') params.set('wilayah', wilayahFilter);
      const res = await fetch(`/api/quiz-recover?${params.toString()}`, { method: 'GET' });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const json = (await res.json()) as {
          ok?: boolean;
          candidates?: RecoverableParticipantCandidate[];
        };
        if (json.ok && Array.isArray(json.candidates)) {
          return json.candidates;
        }
      }
    } catch {
      // Fall back to local attempts
    }
  }
  return findRecoverableParticipants(fallbackAttempts, {
    query,
    wilayahFilter,
    limit: 25,
  });
}

export async function fetchQuizAttemptsFromServer(): Promise<QuizAttemptRecord[]> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return [];
  try {
    const res = await fetch('/api/quiz-leaderboard', { method: 'GET' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return [];
    const json = (await res.json()) as { ok?: boolean; attempts?: QuizAttemptRecord[] };
    return Array.isArray(json.attempts) ? mergeQuizAttempts([], json.attempts) : [];
  } catch {
    return [];
  }
}

export async function submitServiceRequestToSheets(
  item: ServiceRequestItem,
  gasWebAppUrl = ''
): Promise<{ synced: boolean; message: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      synced: false,
      message: 'Offline — permohonan tersimpan lokal & membuka WhatsApp Sekretariat.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch('/api/layanan-submit', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: item.category,
        serviceType: item.serviceType || '',
        applicantName: item.applicantName,
        contactPhone: item.contactPhone,
        wilayah: item.wilayah,
        careLocation: item.careLocation || '',
        details: item.details,
      }),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        synced?: boolean;
        configured?: boolean;
        message?: string;
      };
      if (json.synced) {
        return {
          synced: true,
          message: json.message || 'Permohonan tersimpan otomatis ke tab Layanan Google Sheets.',
        };
      }
      // If server .env is not configured, fall back to Admin-configured gasWebAppUrl below
      if (json.configured) {
        return {
          synced: false,
          message: json.message || 'Permohonan tersimpan lokal.',
        };
      }
    }
  } catch {
    // Fall through to optional client GAS URL fallback
  } finally {
    clearTimeout(timer);
  }

  const cleanGasUrl = gasWebAppUrl.trim();
  if (!cleanGasUrl || !isValidGasUrl(cleanGasUrl)) {
    return {
      synced: false,
      message: 'Tercatat di riwayat lokal portal & membuka WhatsApp Sekretariat.',
    };
  }

  const gasController = new AbortController();
  const gasTimer = setTimeout(() => gasController.abort(), 4500);
  try {
    const gasRes = await fetch(cleanGasUrl, {
      method: 'POST',
      signal: gasController.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'appendLayanan',
        updatedAt: new Date().toISOString(),
        item,
        row: serviceRequestToSheetRow(item),
      }),
    });
    if (!gasRes.ok) {
      throw new Error(`HTTP ${gasRes.status}`);
    }
    return {
      synced: true,
      message: 'Permohonan tersimpan otomatis ke tab Layanan Google Sheets.',
    };
  } catch {
    return {
      synced: false,
      message: 'Tercatat lokal, gagal terhubung ke Google Sheets saat ini.',
    };
  } finally {
    clearTimeout(gasTimer);
  }
}

export async function pullStateFromPortalServer(
  forceRefresh = false
): Promise<{
  ok: boolean;
  configured: boolean;
  data?: Partial<PortalState>;
  stale?: boolean;
  message: string;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      configured: false,
      message: 'Perangkat sedang offline. Menampilkan data tersimpan di HP.',
    };
  }

  try {
    const endpoint = forceRefresh ? '/api/portal-data?refresh=1' : '/api/portal-data';
    const res = await fetch(endpoint, { method: 'GET' });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return {
        ok: false,
        configured: false,
        message: 'Endpoint sinkronisasi server tidak tersedia.',
      };
    }

    const json = (await res.json()) as {
      ok?: boolean;
      configured?: boolean;
      stale?: boolean;
      data?: Record<string, unknown> | null;
      message?: string;
    };

    if (!json.configured || !json.data) {
      return {
        ok: false,
        configured: Boolean(json.configured),
        message: json.message || 'URL Google Apps Script belum dipasang di .env server.',
      };
    }

    return {
      ok: true,
      configured: true,
      stale: Boolean(json.stale),
      data: mapSheetDataToPortalState(json.data),
      message:
        json.message ||
        (json.stale
          ? 'Menampilkan cache server terbaru sementara Google Sheets sibuk.'
          : 'Data terbaru berhasil ditarik dari server gereja.'),
    };
  } catch {
    return {
      ok: false,
      configured: false,
      message: 'Gagal menghubungi server sinkronisasi. Menggunakan data lokal.',
    };
  }
}

export async function pullStateFromGoogleSheets(
  gasUrl: string
): Promise<{ ok: boolean; data?: Partial<PortalState>; message: string }> {
  if (!gasUrl.trim()) {
    return { ok: false, message: 'URL Google Apps Script belum dikonfigurasi.' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, message: 'Perangkat offline. Menggunakan cache LocalStorage.' };
  }

  try {
    const res = await fetch(`${gasUrl.trim()}?action=pull`, { method: 'GET' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { ok?: boolean; data?: Record<string, unknown> };
    if (!json?.data) {
      return { ok: false, message: 'Format respons Google Sheets tidak valid.' };
    }
    return {
      ok: true,
      data: mapSheetDataToPortalState(json.data),
      message: 'Data terbaru berhasil ditarik dari Google Sheets.',
    };
  } catch (err) {
    return {
      ok: false,
      message: `Gagal menarik data dari Google Sheets: ${
        err instanceof Error ? err.message : 'Koneksi error'
      }`,
    };
  }
}

export const GOOGLE_APPS_SCRIPT_TEMPLATE = `// Google Apps Script Web App untuk GKI VIADOLOROSA MALATIULUS
// Folder Google Drive: GKI Viadolorosa Malatiulus
// Tab Spreadsheet yang didukung: Jadwal, Warta, Liturgi, Keuangan, Statistik, Galeri, Layanan, Kuis
// Keamanan (Disarankan): Tambahkan Script Property "WRITE_TOKEN" di:
// Project Settings -> Script Properties -> Add script property (Name: WRITE_TOKEN)
// agar hanya permintaan resmi yang bisa menulis data via doPost.

var READ_TABS = ['Jadwal', 'Warta', 'Liturgi', 'Keuangan', 'Statistik', 'Galeri'];
var LAYANAN_HEADERS = ${JSON.stringify([...LAYANAN_SHEET_HEADERS])};
var KUIS_HEADERS = ${JSON.stringify([...QUIZ_SHEET_HEADERS])};

function ensureLayananSheet(ss) {
  var sheet = ss.getSheetByName('Layanan') || ss.insertSheet('Layanan');
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, LAYANAN_HEADERS.length).setValues([LAYANAN_HEADERS]);
  }
  return sheet;
}

function ensureKuisSheet(ss) {
  var sheet = ss.getSheetByName('Kuis') || ss.insertSheet('Kuis');
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, KUIS_HEADERS.length).setValues([KUIS_HEADERS]);
  }
  return sheet;
}

function doGet(e) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var result = {};
  READ_TABS.forEach(function(name) {
    var sheet = ss.getSheetByName(name);
    if (sheet && sheet.getLastRow() >= 2) {
      var raw = sheet.getRange(2, 2).getValue();
      try { result[name] = JSON.parse(raw); } catch (err) {}
    }
  });
  var layananSheet = ss.getSheetByName('Layanan');
  if (layananSheet && layananSheet.getLastRow() >= 2) {
    var values = layananSheet.getRange(2, 1, layananSheet.getLastRow() - 1, 10).getValues();
    result['Layanan'] = values.filter(function(r) { return r[0]; }).map(function(r) {
      return {
        id: String(r[0]),
        createdAt: String(r[1] || ''),
        category: String(r[2] || '').toLowerCase().indexOf('sakit') !== -1 ? 'sakit' : String(r[2] || '').toLowerCase().indexOf('sakramen') !== -1 ? 'sakramen' : 'doa',
        categoryLabel: String(r[2] || ''),
        serviceType: r[3] && r[3] !== '-' ? String(r[3]) : undefined,
        applicantName: String(r[4] || ''),
        contactPhone: String(r[5] || ''),
        wilayah: String(r[6] || ''),
        careLocation: r[7] && r[7] !== '-' ? String(r[7]) : undefined,
        details: String(r[8] || ''),
        status: String(r[9] || 'Baru')
      };
    });
  }
  var kuisSheet = ss.getSheetByName('Kuis');
  if (kuisSheet && kuisSheet.getLastRow() >= 2) {
    var kValues = kuisSheet.getRange(2, 1, kuisSheet.getLastRow() - 1, 12).getValues();
    result['Kuis'] = kValues.filter(function(r) { return r[0]; }).map(function(r) {
      var isCorrect = String(r[8] || '').toLowerCase() === 'benar';
      return {
        id: String(r[0]),
        submittedAt: String(r[1] || ''),
        dateKey: String(r[2] || '').slice(0, 10),
        participantId: String(r[3] || ''),
        fullName: String(r[4] || ''),
        wilayah: String(r[5] || ''),
        phone: r[6] && r[6] !== '-' ? String(r[6]) : undefined,
        question: '',
        bibleReference: String(r[7] || '-'),
        isCorrect: isCorrect,
        pointsEarned: Number(r[9]) || (isCorrect ? 10 : 0),
        totalScoreAfter: Number(r[10]) || 0,
        streakAfter: Number(r[11]) || 0
      };
    });
  }
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, data: result }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  var expectedToken = PropertiesService.getScriptProperties().getProperty('WRITE_TOKEN');
  if (expectedToken && payload.writeToken !== expectedToken) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (payload.action === 'appendLayanan' && payload.item) {
    var lSheet = ensureLayananSheet(ss);
    var it = payload.item;
    var row = Array.isArray(payload.row) ? payload.row : [
      it.id || '', it.createdAt || '', it.categoryLabel || '', it.serviceType || '-',
      it.applicantName || '', it.contactPhone || '', it.wilayah || '', it.careLocation || '-',
      it.details || '', it.status || 'Baru'
    ];
    lSheet.appendRow(row);
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, action: 'appendLayanan', updatedAt: payload.updatedAt || new Date().toISOString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  if (payload.action === 'appendKuis' && payload.item) {
    var kSheet = ensureKuisSheet(ss);
    var kt = payload.item;
    var kRow = Array.isArray(payload.row) ? payload.row : [
      kt.id || '', kt.submittedAt || '', kt.dateKey || '', kt.participantId || '',
      kt.fullName || '', kt.wilayah || '', kt.phone || '-', kt.bibleReference || '-',
      kt.isCorrect ? 'Benar' : 'Kurang Tepat', kt.pointsEarned || 0,
      kt.totalScoreAfter || 0, kt.streakAfter || 0
    ];
    kSheet.appendRow(kRow);
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, action: 'appendKuis', updatedAt: payload.updatedAt || new Date().toISOString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  var data = payload.data || {};
  Object.keys(data).forEach(function(tabName) {
    if (tabName === 'Layanan' && Array.isArray(data.Layanan)) {
      var layananSheet = ss.getSheetByName('Layanan') || ss.insertSheet('Layanan');
      layananSheet.clearContents();
      layananSheet.getRange(1, 1, 1, LAYANAN_HEADERS.length).setValues([LAYANAN_HEADERS]);
      if (data.Layanan.length > 0) {
        var rows = data.Layanan.map(function(it) {
          return [
            it.id || '', it.createdAt || '', it.categoryLabel || '', it.serviceType || '-',
            it.applicantName || '', it.contactPhone || '', it.wilayah || '', it.careLocation || '-',
            it.details || '', it.status || 'Baru'
          ];
        });
        layananSheet.getRange(2, 1, rows.length, LAYANAN_HEADERS.length).setValues(rows);
      }
      return;
    }
    if (tabName === 'Kuis' && Array.isArray(data.Kuis)) {
      var kuisOutSheet = ss.getSheetByName('Kuis') || ss.insertSheet('Kuis');
      kuisOutSheet.clearContents();
      kuisOutSheet.getRange(1, 1, 1, KUIS_HEADERS.length).setValues([KUIS_HEADERS]);
      if (data.Kuis.length > 0) {
        var kRows = data.Kuis.map(function(kt) {
          return [
            kt.id || '', kt.submittedAt || '', kt.dateKey || '', kt.participantId || '',
            kt.fullName || '', kt.wilayah || '', kt.phone || '-', kt.bibleReference || '-',
            kt.isCorrect ? 'Benar' : 'Kurang Tepat', kt.pointsEarned || 0,
            kt.totalScoreAfter || 0, kt.streakAfter || 0
          ];
        });
        kuisOutSheet.getRange(2, 1, kRows.length, KUIS_HEADERS.length).setValues(kRows);
      }
      return;
    }
    if (READ_TABS.indexOf(tabName) === -1) return;
    var sheet = ss.getSheetByName(tabName) || ss.insertSheet(tabName);
    sheet.clearContents();
    sheet.getRange(1, 1, 1, 2).setValues([['UpdatedAt', 'JSON_Payload']]);
    sheet.getRange(2, 1, 1, 2).setValues([[payload.updatedAt || new Date().toISOString(), JSON.stringify(data[tabName])]]);
  });
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, updatedAt: payload.updatedAt || new Date().toISOString() }))
    .setMimeType(ContentService.MimeType.JSON);
}`;
