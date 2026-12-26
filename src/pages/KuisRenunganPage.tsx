import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Sparkles,
  CheckCircle2,
  XCircle,
  HelpCircle,
  BookOpen,
  RefreshCw,
  Award,
  Share2,
  Trophy,
  UserCheck,
  Edit3,
  History,
  Search,
} from 'lucide-react';
import { QuizAttemptRecord, QuizParticipantProfile } from '../types';
import { getAllWilayahOptions } from '../data/wilayah';
import {
  RecoverableParticipantCandidate,
  aggregateQuizLeaderboard,
  normalizeParticipantId,
} from '../services/quizLeaderboardHelpers';
import { recoverQuizParticipantsFromServer } from '../services/storageSync';

interface QuizDevotionData {
  devotion: {
    title: string;
    scripture: string;
    content: string;
    reflection: string;
  };
  quiz: {
    question: string;
    options: string[];
    correctAnswerIndex: number;
    explanation: string;
    bibleReference: string;
  };
}

interface KuisRenunganPageProps {
  fontScale: number;
  onChangeFontScale: (scale: number) => void;
  quizAttempts?: QuizAttemptRecord[];
  onSubmitQuizAttempt?: (input: {
    participant: QuizParticipantProfile;
    question: string;
    bibleReference: string;
    isCorrect: boolean;
  }) => Promise<{ item: QuizAttemptRecord; synced: boolean; message: string }>;
}

const QUIZ_PROFILE_KEY = 'gki_viadolorosa_quiz_profile';

function loadSavedQuizProfile(): QuizParticipantProfile | null {
  try {
    const raw = localStorage.getItem(QUIZ_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<QuizParticipantProfile>;
    if (!parsed.fullName || !parsed.wilayah) return null;
    return {
      participantId: normalizeParticipantId(
        parsed.participantId,
        parsed.fullName,
        parsed.wilayah
      ),
      fullName: parsed.fullName,
      wilayah: parsed.wilayah,
      phone: parsed.phone || '',
    };
  } catch {
    return null;
  }
}

const LOCAL_FALLBACK_BANK: QuizDevotionData[] = [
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

export function KuisRenunganPage({
  fontScale,
  quizAttempts = [],
  onSubmitQuizAttempt,
}: KuisRenunganPageProps) {
  const wilayahOptions = useMemo(() => getAllWilayahOptions(), []);
  const [savedProfile, setSavedProfile] = useState<QuizParticipantProfile | null>(() =>
    loadSavedQuizProfile()
  );
  const [editingProfile, setEditingProfile] = useState<boolean>(!loadSavedQuizProfile());
  const [profileName, setProfileName] = useState<string>(() => savedProfile?.fullName || '');
  const [profileWilayah, setProfileWilayah] = useState<string>(
    () => savedProfile?.wilayah || wilayahOptions[0] || 'Rayon I · KSP 1'
  );
  const [profilePhone, setProfilePhone] = useState<string>(() => savedProfile?.phone || '');
  const [profileError, setProfileError] = useState<string>('');
  const [recoveryNotice, setRecoveryNotice] = useState<string>('');
  const [showRecoveryPanel, setShowRecoveryPanel] = useState<boolean>(false);
  const [recoverQuery, setRecoverQuery] = useState<string>('');
  const [recoverWilayah, setRecoverWilayah] = useState<string>('Semua');
  const [recoverCandidates, setRecoverCandidates] = useState<RecoverableParticipantCandidate[]>(
    []
  );
  const [recoverLoading, setRecoverLoading] = useState<boolean>(false);

  const [data, setData] = useState<QuizDevotionData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [hasSubmitted, setHasSubmitted] = useState<boolean>(false);
  const [saveNotice, setSaveNotice] = useState<string>('');
  const [savingQuiz, setSavingQuiz] = useState<boolean>(false);

  const fallbackIdxRef = useRef<number>(
    Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000) %
      LOCAL_FALLBACK_BANK.length
  );
  const [score, setScore] = useState<number>(() => {
    return parseInt(localStorage.getItem('gki_viadolorosa_quiz_score') || '0', 10);
  });
  const [streak, setStreak] = useState<number>(() => {
    return parseInt(localStorage.getItem('gki_viadolorosa_quiz_streak') || '0', 10);
  });

  // Sync personal displayed score/streak with authoritative records when participant exists
  useEffect(() => {
    if (!savedProfile) return;
    const rows = aggregateQuizLeaderboard(
      quizAttempts.filter((a) => a.participantId === savedProfile.participantId)
    );
    if (rows[0]) {
      setScore(rows[0].totalScore);
      setStreak(rows[0].currentStreak);
      localStorage.setItem('gki_viadolorosa_quiz_score', String(rows[0].totalScore));
      localStorage.setItem('gki_viadolorosa_quiz_streak', String(rows[0].currentStreak));
    }
  }, [savedProfile, quizAttempts]);

  const topLeaderboard = useMemo(
    () => aggregateQuizLeaderboard(quizAttempts, { sortBy: 'score' }).slice(0, 5),
    [quizAttempts]
  );

  const fetchContent = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSelectedOption(null);
    setHasSubmitted(false);
    setSaveNotice('');
    try {
      const res = await fetch('/api/gemini/quiz-devotion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt:
            'Berikan Kuis Alkitab interaktif harian (pilihan ganda 4 opsi) dan Renungan Rohani singkat yang mendalam untuk warga jemaat GKI di Tanah Papua dalam bahasa Indonesia yang ramah, hangat, dan teologis.',
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        throw new Error('Static fallback');
      }
      const json = await res.json();
      if (json.ok && json.data) {
        setData(json.data);
      } else {
        throw new Error('Fallback needed');
      }
    } catch {
      const currentIdx = fallbackIdxRef.current;
      fallbackIdxRef.current = (currentIdx + 1) % LOCAL_FALLBACK_BANK.length;
      setData(LOCAL_FALLBACK_BANK[currentIdx]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchContent();
  }, [fetchContent]);

  useEffect(() => {
    if (!showRecoveryPanel) return;
    let cancelled = false;
    setRecoverLoading(true);
    const timer = setTimeout(async () => {
      try {
        const list = await recoverQuizParticipantsFromServer(
          recoverQuery,
          recoverWilayah,
          quizAttempts
        );
        if (!cancelled) {
          setRecoverCandidates(list);
        }
      } finally {
        if (!cancelled) setRecoverLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [showRecoveryPanel, recoverQuery, recoverWilayah, quizAttempts]);

  const handleRestoreCandidate = (candidate: RecoverableParticipantCandidate) => {
    const cleanPhoneDigits = recoverQuery.replace(/\D+/g, '');
    const usedFullPhoneSearch =
      !/[a-zA-Z]/.test(recoverQuery) && cleanPhoneDigits.length >= 9
        ? recoverQuery.trim()
        : undefined;

    const restoredProfile: QuizParticipantProfile = {
      participantId: candidate.participantId,
      fullName: candidate.fullName,
      wilayah: candidate.wilayah,
      phone: usedFullPhoneSearch,
    };

    localStorage.setItem(QUIZ_PROFILE_KEY, JSON.stringify(restoredProfile));
    localStorage.setItem('gki_viadolorosa_quiz_score', String(candidate.totalScore));
    localStorage.setItem('gki_viadolorosa_quiz_streak', String(candidate.currentStreak));

    setSavedProfile(restoredProfile);
    setProfileName(candidate.fullName);
    setProfileWilayah(candidate.wilayah);
    setProfilePhone(usedFullPhoneSearch || '');
    setScore(candidate.totalScore);
    setStreak(candidate.currentStreak);
    setShowRecoveryPanel(false);
    setEditingProfile(false);
    setProfileError('');
    setRecoveryNotice(
      `Akun lama "${candidate.fullName}" berhasil dipulihkan! Skor ${candidate.totalScore} Poin & Streak ${candidate.currentStreak} Hari siap dilanjutkan.`
    );
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = profileName.trim();
    if (!cleanName) {
      setProfileError('Mohon masukkan nama lengkap Anda agar skor tercatat untuk penilaian Majelis.');
      return;
    }
    const nextProfile: QuizParticipantProfile = {
      participantId: normalizeParticipantId(undefined, cleanName, profileWilayah),
      fullName: cleanName,
      wilayah: profileWilayah,
      phone: profilePhone.trim() || undefined,
    };
    localStorage.setItem(QUIZ_PROFILE_KEY, JSON.stringify(nextProfile));
    setSavedProfile(nextProfile);
    setEditingProfile(false);
    setShowRecoveryPanel(false);
    setProfileError('');

    const matchedRow = aggregateQuizLeaderboard(
      quizAttempts.filter((a) => a.participantId === nextProfile.participantId)
    )[0];
    if (matchedRow) {
      setScore(matchedRow.totalScore);
      setStreak(matchedRow.currentStreak);
      localStorage.setItem('gki_viadolorosa_quiz_score', String(matchedRow.totalScore));
      localStorage.setItem('gki_viadolorosa_quiz_streak', String(matchedRow.currentStreak));
      setRecoveryNotice(
        `Profil terdaftar ditemukan! Skor ${matchedRow.totalScore} Poin & Streak ${matchedRow.currentStreak} Hari dipulihkan.`
      );
    } else {
      setRecoveryNotice('');
    }
  };

  const handleSelectOption = (idx: number) => {
    if (hasSubmitted) return;
    setSelectedOption(idx);
  };

  const handleSubmitQuiz = async () => {
    if (selectedOption === null || !data) return;
    if (!savedProfile) {
      setEditingProfile(true);
      setProfileError('Silakan isi dan simpan Nama Peserta terlebih dahulu sebelum mengirim jawaban.');
      return;
    }

    setHasSubmitted(true);
    setSavingQuiz(true);
    const isCorrect = selectedOption === data.quiz.correctAnswerIndex;
    const optimisticScore = isCorrect ? score + 10 : score;
    const optimisticStreak = isCorrect ? streak + 1 : 0;

    setScore(optimisticScore);
    setStreak(optimisticStreak);
    localStorage.setItem('gki_viadolorosa_quiz_score', String(optimisticScore));
    localStorage.setItem('gki_viadolorosa_quiz_streak', String(optimisticStreak));

    if (onSubmitQuizAttempt) {
      try {
        const res = await onSubmitQuizAttempt({
          participant: savedProfile,
          question: data.quiz.question,
          bibleReference: data.quiz.bibleReference,
          isCorrect,
        });
        setScore(res.item.totalScoreAfter);
        setStreak(res.item.streakAfter);
        localStorage.setItem('gki_viadolorosa_quiz_score', String(res.item.totalScoreAfter));
        localStorage.setItem('gki_viadolorosa_quiz_streak', String(res.item.streakAfter));
        setSaveNotice(res.message);
      } catch {
        setSaveNotice('Skor tersimpan lokal di perangkat.');
      } finally {
        setSavingQuiz(false);
      }
    } else {
      setSavingQuiz(false);
    }
  };

  const handleShareDevotion = async () => {
    if (!data) return;
    const text = `📖 RENUNGAN HARIAN — GKI VIADOLOROSA MALATIULUS\n\n*${data.devotion.title}*\nNats: ${data.devotion.scripture}\n\n${data.devotion.content}\n\n💡 *Refleksi:*\n${data.devotion.reflection}\n\nGKI Viadolorosa Malatiulus (Klasis Sorong). Tuhan Yesus memberkati!`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Renungan: ${data.devotion.title}`,
          text: text,
        });
        return;
      } catch {}
    }
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  };

  return (
    <div className="space-y-6" style={{ fontSize: `${fontScale}rem` }}>
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#C2410C] via-[#9A3412] to-[#0B1120] p-6 lg:p-8 text-white shadow-lg relative overflow-hidden">
        <div className="absolute right-4 top-1/2 -translate-y-1/2 opacity-15 pointer-events-none">
          <Sparkles className="w-40 h-40 text-[#D4AF37]" />
        </div>
        <div className="relative z-10 space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/40 px-3 py-1 text-xs font-semibold text-[#F7E7CE]">
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Kuis & Renungan Harian Jemaat</span>
          </div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight">
            Kuis Alkitab & Renungan Interaktif Harian
          </h1>
          <p className="text-sm lg:text-base text-slate-200 max-w-2xl leading-relaxed">
            Perbarui iman setiap hari melalui renungan rohani dan kuis Alkitab interaktif. Skor Poin dan Streak Benar Anda tercatat otomatis untuk penilaian apresiasi Majelis Jemaat.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-300">
            <div className="flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-xl">
              <Award className="w-4 h-4 text-[#D4AF37]" />
              <span>Skor Total: {score} Poin</span>
            </div>
            <div className="flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-xl">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              <span>Streak Benar: {streak} Hari</span>
            </div>
          </div>
        </div>
      </div>

      {/* Identitas Peserta Kuis (untuk pencatatan Skor & Streak Majelis) */}
      <section className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
        {!editingProfile && savedProfile ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Peserta Terdaftar (Tercatat ke Klasemen Majelis & Google Sheets)
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {savedProfile.fullName}{' '}
                  <span className="font-normal text-xs text-slate-500 dark:text-slate-400">
                    ({savedProfile.wilayah}
                    {savedProfile.phone ? ` · ${savedProfile.phone}` : ''})
                  </span>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
              <button
                type="button"
                onClick={() => setShowRecoveryPanel((v) => !v)}
                className="min-h-[38px] px-3.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 flex items-center gap-1.5 cursor-pointer"
              >
                <History className="w-3.5 h-3.5" />
                <span>Pulihkan Akun HP Lama</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingProfile(true);
                  setShowRecoveryPanel(false);
                }}
                className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Ubah Identitas</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#C2410C] dark:text-white">
                  Identitas Peserta Kuis Jemaat
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Isi sekali agar Poin & Streak Benar Anda tersimpan atas nama Anda untuk evaluasi hadiah Majelis Jemaat.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                <button
                  type="button"
                  onClick={() => setShowRecoveryPanel((v) => !v)}
                  className="min-h-[36px] px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100/80 flex items-center gap-1.5 cursor-pointer"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Pulihkan Akun HP Lama</span>
                </button>
                {savedProfile && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProfile(false);
                      setProfileError('');
                    }}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer px-2"
                  >
                    Batal
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="quiz-name" className="block text-xs font-semibold mb-1">
                  Nama Lengkap Jemaat
                </label>
                <input
                  id="quiz-name"
                  type="text"
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="Contoh: Ibu Marta Kambuaya"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor="quiz-wilayah" className="block text-xs font-semibold mb-1">
                  Wilayah Pelayanan (Rayon / KSP)
                </label>
                <select
                  id="quiz-wilayah"
                  value={profileWilayah}
                  onChange={(e) => setProfileWilayah(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
                >
                  {wilayahOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="quiz-phone" className="block text-xs font-semibold mb-1">
                  No. HP / WhatsApp (Opsional)
                </label>
                <input
                  id="quiz-phone"
                  type="tel"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-mono-num"
                />
              </div>
            </div>

            {profileError && (
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {profileError}
              </p>
            )}

            <button
              type="submit"
              className="min-h-[42px] px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120] text-white text-xs font-semibold cursor-pointer"
            >
              Simpan Profil Peserta
            </button>
          </form>
        )}

        {recoveryNotice && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
            <span>{recoveryNotice}</span>
            <button
              type="button"
              onClick={() => setRecoveryNotice('')}
              className="text-[11px] underline shrink-0 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {showRecoveryPanel && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <History className="w-4 h-4 text-[#C2410C] dark:text-[#E5A93C]" />
                  <span>Pulihkan Skor & Streak dari HP Lama</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ganti HP atau lupa ejaan? Ketik <strong>No. HP/WA</strong> (minimal 4 digit), ketik sebagian <strong>Nama</strong>, atau pilih <strong>Rayon/KSP</strong> lalu klik nama Anda.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRecoveryPanel(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                Tutup
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2 relative">
                <label htmlFor="quiz-recover-query" className="sr-only">
                  Cari No. HP atau Nama Peserta Terdaftar
                </label>
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="quiz-recover-query"
                  type="text"
                  value={recoverQuery}
                  onChange={(e) => setRecoverQuery(e.target.value)}
                  placeholder="Ketik No. HP/WA (cth: 0812 atau 2233) atau sebagian Nama..."
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor="quiz-recover-wilayah" className="sr-only">
                  Filter Rayon / KSP Peserta Terdaftar
                </label>
                <select
                  id="quiz-recover-wilayah"
                  value={recoverWilayah}
                  onChange={(e) => setRecoverWilayah(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
                >
                  <option value="Semua">Semua Rayon & KSP</option>
                  {wilayahOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {recoverLoading ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mencari daftar peserta terdaftar di server...
              </p>
            ) : recoverCandidates.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tidak ada peserta terdaftar yang cocok dengan pencarian tersebut.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {recoverCandidates.map((cand) => (
                  <div
                    key={cand.participantId}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div>
                      <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        {cand.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {cand.wilayah}
                        {cand.maskedPhone ? ` · WA: ${cand.maskedPhone}` : ''}
                        {` · ${cand.totalScore} Poin · Streak Maks: ${cand.bestStreak} Hari`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreCandidate(cand)}
                      className="min-h-[34px] px-3.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120] text-white text-xs font-semibold shrink-0 cursor-pointer self-start sm:self-center"
                    >
                      Pulihkan Akun Ini
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {loading && (
        <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-12 text-center space-y-4 shadow-sm">
          <div className="w-10 h-10 border-4 border-[#C2410C] border-t-transparent dark:border-[#D4AF37] dark:border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            Menyiapkan Renungan & Kuis hari ini...
          </p>
        </div>
      )}

      {error && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">{error}</p>
          <button
            type="button"
            onClick={fetchContent}
            className="px-4 py-2 rounded-xl bg-[#C2410C] text-white text-xs font-semibold hover:bg-[#9A3412] transition-colors cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {!loading && !error && data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Renungan Harian */}
          <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C2410C] dark:text-[#D4AF37] uppercase tracking-wider">
                  <BookOpen className="w-4 h-4" />
                  <span>Renungan Rohani Harian</span>
                </span>
                <span className="text-xs font-medium px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  {data.devotion.scripture}
                </span>
              </div>

              <h2 className="font-display text-lg lg:text-xl font-bold text-[#C2410C] dark:text-white leading-snug">
                {data.devotion.title}
              </h2>

              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                {data.devotion.content}
              </p>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 space-y-1.5">
                <p className="text-xs font-bold text-[#C2410C] dark:text-[#D4AF37]">
                  Refleksi Pribadi & Keluarga:
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {data.devotion.reflection}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleShareDevotion}
                className="min-h-[40px] px-4 rounded-xl bg-[#C2410C]/10 hover:bg-[#C2410C]/20 dark:bg-[#D4AF37]/20 dark:hover:bg-[#D4AF37]/30 text-[#C2410C] dark:text-[#E5A93C] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Bagikan Renungan</span>
              </button>
              <button
                type="button"
                onClick={fetchContent}
                className="min-h-[40px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Muat Renungan Lain</span>
              </button>
            </div>
          </div>

          {/* Kuis Alkitab Interaktif */}
          <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C2410C] dark:text-[#D4AF37] uppercase tracking-wider">
                  <HelpCircle className="w-4 h-4" />
                  <span>Kuis Alkitab Interaktif</span>
                </span>
                <span className="text-xs font-medium px-2.5 py-1 rounded-lg bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-300 border border-orange-200 dark:border-orange-800">
                  {data.quiz.bibleReference}
                </span>
              </div>

              <h2 className="font-display text-base lg:text-lg font-bold text-[#C2410C] dark:text-white leading-snug">
                {data.quiz.question}
              </h2>

              <div className="space-y-2.5 pt-2">
                {data.quiz.options.map((opt, idx) => {
                  let btnStyle =
                    'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 hover:border-[#C2410C] dark:hover:border-[#D4AF37]';
                  if (selectedOption === idx) {
                    btnStyle =
                      'border-[#C2410C] bg-orange-50 dark:bg-orange-950/50 text-[#C2410C] dark:text-orange-200 font-semibold';
                  }
                  if (hasSubmitted) {
                    if (idx === data.quiz.correctAnswerIndex) {
                      btnStyle =
                        'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 font-semibold';
                    } else if (selectedOption === idx && idx !== data.quiz.correctAnswerIndex) {
                      btnStyle =
                        'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 font-semibold';
                    }
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={hasSubmitted}
                      onClick={() => handleSelectOption(idx)}
                      className={`w-full text-left min-h-[46px] px-4 py-3 rounded-xl border transition-all text-xs lg:text-sm flex items-center justify-between cursor-pointer ${btnStyle}`}
                    >
                      <span>
                        <strong className="mr-2 font-mono">{String.fromCharCode(65 + idx)}.</strong>
                        {opt}
                      </span>
                      {hasSubmitted && idx === data.quiz.correctAnswerIndex && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 ml-2" />
                      )}
                      {hasSubmitted &&
                        selectedOption === idx &&
                        idx !== data.quiz.correctAnswerIndex && (
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0 ml-2" />
                        )}
                    </button>
                  );
                })}
              </div>

              {hasSubmitted && (
                <div
                  className={`p-4 rounded-xl border text-xs space-y-1.5 ${
                    selectedOption === data.quiz.correctAnswerIndex
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  <p className="font-bold flex items-center gap-1.5">
                    {selectedOption === data.quiz.correctAnswerIndex ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>Jawaban Anda Benar! (+10 Poin)</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4 text-rose-600" />
                        <span>Jawaban Kurang Tepat.</span>
                      </>
                    )}
                  </p>
                  <p className="leading-relaxed text-slate-700 dark:text-slate-300">
                    {data.quiz.explanation}
                  </p>
                  {saveNotice && (
                    <p className="text-[11px] font-medium opacity-90 pt-1">{saveNotice}</p>
                  )}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              {!hasSubmitted ? (
                <button
                  type="button"
                  disabled={selectedOption === null || savingQuiz}
                  onClick={handleSubmitQuiz}
                  className={`w-full min-h-[44px] rounded-xl text-xs font-semibold text-white transition-colors cursor-pointer ${
                    selectedOption === null || savingQuiz
                      ? 'bg-slate-300 dark:bg-slate-700 cursor-not-allowed'
                      : 'bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120]'
                  }`}
                >
                  {savingQuiz ? 'Menyimpan Skor...' : 'Kirim Jawaban'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={fetchContent}
                  className="w-full min-h-[44px] rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Pertanyaan Kuis Berikutnya</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Peringkat Teratas Jemaat */}
      <section className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#D4AF37]" />
            <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
              Peringkat Teratas Jemaat
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Rekap lengkap & penilaian periode hadiah tersedia di Dashboard Majelis.
          </p>
        </div>

        {topLeaderboard.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Belum ada skor jemaat yang tercatat. Isi identitas di atas dan jawab kuis hari ini untuk masuk klasemen.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {topLeaderboard.map((row, idx) => (
              <div
                key={row.participantId}
                className={`p-3.5 rounded-xl border space-y-1.5 ${
                  idx === 0
                    ? 'bg-amber-50/70 dark:bg-amber-950/20 border-[#D4AF37]'
                    : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#C2410C] dark:text-[#E5A93C]">
                    #{idx + 1}
                  </span>
                  <span className="font-mono-num text-xs font-bold text-slate-900 dark:text-white">
                    {row.totalScore} Poin
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {row.fullName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {row.wilayah}
                </p>
                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Streak Tertinggi: {row.bestStreak} · Aktif: {row.activeDaysCount} hari
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
