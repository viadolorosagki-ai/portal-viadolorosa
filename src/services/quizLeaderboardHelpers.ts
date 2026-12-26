import {
  QuizAttemptRecord,
  QuizLeaderboardRow,
  QuizParticipantProfile,
} from '../types';

export const QUIZ_POINTS_PER_CORRECT = 10;

export const QUIZ_SHEET_HEADERS = [
  'ID',
  'Waktu Kirim (ISO)',
  'Tanggal (WIT)',
  'ID Peserta',
  'Nama Jemaat',
  'Wilayah (Rayon/KSP)',
  'No. HP / WhatsApp',
  'Referensi Ayat',
  'Status Jawaban',
  'Poin Didapat',
  'Skor Total',
  'Streak Benar',
] as const;

export type QuizLeaderboardSortKey =
  | 'score'
  | 'bestStreak'
  | 'currentStreak'
  | 'activeDays';

export function formatWitDateKey(date: Date = new Date()): string {
  // Asia/Jayapura (WIT) is fixed UTC+9 without DST
  const witMs = date.getTime() + 9 * 60 * 60 * 1000;
  const d = new Date(witMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeParticipantId(
  rawId: string | undefined,
  fullName: string,
  wilayah: string
): string {
  const cleanedRaw = (rawId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (cleanedRaw.length >= 6) {
    return cleanedRaw;
  }
  const slug = `${fullName}-${wilayah}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug ? `jmt-${slug}` : `jmt-${Date.now()}`;
}

export function buildQuizAttemptRecord(
  input: {
    participant: QuizParticipantProfile;
    question: string;
    bibleReference: string;
    isCorrect: boolean;
  },
  existingAttempts: QuizAttemptRecord[],
  now: Date = new Date()
): QuizAttemptRecord {
  const fullName = input.participant.fullName.trim();
  const wilayah = input.participant.wilayah.trim() || 'Rayon I · KSP 1';
  const participantId = normalizeParticipantId(
    input.participant.participantId,
    fullName,
    wilayah
  );
  const phone = (input.participant.phone || '').trim() || undefined;

  const participantHistory = existingAttempts
    .filter((a) => a.participantId === participantId)
    .slice()
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));

  const lastAttempt = participantHistory[participantHistory.length - 1];
  const prevScore = participantHistory.reduce(
    (sum, a) => sum + (Number.isFinite(a.pointsEarned) ? a.pointsEarned : 0),
    0
  );
  const prevStreak = lastAttempt ? Math.max(0, lastAttempt.streakAfter || 0) : 0;

  const pointsEarned = input.isCorrect ? QUIZ_POINTS_PER_CORRECT : 0;
  const totalScoreAfter = prevScore + pointsEarned;
  const streakAfter = input.isCorrect ? prevStreak + 1 : 0;

  return {
    id: `kuis-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
    submittedAt: now.toISOString(),
    dateKey: formatWitDateKey(now),
    participantId,
    fullName,
    wilayah,
    phone,
    question: input.question.trim().slice(0, 300),
    bibleReference: input.bibleReference.trim().slice(0, 120) || '-',
    isCorrect: Boolean(input.isCorrect),
    pointsEarned,
    totalScoreAfter,
    streakAfter,
  };
}

export function mergeQuizAttempts(
  existing: QuizAttemptRecord[],
  incoming: QuizAttemptRecord[],
  maxItems = 5000
): QuizAttemptRecord[] {
  const byId = new Map<string, QuizAttemptRecord>();
  for (const item of existing) {
    if (item && item.id) byId.set(item.id, item);
  }
  for (const item of incoming) {
    if (item && item.id) byId.set(item.id, item);
  }
  return Array.from(byId.values())
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
    .slice(0, maxItems);
}

export function aggregateQuizLeaderboard(
  attempts: QuizAttemptRecord[],
  options?: {
    startDate?: string;
    endDate?: string;
    rayonFilter?: string;
    sortBy?: QuizLeaderboardSortKey;
  }
): QuizLeaderboardRow[] {
  const startDate = (options?.startDate || '').trim();
  const endDate = (options?.endDate || '').trim();
  const rayonFilter = (options?.rayonFilter || '').trim();
  const sortBy: QuizLeaderboardSortKey = options?.sortBy || 'score';

  const filtered = attempts
    .filter((a) => {
      if (!a || !a.participantId || !a.fullName) return false;
      const dateKey = (a.dateKey || a.submittedAt.slice(0, 10)).trim();
      if (startDate && dateKey < startDate) return false;
      if (endDate && dateKey > endDate) return false;
      if (rayonFilter && rayonFilter !== 'Semua' && !a.wilayah.startsWith(rayonFilter)) {
        return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));

  interface Acc {
    participantId: string;
    fullName: string;
    wilayah: string;
    phone?: string;
    totalScore: number;
    correctCount: number;
    attemptCount: number;
    activeDays: Set<string>;
    runningStreak: number;
    bestStreak: number;
    lastDateKey: string;
    lastSubmittedAt: string;
  }

  const grouped = new Map<string, Acc>();

  for (const attempt of filtered) {
    const key = attempt.participantId;
    let acc = grouped.get(key);
    if (!acc) {
      acc = {
        participantId: key,
        fullName: attempt.fullName,
        wilayah: attempt.wilayah,
        phone: attempt.phone,
        totalScore: 0,
        correctCount: 0,
        attemptCount: 0,
        activeDays: new Set<string>(),
        runningStreak: 0,
        bestStreak: 0,
        lastDateKey: attempt.dateKey,
        lastSubmittedAt: attempt.submittedAt,
      };
      grouped.set(key, acc);
    }

    acc.fullName = attempt.fullName;
    acc.wilayah = attempt.wilayah;
    if (attempt.phone) acc.phone = attempt.phone;
    acc.attemptCount += 1;
    acc.lastDateKey = attempt.dateKey;
    acc.lastSubmittedAt = attempt.submittedAt;

    if (attempt.isCorrect) {
      acc.totalScore += Number.isFinite(attempt.pointsEarned)
        ? attempt.pointsEarned
        : QUIZ_POINTS_PER_CORRECT;
      acc.correctCount += 1;
      acc.activeDays.add(attempt.dateKey);
      acc.runningStreak += 1;
      if (acc.runningStreak > acc.bestStreak) {
        acc.bestStreak = acc.runningStreak;
      }
    } else {
      acc.runningStreak = 0;
    }
  }

  const rows: QuizLeaderboardRow[] = Array.from(grouped.values()).map((acc) => ({
    participantId: acc.participantId,
    fullName: acc.fullName,
    wilayah: acc.wilayah,
    phone: acc.phone,
    totalScore: acc.totalScore,
    correctCount: acc.correctCount,
    attemptCount: acc.attemptCount,
    activeDaysCount: acc.activeDays.size,
    currentStreak: acc.runningStreak,
    bestStreak: acc.bestStreak,
    lastDateKey: acc.lastDateKey,
    lastSubmittedAt: acc.lastSubmittedAt,
  }));

  rows.sort((a, b) => {
    if (sortBy === 'bestStreak') {
      if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    } else if (sortBy === 'currentStreak') {
      if (b.currentStreak !== a.currentStreak) return b.currentStreak - a.currentStreak;
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    } else if (sortBy === 'activeDays') {
      if (b.activeDaysCount !== a.activeDaysCount) return b.activeDaysCount - a.activeDaysCount;
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    } else {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
    }
    return a.fullName.localeCompare(b.fullName, 'id');
  });

  return rows;
}

export function quizAttemptToSheetRow(item: QuizAttemptRecord): (string | number)[] {
  return [
    item.id,
    item.submittedAt,
    item.dateKey,
    item.participantId,
    item.fullName,
    item.wilayah,
    item.phone || '-',
    item.bibleReference || '-',
    item.isCorrect ? 'Benar' : 'Kurang Tepat',
    item.pointsEarned,
    item.totalScoreAfter,
    item.streakAfter,
  ];
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function leaderboardToCsv(rows: QuizLeaderboardRow[], periodLabel: string): string {
  const header = [
    'Peringkat',
    'Periode',
    'Nama Jemaat',
    'Wilayah (Rayon/KSP)',
    'No. HP / WhatsApp',
    'Total Poin',
    'Jawaban Benar',
    'Total Kuis',
    'Hari Aktif',
    'Streak Benar Tertinggi',
    'Streak Saat Ini',
    'Terakhir Aktif (WIT)',
  ];
  const lines = [
    header.map(escapeCsvCell).join(','),
    ...rows.map((row, idx) =>
      [
        idx + 1,
        periodLabel,
        row.fullName,
        row.wilayah,
        row.phone || '-',
        row.totalScore,
        row.correctCount,
        row.attemptCount,
        row.activeDaysCount,
        row.bestStreak,
        row.currentStreak,
        row.lastDateKey,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  return lines.join('\r\n');
}

export interface RecoverableParticipantCandidate {
  participantId: string;
  fullName: string;
  wilayah: string;
  maskedPhone: string;
  totalScore: number;
  bestStreak: number;
  currentStreak: number;
  activeDaysCount: number;
  lastDateKey: string;
}

export function normalizePhoneDigits(phone?: string): string {
  const digits = (phone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('62') && digits.length >= 10) {
    return `0${digits.slice(2)}`;
  }
  if (digits.startsWith('8') && digits.length >= 9) {
    return `0${digits}`;
  }
  return digits;
}

export function maskPhoneForDisplay(phone?: string): string {
  const digits = normalizePhoneDigits(phone);
  if (!digits) return '';
  if (digits.length <= 6) {
    return `${digits.slice(0, 2)}${'•'.repeat(Math.max(2, digits.length - 2))}`;
  }
  return `${digits.slice(0, 4)}••••${digits.slice(-4)}`;
}

export function findRecoverableParticipants(
  attempts: QuizAttemptRecord[],
  options?: {
    query?: string;
    wilayahFilter?: string;
    limit?: number;
  }
): RecoverableParticipantCandidate[] {
  const rawQuery = (options?.query || '').trim();
  const wilayahFilter = (options?.wilayahFilter || '').trim();
  const limit = Math.min(Math.max(options?.limit || 25, 1), 100);

  const allRows = aggregateQuizLeaderboard(attempts, { sortBy: 'score' });
  const hasLetters = /[a-zA-Z]/.test(rawQuery);
  const queryDigitsRaw = rawQuery.replace(/\D+/g, '');
  const queryPhoneNorm = normalizePhoneDigits(rawQuery);
  const isPhoneSearch = !hasLetters && queryDigitsRaw.length >= 4;
  const queryLower = rawQuery.toLowerCase();

  const matches = allRows.filter((row) => {
    if (wilayahFilter && wilayahFilter !== 'Semua') {
      if (row.wilayah !== wilayahFilter && !row.wilayah.startsWith(wilayahFilter)) {
        return false;
      }
    }
    if (!rawQuery) {
      return true;
    }
    if (isPhoneSearch) {
      const rowDigits = normalizePhoneDigits(row.phone);
      if (!rowDigits) return false;
      return (
        rowDigits.includes(queryDigitsRaw) ||
        (queryPhoneNorm.length >= 4 && rowDigits.includes(queryPhoneNorm))
      );
    }
    return (
      row.fullName.toLowerCase().includes(queryLower) ||
      row.wilayah.toLowerCase().includes(queryLower)
    );
  });

  return matches.slice(0, limit).map((row) => ({
    participantId: row.participantId,
    fullName: row.fullName,
    wilayah: row.wilayah,
    maskedPhone: maskPhoneForDisplay(row.phone),
    totalScore: row.totalScore,
    bestStreak: row.bestStreak,
    currentStreak: row.currentStreak,
    activeDaysCount: row.activeDaysCount,
    lastDateKey: row.lastDateKey,
  }));
}

