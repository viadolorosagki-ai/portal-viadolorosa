import path from 'path';
import { BirthdayItem, ScheduleItem } from '../types';

export const STAGING_RETENTION_DAYS = 180;
export const STAGING_WARNING_DAYS = 7;

export function sanitizeFolderName(rawName: string): string {
  const cleaned = (rawName || '')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\.\.+/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return '';
  }
  return cleaned;
}

export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName || '').trim();
  const ext = path.extname(base).toLowerCase().replace(/[^a-z0-9.]/g, '');
  const stem = path
    .basename(base, path.extname(base))
    .replace(/[^a-zA-Z0-9._ -]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 64);
  return `${stem || 'file'}${ext}`;
}

export function assertSafeSubpath(baseDir: string, ...segments: string[]): string {
  const baseResolved = path.resolve(baseDir);
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || /[\\/\u0000]/.test(seg)) {
      throw new Error('Nama folder atau file tidak valid.');
    }
  }
  const target = path.resolve(baseResolved, ...segments);
  if (target !== baseResolved && !target.startsWith(`${baseResolved}${path.sep}`)) {
    throw new Error('Akses folder di luar direktori yang diizinkan.');
  }
  return target;
}

export function getStagingExpiryInfo(
  timestampMs: number,
  nowMs: number = Date.now(),
  retentionDays: number = STAGING_RETENTION_DAYS
): {
  expiresAtIso: string;
  daysLeft: number;
  isExpired: boolean;
  isWarning: boolean;
} {
  const retentionMs = Math.max(1, retentionDays) * 24 * 60 * 60 * 1000;
  const expiresAtMs = timestampMs + retentionMs;
  const diffMs = expiresAtMs - nowMs;
  const daysLeft = Math.max(0, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
  return {
    expiresAtIso: new Date(expiresAtMs).toISOString(),
    daysLeft,
    isExpired: diffMs <= 0,
    isWarning: diffMs > 0 && daysLeft <= STAGING_WARNING_DAYS,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function extractYoutubeVideoId(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : '';
    }
    if (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com'
    ) {
      const v = parsed.searchParams.get('v') || '';
      if (/^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
        return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : '';
      }
    }
  } catch {
    return '';
  }
  return '';
}

export interface ChurchFeastCountdown {
  title: string;
  dateLabel: string;
  subtitle: string;
  daysLeft: number;
}

export function getUpcomingChurchEvent(now: Date = new Date()): ChurchFeastCountdown {
  // Convert to WIT (UTC+9) date
  const witMs = now.getTime() + 9 * 60 * 60 * 1000;
  const d = new Date(witMs);
  const year = d.getUTCFullYear();
  const todayUtcMid = Date.UTC(year, d.getUTCMonth(), d.getUTCDate());

  const makeCandidates = (yr: number) => [
    {
      month: 0,
      day: 1,
      title: `Ibadah Awal Tahun ${yr}`,
      dateLabel: `1 Januari ${yr}`,
      subtitle: 'Memasuki tahun pelayanan baru bersama Kristus.',
    },
    {
      month: 1,
      day: 5,
      title: `HUT Pekabaran Injil di Tanah Papua ke-${yr - 1855}`,
      dateLabel: `5 Februari ${yr}`,
      subtitle: 'Mengenang pekabaran Injil di Pulau Mansinam.',
    },
    {
      month: 9,
      day: 26,
      title: `Bulan Syukur HUT GKI di Tanah Papua`,
      dateLabel: `26 Oktober ${yr}`,
      subtitle: 'Perayaan syukur GKI di Tanah Papua & GKI Viadolorosa Malatiulus.',
    },
    {
      month: 11,
      day: 25,
      title: `Perayaan Natal Yesus Kristus ${yr}`,
      dateLabel: `25 Desember ${yr}`,
      subtitle: 'Sambut kelahiran Sang Juruselamat di GKI Viadolorosa Malatiulus.',
    },
    {
      month: 11,
      day: 31,
      title: `Ibadah Kunci / Tutup Tahun ${yr}`,
      dateLabel: `31 Desember ${yr}`,
      subtitle: 'Ucapan syukur penyertaan Tuhan sepanjang tahun pelayanan.',
    },
  ];

  const allCandidates = [...makeCandidates(year), ...makeCandidates(year + 1)];
  for (const ev of allCandidates) {
    const evUtcMid = Date.UTC(ev.dateLabel.endsWith(String(year + 1)) ? year + 1 : year, ev.month, ev.day);
    const diffDays = Math.round((evUtcMid - todayUtcMid) / (24 * 60 * 60 * 1000));
    if (diffDays >= 0) {
      return {
        title: ev.title,
        dateLabel: ev.dateLabel,
        subtitle: ev.subtitle,
        daysLeft: diffDays,
      };
    }
  }

  return {
    title: `Ibadah Awal Tahun ${year + 1}`,
    dateLabel: `1 Januari ${year + 1}`,
    subtitle: 'Memasuki tahun pelayanan baru bersama Kristus.',
    daysLeft: 1,
  };
}

export function buildBirthdayWhatsappText(b: BirthdayItem): string {
  return [
    `*UCAPAN SELAMAT ${b.type.toUpperCase()}*`,
    `GKI Viadolorosa Malatiulus · Klasis Sorong`,
    ``,
    `Majelis & Warga Jemaat mengucapkan Selamat ${b.type} kepada:`,
    `*${b.name}* (${b.wilayah})`,
    `Tanggal: ${b.dateLabel}`,
    ``,
    `"TUHAN memberkati engkau dan melindungi engkau; TUHAN menyinari engkau dengan wajah-Nya dan memberi engkau kasih karunia." (Bilangan 6:24-25)`,
  ].join('\n');
}

export function buildScheduleWhatsappText(s: ScheduleItem): string {
  const scope = s.rayon ? `${s.rayon}${s.ksp ? ` · ${s.ksp}` : ''}` : s.category;
  return [
    `*UNDANGAN IBADAH — GKI VIADOLOROSA MALATIULUS*`,
    `${s.title} (${scope})`,
    ``,
    `Hari/Tanggal: ${s.dateLabel}`,
    `Pukul: ${s.timeWit}`,
    `Tempat: ${s.hostFamily}`,
    `Alamat: ${s.address}`,
    `Pelayan Firman: ${s.pelayanFirman}`,
    ``,
    `Mohon kehadiran Bapak/Ibu/Saudara/i. Tuhan Yesus memberkati!`,
  ].join('\n');
}
