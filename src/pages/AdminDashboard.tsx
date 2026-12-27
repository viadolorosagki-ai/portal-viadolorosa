import React, { useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  Check,
  CloudCog,
  Copy,
  Download,
  FileText,
  HeartHandshake,
  Image as ImageIcon,
  KeyRound,
  LogOut,
  Menu,
  Plus,
  Radio,
  RefreshCw,
  Save,
  ScrollText,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AdminUser,
  GalleryItem,
  HymnBook,
  LiturgyStep,
  PortalState,
  ScheduleCategory,
  ScheduleItem,
  SermonAudioItem,
  ServiceRequestStatus,
  UnsurType,
} from '../types';
import { getKspsByRayon, WILAYAH_HIERARCHY } from '../data/wilayah';
import {
  GOOGLE_APPS_SCRIPT_TEMPLATE,
  fetchQuizAttemptsFromServer,
  pullStateFromGoogleSheets,
} from '../services/storageSync';
import { normalizeWhatsappPhone } from '../services/serviceRequestHelpers';
import {
  QuizLeaderboardSortKey,
  aggregateQuizLeaderboard,
  formatWitDateKey,
  leaderboardToCsv,
  mergeQuizAttempts,
} from '../services/quizLeaderboardHelpers';
import { GoogleSheetsSyncPanel } from '../components/GoogleSheetsSyncPanel';
import {
  AdminGalleryFoldersPanel,
  AdminWartaSuaraPanel,
} from '../components/AdminMultimediaPanels';
import { AdminMajelisPanel } from '../components/AdminMajelisPanel';
import {
  loginAdminOnServer,
  setMediaAdminToken,
  updateServerPasswords,
} from '../services/mediaApi';

export type AdminTab =
  | 'jadwal'
  | 'warta'
  | 'liturgi'
  | 'galeri'
  | 'suara'
  | 'layanan'
  | 'kuis'
  | 'keuangan'
  | 'statistik'
  | 'majelis'
  | 'sync'
  | 'akun';

interface AdminDashboardProps {
  state: PortalState;
  currentUser: AdminUser | null;
  onLogin: (user: AdminUser) => void;
  onLogout: () => void;
  onUpdateState: (updater: (prev: PortalState) => PortalState, syncTab?: string) => void;
  onBackToPublic: () => void;
  initialTab?: AdminTab;
  sermons?: SermonAudioItem[];
  onServerSermonsChange?: (items: SermonAudioItem[]) => void;
  onServerGalleryChange?: (items: GalleryItem[]) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  state,
  currentUser,
  onLogin,
  onLogout,
  onUpdateState,
  onBackToPublic,
  initialTab = 'jadwal',
  sermons = [],
  onServerSermonsChange,
  onServerGalleryChange,
}) => {
  // Login Form States
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  // Dashboard Navigation
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');

  React.useEffect(() => {
    const superOnlyTabs: AdminTab[] = ['keuangan', 'statistik', 'majelis', 'sync', 'akun'];
    const multimediaTabs: AdminTab[] = ['galeri', 'suara'];
    if (currentUser?.role === 'multimedia') {
      setActiveTab(multimediaTabs.includes(initialTab) ? initialTab : 'galeri');
    } else if (
      currentUser &&
      currentUser.role !== 'superuser' &&
      (superOnlyTabs.includes(initialTab) || initialTab === 'suara')
    ) {
      setActiveTab('jadwal');
    } else {
      setActiveTab(initialTab);
    }
  }, [initialTab, currentUser]);

  // Jadwal Form State
  const [schTitle, setSchTitle] = useState('');
  const [schCategory, setSchCategory] = useState<ScheduleCategory>('Rayon/KSP');
  const [schUnsur, setSchUnsur] = useState<UnsurType>('PW');
  const [schRayon, setSchRayon] = useState('Rayon I');
  const [schKsp, setSchKsp] = useState('KSP 1');
  const [schDate, setSchDate] = useState('Rabu, 2 Desember 2026');
  const [schTime, setSchTime] = useState('18.00 WIT');
  const [schHost, setSchHost] = useState('');
  const [schAddress, setSchAddress] = useState('');
  const [schPelayan, setSchPelayan] = useState('');

  // Warta Announcement Form State
  const [annTitle, setAnnTitle] = useState('');
  const [annCat, setAnnCat] = useState<'Sidang & Sakramen' | 'Pelayanan' | 'Diakonia' | 'Umum'>('Umum');
  const [annDate, setAnnDate] = useState('');
  const [annSummary, setAnnSummary] = useState('');
  const [hutName, setHutName] = useState('');
  const [hutType, setHutType] = useState<'HUT Kelahiran' | 'HUT Pernikahan'>('HUT Kelahiran');
  const [hutDate, setHutDate] = useState('');
  const [hutWilayah, setHutWilayah] = useState('Rayon I · KSP 1');
  const [prayName, setPrayName] = useState('');
  const [prayCat, setPrayCat] = useState<'Sakit' | 'Duka' | 'Pemulihan'>('Sakit');
  const [prayNote, setPrayNote] = useState('');
  const [prayWilayah, setPrayWilayah] = useState('Rayon II · KSP 1');

  // Liturgi Step Form State
  const [litStepTitle, setLitStepTitle] = useState('');
  const [litStepInstr, setLitStepInstr] = useState('');
  const [litStepContent, setLitStepContent] = useState('');
  const [litStepHymnBook, setLitStepHymnBook] = useState<'' | HymnBook>('');
  const [litStepHymnNum, setLitStepHymnNum] = useState('');

  // Galeri Form State
  const [galTitle, setGalTitle] = useState('');
  const [galCategory, setGalCategory] = useState('Ibadah Raya');
  const [galDate, setGalDate] = useState('November 2026');
  const [galUrl, setGalUrl] = useState('');
  const [galCaption, setGalCaption] = useState('');

  // Sync & Password States
  const [gasUrlInput, setGasUrlInput] = useState(state.syncConfig.gasWebAppUrl);
  const [driveUrlInput, setDriveUrlInput] = useState(state.syncConfig.driveFolderUrl);
  const [copiedScript, setCopiedScript] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);

  const [newPwdAdmin1, setNewPwdAdmin1] = useState('');
  const [newPwdAdmin2, setNewPwdAdmin2] = useState('');
  const [newPwdMultimedia, setNewPwdMultimedia] = useState('');
  const [newPwdSuper, setNewPwdSuper] = useState('');
  const [waSecretariatInput, setWaSecretariatInput] = useState(
    state.profile.whatsappSecretariat || '6282355337793'
  );

  // Kuis & Peringkat Filter States
  const currentWitYear = Number(formatWitDateKey().slice(0, 4)) || new Date().getFullYear();
  const [quizYear, setQuizYear] = useState<number>(currentWitYear);
  const [quizStartDate, setQuizStartDate] = useState('');
  const [quizEndDate, setQuizEndDate] = useState('');
  const [quizRayonFilter, setQuizRayonFilter] = useState('Semua');
  const [quizSortBy, setQuizSortBy] = useState<QuizLeaderboardSortKey>('score');
  const [quizRefreshing, setQuizRefreshing] = useState(false);

  const notify = (msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => setFeedbackMsg(''), 3500);
  };

  const handleSessionExpired = (msg?: string) => {
    setMediaAdminToken('');
    setLoginError(msg || 'Sesi server berakhir. Silakan login ulang.');
    onLogout();
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const uname = username.trim();
    if (!uname || !password) return;

    setLoginBusy(true);
    setLoginError('');
    try {
      // Primary authority: verify credentials against the CasaOS Express server and obtain a signed token
      const serverAuth = await loginAdminOnServer(uname, password);
      if (serverAuth.ok && serverAuth.user) {
        setPassword('');
        onLogin({ ...serverAuth.user, password: '' } as AdminUser);
        return;
      }

      // If the server responded and rejected the login (e.g. 401), never fall back to stale localStorage
      if (!serverAuth.offline) {
        setLoginError(serverAuth.error || 'Username atau kata sandi tidak sesuai.');
        return;
      }

      // Offline / static preview fallback only
      const matched = state.users.find(
        (u) => u.username.toLowerCase() === uname.toLowerCase() && u.password === password
      );
      if (!matched) {
        setLoginError('Username atau kata sandi tidak sesuai.');
        return;
      }
      setPassword('');
      onLogin(matched);
    } finally {
      setLoginBusy(false);
    }
  };

  // Unauthenticated View -> Login Card
  if (!currentUser) {
    return (
      <div className="max-w-md mx-auto py-6">
        <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#C2410C] dark:text-[#E5A93C]">
              <ShieldCheck className="w-4 h-4" />
              <span>Akses Majelis & Pengurus Gereja</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Login Dashboard Admin
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Masuk menggunakan akun <span className="font-mono-num font-semibold">admin1</span>,{' '}
              <span className="font-mono-num font-semibold">admin2</span>,{' '}
              <span className="font-mono-num font-semibold">multimedia</span>, atau{' '}
              <span className="font-mono-num font-semibold">superuser</span>.
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-user" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Username
              </label>
              <input
                id="admin-user"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin1 / admin2 / multimedia / superuser"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="admin-pass" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Kata Sandi
              </label>
              <input
                id="admin-pass"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan kata sandi"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            {loginError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{loginError}</p>
            )}

            <button
              type="submit"
              disabled={loginBusy}
              className="w-full min-h-[46px] rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:hover:bg-[#E5A93C] text-white dark:text-[#0B1120] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {loginBusy ? 'Memverifikasi...' : 'Masuk ke Dashboard'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div>
              <button
                type="button"
                onClick={onBackToPublic}
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                ← Kembali ke Halaman Jemaat
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isSuperUser = currentUser.role === 'superuser';
  const isMultimedia = currentUser.role === 'multimedia';

  const navTabs: {
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    superOnly?: boolean;
    multimediaAccess?: boolean;
  }[] = [
    { id: 'jadwal', label: 'Jadwal Ibadah', icon: CalendarDays },
    { id: 'warta', label: 'Warta Jemaat', icon: FileText },
    { id: 'liturgi', label: 'Tata Ibadah', icon: ScrollText },
    { id: 'galeri', label: 'Galeri', icon: ImageIcon, multimediaAccess: true },
    { id: 'suara', label: 'Khotbah & Renungan', icon: Radio, multimediaAccess: true },
    { id: 'layanan', label: 'Layanan Jemaat', icon: HeartHandshake },
    { id: 'kuis', label: 'Kuis & Peringkat', icon: Trophy },
    { id: 'keuangan', label: 'Laporan Kas Jemaat', icon: Wallet, superOnly: true },
    { id: 'statistik', label: 'Data Statistik', icon: BarChart3, superOnly: true },
    { id: 'majelis', label: 'Struktur Majelis', icon: Users, superOnly: true },
    { id: 'sync', label: 'Sync Sheets & Drive', icon: CloudCog, superOnly: true },
    { id: 'akun', label: 'Manajemen Akun', icon: KeyRound, superOnly: true },
  ];

  const allowedTabs = navTabs.filter((t) => {
    if (isMultimedia) return Boolean(t.multimediaAccess);
    if (t.id === 'suara') return isSuperUser;
    return !t.superOnly || isSuperUser;
  });

  // Handlers for CRUD
  const handleAddSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const newItem: ScheduleItem = {
      id: `sch-${Date.now()}`,
      title: schTitle,
      category: schCategory,
      unsur: schCategory === 'Ibadah Unsur' ? schUnsur : undefined,
      rayon: schCategory !== 'Ibadah Minggu' ? schRayon : undefined,
      ksp: schCategory !== 'Ibadah Minggu' ? schKsp : undefined,
      dateLabel: schDate,
      timeWit: schTime,
      hostFamily: schHost,
      address: schAddress,
      pelayanFirman: schPelayan,
      mapsQuery: `${schAddress || schHost} Sorong`,
    };
    onUpdateState((prev) => ({ ...prev, schedules: [newItem, ...prev.schedules] }), 'Jadwal');
    setSchTitle('');
    setSchHost('');
    setSchAddress('');
    setSchPelayan('');
    notify('Jadwal ibadah berhasil ditambahkan & disimpan.');
  };

  const handleDeleteSchedule = (id: string) => {
    onUpdateState(
      (prev) => ({ ...prev, schedules: prev.schedules.filter((s) => s.id !== id) }),
      'Jadwal'
    );
    notify('Jadwal ibadah dihapus.');
  };

  const handleAddAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateState(
      (prev) => ({
        ...prev,
        warta: {
          ...prev.warta,
          announcements: [
            {
              id: `ann-${Date.now()}`,
              title: annTitle,
              category: annCat,
              dateLabel: annDate || 'Minggu Ini',
              summary: annSummary,
            },
            ...prev.warta.announcements,
          ],
        },
      }),
      'Warta'
    );
    setAnnTitle('');
    setAnnDate('');
    setAnnSummary('');
    notify('Pengumuman warta berhasil ditambahkan.');
  };

  const handleAddBirthday = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateState(
      (prev) => ({
        ...prev,
        warta: {
          ...prev.warta,
          birthdays: [
            ...prev.warta.birthdays,
            {
              id: `hut-${Date.now()}`,
              name: hutName,
              type: hutType,
              dateLabel: hutDate,
              wilayah: hutWilayah,
            },
          ],
        },
      }),
      'Warta'
    );
    setHutName('');
    setHutDate('');
    notify('Daftar HUT jemaat diperbarui.');
  };

  const handleAddPrayer = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateState(
      (prev) => ({
        ...prev,
        warta: {
          ...prev.warta,
          prayerSupports: [
            ...prev.warta.prayerSupports,
            {
              id: `pray-${Date.now()}`,
              name: prayName,
              category: prayCat,
              locationOrNote: prayNote,
              wilayah: prayWilayah,
            },
          ],
        },
      }),
      'Warta'
    );
    setPrayName('');
    setPrayNote('');
    notify('Dukungan doa jemaat ditambahkan.');
  };

  const handleAddLiturgyStep = (e: React.FormEvent) => {
    e.preventDefault();
    const nextOrder = state.liturgy.steps.length + 1;
    const newStep: LiturgyStep = {
      id: `l-${Date.now()}`,
      order: nextOrder,
      title: litStepTitle,
      type: litStepHymnBook ? 'nyanyian' : 'doa',
      instruction: litStepInstr,
      content: litStepContent,
      hymnBook: litStepHymnBook || undefined,
      hymnNumber: litStepHymnBook && litStepHymnNum ? Number(litStepHymnNum) : undefined,
      hymnVersesLabel:
        litStepHymnBook && litStepHymnNum
          ? `${litStepHymnBook} No. ${litStepHymnNum}`
          : undefined,
    };
    onUpdateState(
      (prev) => ({
        ...prev,
        liturgy: { ...prev.liturgy, steps: [...prev.liturgy.steps, newStep] },
      }),
      'Liturgi'
    );
    setLitStepTitle('');
    setLitStepInstr('');
    setLitStepContent('');
    setLitStepHymnBook('');
    setLitStepHymnNum('');
    notify('Bagian tata ibadah ditambahkan.');
  };

  const handleAddGallery = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateState(
      (prev) => ({
        ...prev,
        gallery: [
          {
            id: `gal-${Date.now()}`,
            title: galTitle,
            category: galCategory,
            dateLabel: galDate,
            imageUrl: galUrl,
            caption: galCaption,
          },
          ...prev.gallery,
        ],
      }),
      'Galeri'
    );
    setGalTitle('');
    setGalUrl('');
    setGalCaption('');
    notify('Foto galeri berhasil ditambahkan.');
  };

  const handlePullSync = async () => {
    setSyncBusy(true);
    const res = await pullStateFromGoogleSheets(gasUrlInput);
    if (res.ok && res.data) {
      onUpdateState(
        (prev) => ({
          ...prev,
          ...res.data,
          syncConfig: {
            ...prev.syncConfig,
            gasWebAppUrl: gasUrlInput,
            driveFolderUrl: driveUrlInput,
            lastSyncedAt: new Date().toLocaleString('id-ID'),
            lastSyncStatus: 'success',
            lastSyncMessage: res.message,
          },
        }),
        undefined
      );
    }
    setSyncBusy(false);
    notify(res.message);
  };

  const handleCopyGAS = async () => {
    try {
      await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_TEMPLATE);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleResetPassword = async (
    targetUsername: 'admin1' | 'admin2' | 'multimedia' | 'superuser',
    newPass: string
  ) => {
    const trimmed = newPass.trim();
    if (trimmed.length < 6) {
      notify('Kata sandi minimal 6 karakter.');
      return;
    }
    const serverRes = await updateServerPasswords({ [targetUsername]: trimmed });
    if (!serverRes.ok) {
      notify(
        serverRes.error ||
          `Gagal memperbarui kata sandi ${targetUsername} di server.`
      );
      return;
    }
    onUpdateState(
      (prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.username === targetUsername ? { ...u, password: trimmed } : u
        ),
      }),
      'Users'
    );
    if (targetUsername === 'admin1') setNewPwdAdmin1('');
    if (targetUsername === 'admin2') setNewPwdAdmin2('');
    if (targetUsername === 'multimedia') setNewPwdMultimedia('');
    if (targetUsername === 'superuser') setNewPwdSuper('');
    notify(`Kata sandi untuk ${targetUsername} berhasil diperbarui di server.`);
  };

  const kspsForForm = getKspsByRayon(schRayon);

  return (
    <div className="space-y-6">
      {/* Top Dashboard Header with Logout */}
      <div className="rounded-2xl bg-[#C2410C] text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-amber-100">
            Dashboard GKI Viadolorosa Malatiulus · {currentUser.roleTitle}
          </p>
          <h1 className="font-display text-xl sm:text-2xl font-bold mt-0.5">
            Selamat Datang, {currentUser.displayName}
          </h1>
          <p className="text-xs text-orange-100 mt-1">
            {state.syncConfig.lastSyncMessage || 'Penyimpanan LocalStorage & Sync aktif'}
            {state.syncConfig.lastSyncedAt ? ` · Terakhir: ${state.syncConfig.lastSyncedAt}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden min-h-[42px] px-3.5 rounded-xl bg-white/10 border border-white/20 text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
            <span>Menu Admin</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[42px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5A93C] text-[#0B1120] text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar (Logout)</span>
          </button>
        </div>
      </div>

      {feedbackMsg && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-xs sm:text-sm font-medium text-emerald-800 dark:text-emerald-200">
          {feedbackMsg}
        </div>
      )}

      {/* Mobile Dropdown Drawer Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-3 grid grid-cols-2 gap-2">
          {allowedTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setMobileMenuOpen(false);
                }}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[#C2410C] text-white dark:bg-[#D4AF37] dark:text-[#0B1120]'
                    : 'bg-slate-50 dark:bg-[#0B1120] text-slate-700 dark:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Desktop Sidebar + Content Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="hidden lg:block lg:col-span-3 rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-3 space-y-1">
          {allowedTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#C2410C] text-white dark:bg-[#D4AF37] dark:text-[#0B1120]'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-9 space-y-6">
          {/* TAB: JADWAL IBADAH */}
          {activeTab === 'jadwal' && (
            <div className="space-y-6">
              <form
                onSubmit={handleAddSchedule}
                className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
              >
                <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
                  Tambah Jadwal Ibadah Baru
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Judul Ibadah *</label>
                    <input
                      type="text"
                      required
                      value={schTitle}
                      onChange={(e) => setSchTitle(e.target.value)}
                      placeholder="Contoh: Ibadah Rayon I – KSP 1"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Kategori</label>
                    <select
                      value={schCategory}
                      onChange={(e) => setSchCategory(e.target.value as ScheduleCategory)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                    >
                      <option value="Rayon/KSP">Rayon / KSP</option>
                      <option value="Ibadah Unsur">Ibadah Unsur</option>
                      <option value="Ibadah Minggu">Ibadah Minggu</option>
                    </select>
                  </div>
                </div>

                {schCategory !== 'Ibadah Minggu' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {schCategory === 'Ibadah Unsur' && (
                      <div>
                        <label className="block text-xs font-semibold mb-1">Unsur</label>
                        <select
                          value={schUnsur}
                          onChange={(e) => setSchUnsur(e.target.value as UnsurType)}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                        >
                          {(['PKB', 'PW', 'PAM', 'PAR', 'Lansia'] as UnsurType[]).map((u) => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-semibold mb-1">Rayon</label>
                      <select
                        value={schRayon}
                        onChange={(e) => {
                          const r = e.target.value;
                          setSchRayon(r);
                          setSchKsp(getKspsByRayon(r)[0] || 'KSP 1');
                        }}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                      >
                        {WILAYAH_HIERARCHY.map((r) => (
                          <option key={r.name} value={r.name}>{r.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">KSP</label>
                      <select
                        value={schKsp}
                        onChange={(e) => setSchKsp(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                      >
                        {kspsForForm.map((k) => (
                          <option key={k} value={k}>{k}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Hari & Tanggal *</label>
                    <input
                      type="text"
                      required
                      value={schDate}
                      onChange={(e) => setSchDate(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Waktu (WIT) *</label>
                    <input
                      type="text"
                      required
                      value={schTime}
                      onChange={(e) => setSchTime(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Pelayan Firman *</label>
                    <input
                      type="text"
                      required
                      value={schPelayan}
                      onChange={(e) => setSchPelayan(e.target.value)}
                      placeholder="Pdt. / Pnt. / Sym."
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Keluarga Tuan Rumah / Lokasi *</label>
                    <input
                      type="text"
                      required
                      value={schHost}
                      onChange={(e) => setSchHost(e.target.value)}
                      placeholder="Kel. Bapak ..."
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Alamat Wilayah Malatiulus *</label>
                    <input
                      type="text"
                      required
                      value={schAddress}
                      onChange={(e) => setSchAddress(e.target.value)}
                      placeholder="Jl. Malatiulus ..."
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Simpan Jadwal ke Portal & Sheets</span>
                </button>
              </form>

              <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {state.schedules.map((s) => (
                  <div key={s.id} className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{s.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {s.dateLabel} · {s.timeWit} · {s.hostFamily}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteSchedule(s.id)}
                      aria-label={`Hapus ${s.title}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB: WARTA JEMAAT */}
          {activeTab === 'warta' && (
            <div className="space-y-6">
              {/* Pengaturan PDF Warta & Header */}
              <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
                  Pengaturan Edisi & Unduhan PDF Warta
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Judul Edisi Warta</label>
                    <input
                      type="text"
                      value={state.warta.editionTitle}
                      onChange={(e) =>
                        onUpdateState(
                          (prev) => ({
                            ...prev,
                            warta: { ...prev.warta, editionTitle: e.target.value },
                          }),
                          'Warta'
                        )
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Tanggal Terbit</label>
                    <input
                      type="text"
                      value={state.warta.publishDate}
                      onChange={(e) =>
                        onUpdateState(
                          (prev) => ({
                            ...prev,
                            warta: { ...prev.warta, publishDate: e.target.value },
                          }),
                          'Warta'
                        )
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    URL File PDF Warta (Google Drive)
                  </label>
                  <input
                    type="url"
                    value={state.warta.pdfDriveUrl}
                    onChange={(e) =>
                      onUpdateState(
                        (prev) => ({
                          ...prev,
                          warta: { ...prev.warta, pdfDriveUrl: e.target.value },
                        }),
                        'Warta'
                      )
                    }
                    placeholder="https://drive.google.com/file/d/..."
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>

                <label className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={state.warta.allowPdfDownload}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onUpdateState(
                        (prev) => ({
                          ...prev,
                          warta: { ...prev.warta, allowPdfDownload: checked },
                        }),
                        'Warta'
                      );
                      notify(
                        checked
                          ? 'Tombol Unduh PDF Warta diaktifkan untuk Jemaat.'
                          : 'Tombol Unduh PDF Warta disembunyikan dari halaman Jemaat.'
                      );
                    }}
                    className="w-5 h-5 accent-[#C2410C]"
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      Izinkan Jemaat Download PDF
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Jika dinonaktifkan, tombol unduh PDF pada halaman Warta Jemaat otomatis tersembunyi.
                    </p>
                  </div>
                </label>
              </div>

              {/* Tambah Pengumuman */}
              <form
                onSubmit={handleAddAnnouncement}
                className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
              >
                <h3 className="font-display text-base font-bold text-[#C2410C] dark:text-white">
                  Tambah Pengumuman Mingguan
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="Judul Pengumuman *"
                    className="sm:col-span-2 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  />
                  <select
                    value={annCat}
                    onChange={(e) =>
                      setAnnCat(
                        e.target.value as 'Sidang & Sakramen' | 'Pelayanan' | 'Diakonia' | 'Umum'
                      )
                    }
                    className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  >
                    <option value="Sidang & Sakramen">Sidang & Sakramen</option>
                    <option value="Pelayanan">Pelayanan</option>
                    <option value="Diakonia">Diakonia</option>
                    <option value="Umum">Umum</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={annDate}
                  onChange={(e) => setAnnDate(e.target.value)}
                  placeholder="Waktu / Tanggal (cth: Sabtu, 28 Nov 2026 · 09.00 WIT)"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                />
                <textarea
                  rows={3}
                  required
                  value={annSummary}
                  onChange={(e) => setAnnSummary(e.target.value)}
                  placeholder="Isi pengumuman lengkap *"
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-xl bg-[#C2410C] text-white dark:bg-[#D4AF37] dark:text-[#0B1120] text-xs font-semibold cursor-pointer"
                >
                  Tambah Pengumuman
                </button>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                  {state.warta.announcements.map((a) => (
                    <div key={a.id} className="py-2.5 flex items-center justify-between gap-3">
                      <span className="text-sm font-medium">{a.title}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateState(
                            (prev) => ({
                              ...prev,
                              warta: {
                                ...prev.warta,
                                announcements: prev.warta.announcements.filter((x) => x.id !== a.id),
                              },
                            }),
                            'Warta'
                          )
                        }
                        className="text-rose-600 p-2 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </form>

              {/* HUT & Doa */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <form
                  onSubmit={handleAddBirthday}
                  className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
                >
                  <h3 className="font-display text-base font-bold text-[#C2410C] dark:text-white">
                    Tambah Daftar HUT Jemaat
                  </h3>
                  <input
                    type="text"
                    required
                    value={hutName}
                    onChange={(e) => setHutName(e.target.value)}
                    placeholder="Nama Jemaat / Pasangan *"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={hutType}
                      onChange={(e) =>
                        setHutType(e.target.value as 'HUT Kelahiran' | 'HUT Pernikahan')
                      }
                      className="min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                    >
                      <option value="HUT Kelahiran">HUT Kelahiran</option>
                      <option value="HUT Pernikahan">HUT Pernikahan</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={hutDate}
                      onChange={(e) => setHutDate(e.target.value)}
                      placeholder="Tanggal (29 Nov)"
                      className="min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    value={hutWilayah}
                    onChange={(e) => setHutWilayah(e.target.value)}
                    placeholder="Rayon / KSP"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-xl bg-[#C2410C] text-white text-xs font-semibold cursor-pointer"
                  >
                    Tambah HUT
                  </button>
                </form>

                <form
                  onSubmit={handleAddPrayer}
                  className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
                >
                  <h3 className="font-display text-base font-bold text-[#C2410C] dark:text-white">
                    Tambah Dukungan Doa Sakit / Duka
                  </h3>
                  <input
                    type="text"
                    required
                    value={prayName}
                    onChange={(e) => setPrayName(e.target.value)}
                    placeholder="Nama Jemaat *"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  />
                  <select
                    value={prayCat}
                    onChange={(e) => setPrayCat(e.target.value as 'Sakit' | 'Duka' | 'Pemulihan')}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <option value="Sakit">Sakit</option>
                    <option value="Pemulihan">Pemulihan</option>
                    <option value="Duka">Berita Duka</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={prayNote}
                    onChange={(e) => setPrayNote(e.target.value)}
                    placeholder="Lokasi RS / Keterangan *"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                  />
                  <input
                    type="text"
                    value={prayWilayah}
                    onChange={(e) => setPrayWilayah(e.target.value)}
                    placeholder="Rayon / KSP"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-xl bg-[#C2410C] text-white text-xs font-semibold cursor-pointer"
                  >
                    Tambah Dukungan Doa
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* TAB: TATA IBADAH MINGGU */}
          {activeTab === 'liturgi' && (
            <div className="space-y-6">
              <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
                  Informasi Utama Tata Ibadah Minggu
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Tanggal Ibadah</label>
                    <input
                      type="text"
                      value={state.liturgy.sundayDate}
                      onChange={(e) =>
                        onUpdateState(
                          (prev) => ({
                            ...prev,
                            liturgy: { ...prev.liturgy, sundayDate: e.target.value },
                          }),
                          'Liturgi'
                        )
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Tema Khotbah</label>
                    <input
                      type="text"
                      value={state.liturgy.theme}
                      onChange={(e) =>
                        onUpdateState(
                          (prev) => ({
                            ...prev,
                            liturgy: { ...prev.liturgy, theme: e.target.value },
                          }),
                          'Liturgi'
                        )
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Pelayan Firman</label>
                    <input
                      type="text"
                      value={state.liturgy.pelayanFirman}
                      onChange={(e) =>
                        onUpdateState(
                          (prev) => ({
                            ...prev,
                            liturgy: { ...prev.liturgy, pelayanFirman: e.target.value },
                          }),
                          'Liturgi'
                        )
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Pembacaan Alkitab</label>
                    <input
                      type="text"
                      value={state.liturgy.pembacaanAlkitab}
                      onChange={(e) =>
                        onUpdateState(
                          (prev) => ({
                            ...prev,
                            liturgy: { ...prev.liturgy, pembacaanAlkitab: e.target.value },
                          }),
                          'Liturgi'
                        )
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                </div>
              </div>

              <form
                onSubmit={handleAddLiturgyStep}
                className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
              >
                <h3 className="font-display text-base font-bold text-[#C2410C] dark:text-white">
                  Tambah Urutan Tata Ibadah
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={litStepTitle}
                    onChange={(e) => setLitStepTitle(e.target.value)}
                    placeholder="Judul Langkah (cth: Nyanyian Syukur) *"
                    className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  />
                  <input
                    type="text"
                    value={litStepInstr}
                    onChange={(e) => setLitStepInstr(e.target.value)}
                    placeholder="Petunjuk (cth: Jemaat berdiri)"
                    className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={litStepHymnBook}
                    onChange={(e) => setLitStepHymnBook(e.target.value as '' | HymnBook)}
                    className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  >
                    <option value="">Tanpa Lagu (Teks Liturgi Saja)</option>
                    <option value="NR">NR (Nyanyian Rohani)</option>
                    <option value="KJ">KJ (Kidung Jemaat)</option>
                    <option value="PKJ">PKJ (Pelengkap Kidung Jemaat)</option>
                    <option value="NKB">NKB (Nyanyian Kidung Baru)</option>
                    <option value="DSL">DSL (Dua Sahabat Lama)</option>
                  </select>
                  <input
                    type="number"
                    disabled={!litStepHymnBook}
                    value={litStepHymnNum}
                    onChange={(e) => setLitStepHymnNum(e.target.value)}
                    placeholder="Nomor Lagu (cth: 1)"
                    className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm disabled:opacity-50"
                  />
                </div>
                <textarea
                  rows={3}
                  value={litStepContent}
                  onChange={(e) => setLitStepContent(e.target.value)}
                  placeholder="Teks doa / liturgi / nas pembacaan..."
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-xl bg-[#C2410C] text-white text-xs font-semibold cursor-pointer"
                >
                  Tambah Langkah Liturgi
                </button>
              </form>

              <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {state.liturgy.steps.map((st) => (
                  <div key={st.id} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">
                        {st.order}. {st.title}{' '}
                        {st.hymnVersesLabel ? `(${st.hymnVersesLabel})` : ''}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                        {st.instruction || st.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateState(
                          (prev) => ({
                            ...prev,
                            liturgy: {
                              ...prev.liturgy,
                              steps: prev.liturgy.steps
                                .filter((x) => x.id !== st.id)
                                .map((x, idx) => ({ ...x, order: idx + 1 })),
                            },
                          }),
                          'Liturgi'
                        )
                      }
                      className="text-rose-600 p-2 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB: GALERI FOTO */}
          {activeTab === 'galeri' && (
            <div className="space-y-6">
              <AdminGalleryFoldersPanel
                onPublicGallerySynced={(items) => onServerGalleryChange?.(items)}
                onNotify={notify}
                onSessionExpired={() =>
                  handleSessionExpired('Sesi server berakhir. Silakan login ulang.')
                }
              />

              <form
                onSubmit={handleAddGallery}
                className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
              >
                <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
                  Tambah Foto Kegiatan Alternatif (Tautan Google Drive)
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={galTitle}
                    onChange={(e) => setGalTitle(e.target.value)}
                    placeholder="Judul Kegiatan *"
                    className="sm:col-span-2 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  />
                  <input
                    type="text"
                    value={galDate}
                    onChange={(e) => setGalDate(e.target.value)}
                    placeholder="Bulan / Tahun"
                    className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={galCategory}
                    onChange={(e) => setGalCategory(e.target.value)}
                    placeholder="Kategori (cth: Ibadah Raya / Diakonia)"
                    className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  />
                  <input
                    type="url"
                    value={galUrl}
                    onChange={(e) => setGalUrl(e.target.value)}
                    placeholder="URL Gambar Google Drive (opsional)"
                    className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  value={galCaption}
                  onChange={(e) => setGalCaption(e.target.value)}
                  placeholder="Keterangan foto *"
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-xl bg-[#C2410C] text-white text-xs font-semibold cursor-pointer"
                >
                  Simpan ke Galeri
                </button>
              </form>

              <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {state.gallery.map((g) => (
                  <div key={g.id} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">{g.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {g.category} · {g.dateLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateState(
                          (prev) => ({
                            ...prev,
                            gallery: prev.gallery.filter((x) => x.id !== g.id),
                          }),
                          'Galeri'
                        )
                      }
                      className="text-rose-600 p-2 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB: WARTA SUARA (AUDIO KHOTBAH CASAOS) */}
          {activeTab === 'suara' && (isMultimedia || isSuperUser) && (
            <AdminWartaSuaraPanel
              sermons={sermons}
              onSermonsUpdated={(items) => onServerSermonsChange?.(items)}
              onNotify={notify}
              onSessionExpired={() =>
                handleSessionExpired('Sesi server berakhir. Silakan login ulang.')
              }
            />
          )}

          {/* SUPERUSER ONLY: KEUANGAN */}
          {activeTab === 'keuangan' && isSuperUser && (
            <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
              <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
                Pengelolaan Laporan Keuangan (Eksklusif Super User)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Periode Laporan</label>
                  <input
                    type="text"
                    value={state.finance.periodLabel}
                    onChange={(e) =>
                      onUpdateState(
                        (prev) => ({
                          ...prev,
                          finance: { ...prev.finance, periodLabel: e.target.value },
                        }),
                        'Keuangan'
                      )
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Saldo Kas Jemaat (IDR)</label>
                  <input
                    type="number"
                    value={state.finance.kasBalance}
                    onChange={(e) =>
                      onUpdateState(
                        (prev) => ({
                          ...prev,
                          finance: { ...prev.finance, kasBalance: Number(e.target.value) || 0 },
                        }),
                        'Keuangan'
                      )
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Penerimaan Minggu Lalu (IDR)</label>
                  <input
                    type="number"
                    value={state.finance.weeklyIncome}
                    onChange={(e) =>
                      onUpdateState(
                        (prev) => ({
                          ...prev,
                          finance: { ...prev.finance, weeklyIncome: Number(e.target.value) || 0 },
                        }),
                        'Keuangan'
                      )
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Pengeluaran Minggu Lalu (IDR)</label>
                  <input
                    type="number"
                    value={state.finance.weeklyExpense}
                    onChange={(e) =>
                      onUpdateState(
                        (prev) => ({
                          ...prev,
                          finance: { ...prev.finance, weeklyExpense: Number(e.target.value) || 0 },
                        }),
                        'Keuangan'
                      )
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Dana Pembangunan Terkumpul (IDR)</label>
                  <input
                    type="number"
                    value={state.finance.buildingFundCollected}
                    onChange={(e) =>
                      onUpdateState(
                        (prev) => ({
                          ...prev,
                          finance: {
                            ...prev.finance,
                            buildingFundCollected: Number(e.target.value) || 0,
                          },
                        }),
                        'Keuangan'
                      )
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Target Dana Pembangunan (IDR)</label>
                  <input
                    type="number"
                    value={state.finance.buildingFundTarget}
                    onChange={(e) =>
                      onUpdateState(
                        (prev) => ({
                          ...prev,
                          finance: {
                            ...prev.finance,
                            buildingFundTarget: Number(e.target.value) || 1,
                          },
                        }),
                        'Keuangan'
                      )
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                  />
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Perubahan angka langsung memperbarui halaman Keuangan Jemaat dan memicu sinkronisasi ke tab Keuangan Google Sheets.
              </p>
            </div>
          )}

          {/* SUPERUSER ONLY: STATISTIK */}
          {activeTab === 'statistik' && isSuperUser && (
            <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
              <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
                Pengaturan & Sinkronisasi Data Statistik Jemaat
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Total Anggota Baptis</label>
                  <input
                    type="number"
                    value={state.statistics.totalBaptized}
                    onChange={(e) =>
                      onUpdateState(
                        (prev) => ({
                          ...prev,
                          statistics: {
                            ...prev.statistics,
                            totalBaptized: Number(e.target.value) || 0,
                          },
                        }),
                        'Statistik'
                      )
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Total Anggota Sidi</label>
                  <input
                    type="number"
                    value={state.statistics.totalSidi}
                    onChange={(e) =>
                      onUpdateState(
                        (prev) => ({
                          ...prev,
                          statistics: {
                            ...prev.statistics,
                            totalSidi: Number(e.target.value) || 0,
                          },
                        }),
                        'Statistik'
                      )
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Data Kepala Keluarga & Jiwa per Rayon
                </p>
                {state.statistics.rayonStats.map((r, idx) => (
                  <div
                    key={r.rayon}
                    className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center p-3 rounded-xl bg-slate-50 dark:bg-[#0B1120]"
                  >
                    <span className="text-sm font-semibold">{r.rayon}</span>
                    <div>
                      <label className="block text-[11px] text-slate-500">Jumlah KK</label>
                      <input
                        type="number"
                        value={r.kkCount}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          onUpdateState(
                            (prev) => ({
                              ...prev,
                              statistics: {
                                ...prev.statistics,
                                rayonStats: prev.statistics.rayonStats.map((item, i) =>
                                  i === idx ? { ...item, kkCount: val } : item
                                ),
                              },
                            }),
                            'Statistik'
                          );
                        }}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Laki-laki</label>
                      <input
                        type="number"
                        value={r.maleCount}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          onUpdateState(
                            (prev) => ({
                              ...prev,
                              statistics: {
                                ...prev.statistics,
                                rayonStats: prev.statistics.rayonStats.map((item, i) =>
                                  i === idx ? { ...item, maleCount: val } : item
                                ),
                              },
                            }),
                            'Statistik'
                          );
                        }}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Perempuan</label>
                      <input
                        type="number"
                        value={r.femaleCount}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          onUpdateState(
                            (prev) => ({
                              ...prev,
                              statistics: {
                                ...prev.statistics,
                                rayonStats: prev.statistics.rayonStats.map((item, i) =>
                                  i === idx ? { ...item, femaleCount: val } : item
                                ),
                              },
                            }),
                            'Statistik'
                          );
                        }}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB: LAYANAN JEMAAT MASUK */}
          {activeTab === 'layanan' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
                    Daftar Permohonan Layanan Jemaat ({(state.serviceRequests || []).length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Permohonan Doa, Jemaat Sakit, dan Pendaftaran Sakramen otomatis masuk ke sini dan tab <strong className="text-slate-700 dark:text-slate-200">Layanan</strong> Google Sheets. Tujuan WhatsApp Sekretariat: <span className="font-mono-num font-semibold">+{normalizeWhatsappPhone(state.profile.whatsappSecretariat)}</span>.
                  </p>
                </div>
              </div>

              {(state.serviceRequests || []).length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  Belum ada permohonan jemaat yang dikirim dari perangkat ini atau ditarik dari Google Sheets.
                </div>
              ) : (
                <div className="space-y-3">
                  {(state.serviceRequests || []).map((req) => (
                    <div
                      key={req.id}
                      className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-[#C2410C]/10 text-[#C2410C] dark:bg-[#D4AF37]/20 dark:text-[#E5A93C]">
                            {req.categoryLabel}
                            {req.serviceType ? ` · ${req.serviceType}` : ''}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {req.createdAt}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Status permohonan ${req.applicantName}`}
                            value={req.status}
                            onChange={(e) => {
                              const nextStatus = e.target.value as ServiceRequestStatus;
                              onUpdateState(
                                (prev) => ({
                                  ...prev,
                                  serviceRequests: (prev.serviceRequests || []).map((r) =>
                                    r.id === req.id ? { ...r, status: nextStatus } : r
                                  ),
                                }),
                                'Layanan'
                              );
                              notify(`Status permohonan ${req.applicantName} diubah ke ${nextStatus}.`);
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                          >
                            <option value="Baru">Baru</option>
                            <option value="Diproses">Diproses</option>
                            <option value="Selesai">Selesai</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateState(
                                (prev) => ({
                                  ...prev,
                                  serviceRequests: (prev.serviceRequests || []).filter(
                                    (r) => r.id !== req.id
                                  ),
                                }),
                                'Layanan'
                              );
                              notify('Permohonan dihapus.');
                            }}
                            className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            aria-label="Hapus permohonan"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {req.applicantName}{' '}
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                          ({req.wilayah} · WA: {req.contactPhone})
                        </span>
                      </div>

                      {req.careLocation && (
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          <strong>Lokasi Perawatan / RS:</strong> {req.careLocation}
                        </p>
                      )}

                      <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line bg-slate-50 dark:bg-[#0B1120] p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                        {req.details}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB: KUIS & PERINGKAT JEMAAT */}
          {activeTab === 'kuis' && (() => {
            const allQuizAttempts = state.quizAttempts || [];
            const filteredAttemptsForSummary = allQuizAttempts.filter((a) => {
              const dk = (a.dateKey || a.submittedAt.slice(0, 10)).trim();
              if (quizStartDate && dk < quizStartDate) return false;
              if (quizEndDate && dk > quizEndDate) return false;
              if (quizRayonFilter !== 'Semua' && !a.wilayah.startsWith(quizRayonFilter)) {
                return false;
              }
              return true;
            });
            const quizLeaderboard = aggregateQuizLeaderboard(allQuizAttempts, {
              startDate: quizStartDate,
              endDate: quizEndDate,
              rayonFilter: quizRayonFilter,
              sortBy: quizSortBy,
            });
            const topScore = quizLeaderboard.reduce((max, r) => Math.max(max, r.totalScore), 0);
            const topStreak = quizLeaderboard.reduce((max, r) => Math.max(max, r.bestStreak), 0);
            const periodLabel =
              quizStartDate || quizEndDate
                ? `${quizStartDate || '...'} s/d ${quizEndDate || '...'}`
                : 'Semua Waktu';

            const applyPresetMonth = (monthNum?: number) => {
              if (!monthNum) {
                setQuizStartDate('');
                setQuizEndDate('');
                return;
              }
              const mm = String(monthNum).padStart(2, '0');
              const lastDay = new Date(quizYear, monthNum, 0).getDate();
              setQuizStartDate(`${quizYear}-${mm}-01`);
              setQuizEndDate(`${quizYear}-${mm}-${String(lastDay).padStart(2, '0')}`);
            };

            const handleRefreshQuiz = async () => {
              setQuizRefreshing(true);
              try {
                const remoteAttempts = await fetchQuizAttemptsFromServer();
                if (remoteAttempts.length > 0) {
                  onUpdateState((prev) => ({
                    ...prev,
                    quizAttempts: mergeQuizAttempts(prev.quizAttempts || [], remoteAttempts),
                  }));
                  notify(`Rekap kuis diperbarui (${remoteAttempts.length} aktivitas dimuat).`);
                } else {
                  notify('Data kuis sudah paling mutakhir.');
                }
              } finally {
                setQuizRefreshing(false);
              }
            };

            const handleDownloadCsv = () => {
              if (quizLeaderboard.length === 0) {
                notify('Belum ada data peserta pada periode ini untuk diunduh.');
                return;
              }
              const csv = leaderboardToCsv(quizLeaderboard, periodLabel);
              const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              const filePeriod = (quizStartDate || 'semua') + (quizEndDate ? `_${quizEndDate}` : '');
              link.href = url;
              link.download = `rekap-kuis-viadolorosa-${filePeriod}.csv`;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              URL.revokeObjectURL(url);
              notify('File rekap CSV siap dibuka di Microsoft Excel.');
            };

            const handleCopyWinnerSummary = () => {
              if (quizLeaderboard.length === 0) {
                notify('Belum ada data peserta untuk disalin.');
                return;
              }
              const top10 = quizLeaderboard.slice(0, 10);
              const lines = [
                `*REKAP PERINGKAT KUIS ALKITAB HARIAN*`,
                `GKI Viadolorosa Malatiulus`,
                `Periode: ${periodLabel}${quizRayonFilter !== 'Semua' ? ` (${quizRayonFilter})` : ''}`,
                ``,
                ...top10.map(
                  (r, idx) =>
                    `${idx + 1}. ${r.fullName} (${r.wilayah}) — ${r.totalScore} Poin | Streak Maks: ${r.bestStreak} Hari | Aktif: ${r.activeDaysCount} Hari`
                ),
              ];
              navigator.clipboard.writeText(lines.join('\n'));
              notify('Daftar 10 besar disalin untuk WhatsApp Majelis.');
            };

            const todayWit = formatWitDateKey();
            const currentWitMonth = Number(todayWit.slice(5, 7)) || 1;

            return (
              <div className="space-y-5">
                <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white flex items-center gap-2">
                        <Trophy className="w-5 h-5 text-amber-500" />
                        <span>Rekap Skor & Streak Kuis Alkitab Jemaat</span>
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Evaluasi perolehan Poin & Streak Benar per jemaat untuk penentuan hadiah HUT GKI Viadolorosa Malatiulus, Tutup Pelayanan Akhir Tahun, maupun evaluasi bulanan.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRefreshQuiz}
                        disabled={quizRefreshing}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${quizRefreshing ? 'animate-spin' : ''}`} />
                        <span>Muat Ulang</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyWinnerSummary}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin Top 10 WA</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadCsv}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:hover:bg-[#E5A93C] text-white dark:text-[#0B1120] text-xs font-semibold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh Rekap (.CSV)</span>
                      </button>
                    </div>
                  </div>

                  {/* Period Presets & Filters */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
                        Periode Cepat ({quizYear}):
                      </span>
                      <select
                        aria-label="Tahun evaluasi kuis"
                        value={quizYear}
                        onChange={(e) => setQuizYear(Number(e.target.value) || currentWitYear)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                      >
                        {[currentWitYear - 1, currentWitYear, currentWitYear + 1].map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => applyPresetMonth(undefined)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                          !quizStartDate && !quizEndDate
                            ? 'bg-[#C2410C] text-white border-[#C2410C] dark:bg-[#D4AF37] dark:text-[#0B1120] dark:border-[#D4AF37]'
                            : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        Semua Waktu
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPresetMonth(currentWitMonth)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#C2410C] cursor-pointer"
                      >
                        Bulan Ini
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPresetMonth(10)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 cursor-pointer"
                      >
                        HUT GKI (Oktober)
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPresetMonth(12)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 cursor-pointer"
                      >
                        Tutup Tahun (Desember)
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label htmlFor="quiz-start-date" className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Dari Tanggal
                        </label>
                        <input
                          id="quiz-start-date"
                          type="date"
                          value={quizStartDate}
                          onChange={(e) => setQuizStartDate(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="quiz-end-date" className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Sampai Tanggal
                        </label>
                        <input
                          id="quiz-end-date"
                          type="date"
                          value={quizEndDate}
                          onChange={(e) => setQuizEndDate(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="quiz-rayon-filter" className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Filter Rayon
                        </label>
                        <select
                          id="quiz-rayon-filter"
                          value={quizRayonFilter}
                          onChange={(e) => setQuizRayonFilter(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          <option value="Semua">Semua Rayon (I–IV)</option>
                          {WILAYAH_HIERARCHY.map((r) => (
                            <option key={r.name} value={r.name}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="quiz-sort-by" className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Urutkan Penilaian
                        </label>
                        <select
                          id="quiz-sort-by"
                          value={quizSortBy}
                          onChange={(e) => setQuizSortBy(e.target.value as QuizLeaderboardSortKey)}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                        >
                          <option value="score">Skor Total (Poin Tertinggi)</option>
                          <option value="bestStreak">Streak Benar Tertinggi (Hari)</option>
                          <option value="currentStreak">Streak Aktif Saat Ini</option>
                          <option value="activeDays">Hari Aktif Terbanyak</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>

                {/* KPI Summary */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-4">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Peserta Aktif</p>
                    <p className="text-xl font-display font-bold font-mono-num text-slate-900 dark:text-white mt-0.5">
                      {quizLeaderboard.length} Jemaat
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-4">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Jawaban Periode</p>
                    <p className="text-xl font-display font-bold font-mono-num text-slate-900 dark:text-white mt-0.5">
                      {filteredAttemptsForSummary.length} Kuis
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-4">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Skor Tertinggi</p>
                    <p className="text-xl font-display font-bold font-mono-num text-[#C2410C] dark:text-[#E5A93C] mt-0.5">
                      {topScore} Poin
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-4">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Streak Benar Tertinggi</p>
                    <p className="text-xl font-display font-bold font-mono-num text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {topStreak} Hari
                    </p>
                  </div>
                </div>

                {/* Ranked Leaderboard */}
                {quizLeaderboard.length === 0 ? (
                  <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    Belum ada jawaban kuis jemaat pada rentang tanggal & filter wilayah yang dipilih.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {quizLeaderboard.map((row, idx) => (
                      <div
                        key={row.participantId}
                        className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3">
                          <span
                            className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-bold font-mono-num shrink-0 ${
                              idx === 0
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                                : idx === 1
                                  ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                                  : idx === 2
                                    ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300'
                                    : 'bg-slate-100 text-slate-600 dark:bg-[#0B1120] dark:text-slate-400'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                              {row.fullName}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {row.wilayah}
                              {row.phone ? ` · WA: ${row.phone}` : ''}
                              {` · Aktif: ${row.activeDaysCount} hari (${row.correctCount}/${row.attemptCount} benar)`}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Aktivitas terakhir: {row.lastDateKey} WIT
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                          <span className="px-3 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs font-bold font-mono-num text-[#C2410C] dark:text-[#E5A93C]">
                            {row.totalScore} Poin
                          </span>
                          <span className="px-3 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-bold font-mono-num text-emerald-700 dark:text-emerald-300">
                            Streak Maks: {row.bestStreak} Hari
                          </span>
                          <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-[#0B1120] text-[11px] font-semibold font-mono-num text-slate-600 dark:text-slate-300">
                            Aktif: {row.currentStreak}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* SUPERUSER ONLY: SYNC GOOGLE SHEETS & DRIVE */}
          {activeTab === 'sync' && isSuperUser && (
            <div className="space-y-6">
              <GoogleSheetsSyncPanel
                state={state}
                onUpdateState={onUpdateState}
                onNotify={notify}
              />

              <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
                  Opsi Lanjutan: Google Apps Script Web App & Folder Drive
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Setiap perubahan di Dashboard Admin otomatis tersimpan ke{' '}
                  <strong>LocalStorage</strong> perangkat (zero-latency). Anda juga dapat menautkan{' '}
                  <strong>Google Apps Script Web App</strong> (tab: Jadwal, Warta, Liturgi, Keuangan, Statistik, Galeri, Layanan, Kuis, Users) untuk sinkronisasi otomatis tanpa login Google.
                </p>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    URL Google Apps Script Web App (/exec)
                  </label>
                  <input
                    type="url"
                    value={gasUrlInput}
                    onChange={(e) => setGasUrlInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    URL Folder Aset Google Drive (Logo, PDF Warta, Galeri)
                  </label>
                  <input
                    type="url"
                    value={driveUrlInput}
                    onChange={(e) => setDriveUrlInput(e.target.value)}
                    placeholder="https://drive.google.com/drive/folders/..."
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateState(
                        (prev) => ({
                          ...prev,
                          syncConfig: {
                            ...prev.syncConfig,
                            gasWebAppUrl: gasUrlInput,
                            driveFolderUrl: driveUrlInput,
                          },
                        }),
                        'ALL'
                      );
                      notify('Konfigurasi sync disimpan dan dikirim ke Google Sheets.');
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-[#C2410C] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>Simpan & Push ke Sheets</span>
                  </button>

                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={handlePullSync}
                    className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${syncBusy ? 'animate-spin' : ''}`} />
                    <span>Tarik Data Terbaru (Pull)</span>
                  </button>
                </div>
              </div>

              <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-[#C2410C] dark:text-white">
                    Kode Google Apps Script (Code.gs)
                  </h3>
                  <button
                    type="button"
                    onClick={handleCopyGAS}
                    className="min-h-[36px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedScript ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedScript ? 'Disalin' : 'Salin Code.gs'}</span>
                  </button>
                </div>
                <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono-num overflow-x-auto leading-relaxed">
                  {GOOGLE_APPS_SCRIPT_TEMPLATE}
                </pre>
              </div>
            </div>
          )}

          {/* SUPERUSER ONLY: MANAJEMEN AKUN */}
          {activeTab === 'akun' && isSuperUser && (
            <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
              <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
                Manajemen Akun & Reset Kata Sandi Admin
              </h2>

              <div className="space-y-4">
                {[
                  {
                    username: 'admin1' as const,
                    label: 'admin1 (Sekretaris / Warta Jemaat)',
                    val: newPwdAdmin1,
                    setter: setNewPwdAdmin1,
                  },
                  {
                    username: 'admin2' as const,
                    label: 'admin2 (Urusan Ibadah & Liturgi)',
                    val: newPwdAdmin2,
                    setter: setNewPwdAdmin2,
                  },
                  {
                    username: 'multimedia' as const,
                    label: 'multimedia (Tim Multimedia — Khotbah & Renungan & Galeri)',
                    val: newPwdMultimedia,
                    setter: setNewPwdMultimedia,
                  },
                  {
                    username: 'superuser' as const,
                    label: 'superuser (Ketua Majelis / IT)',
                    val: newPwdSuper,
                    setter: setNewPwdSuper,
                  },
                ].map((acc) => (
                  <div
                    key={acc.username}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {acc.label}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Username: <span className="font-mono-num">{acc.username}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        value={acc.val}
                        onChange={(e) => acc.setter(e.target.value)}
                        placeholder="Kata sandi baru (min. 6)"
                        className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleResetPassword(acc.username, acc.val)}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#C2410C] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                      >
                        Atur Ulang
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="font-display text-base font-bold text-[#C2410C] dark:text-white">
                  Nomor WhatsApp Admin / Sekretariat Jemaat
                </h3>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="tel"
                    value={waSecretariatInput}
                    onChange={(e) => setWaSecretariatInput(e.target.value)}
                    placeholder="Contoh: +6282355337793"
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const normalized = normalizeWhatsappPhone(waSecretariatInput);
                      setWaSecretariatInput(normalized);
                      onUpdateState(
                        (prev) => ({
                          ...prev,
                          profile: { ...prev.profile, whatsappSecretariat: normalized },
                        }),
                        undefined
                      );
                      notify(`Nomor WhatsApp Sekretariat diperbarui ke +${normalized}.`);
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-[#C2410C] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>Simpan Nomor WA</span>
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* SUPERUSER ONLY: STRUKTUR MAJELIS & FOTO */}
          {activeTab === 'majelis' && isSuperUser && (
            <AdminMajelisPanel
              majelis={state.profile.majelis}
              onChangeMajelis={(nextMajelis) =>
                onUpdateState(
                  (prev) => ({
                    ...prev,
                    profile: { ...prev.profile, majelis: nextMajelis },
                  }),
                  undefined
                )
              }
              onNotify={notify}
            />
          )}
        </section>
      </div>
    </div>
  );
};
