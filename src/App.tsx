import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, Check, Download, Lock, Moon, Sun, X } from 'lucide-react';
import {
  AdminUser,
  GalleryItem,
  Hymn,
  PageId,
  PortalState,
  QuizAttemptRecord,
  QuizParticipantProfile,
  SermonAudioItem,
  ServiceRequestItem,
} from './types';
import { SERMONS_LIST } from './data/sermonsData';
import {
  fetchPublicServerGallery,
  fetchServerSermons,
  setMediaAdminToken,
} from './services/mediaApi';
import {
  fetchQuizAttemptsFromServer,
  loadFontScale,
  loadPortalState,
  loadThemePreference,
  pullStateFromGoogleSheets,
  pullStateFromPortalServer,
  saveFontScale,
  savePortalState,
  saveThemePreference,
  pushStateToGoogleSheets,
  submitQuizAttemptToServer,
  submitServiceRequestToSheets,
} from './services/storageSync';
import { getCachedAccessToken } from './services/googleAuth';
import {
  appendQuizAttemptToSpreadsheet,
  appendServiceRequestToSpreadsheet,
} from './services/googleSheetsApi';
import {
  buildQuizAttemptRecord,
  mergeQuizAttempts,
} from './services/quizLeaderboardHelpers';
import {
  BottomNavigation,
  FooterBar,
  OfflineIndicator,
  TopNavigation,
} from './components/Navigation';
import { ChurchEmblem } from './components/ChurchVisuals';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  downloadAndCacheFullHymns,
  loadCachedFullHymns,
  mergeHymns,
} from './services/hymnStorage';
import { HomePage } from './pages/HomePage';
import { LiturgiPage } from './pages/LiturgiPage';
import { JadwalPage } from './pages/JadwalPage';
import { WartaPage } from './pages/WartaPage';
import { KidungPage } from './pages/KidungPage';
import { AlkitabPage } from './pages/AlkitabPage';
import { LayananPage } from './pages/LayananPage';
import { KeuanganPage } from './pages/KeuanganPage';
import { StatistikPage } from './pages/StatistikPage';
import { ProfilPage } from './pages/ProfilPage';
import { GaleriPage } from './pages/GaleriPage';
import { KuisRenunganPage } from './pages/KuisRenunganPage';
import { SuaraViadolorosaPage } from './pages/SuaraViadolorosaPage';
import { AdminDashboard, AdminTab } from './pages/AdminDashboard';

const FONT_SCALES = [1, 1.15, 1.3, 1.5];

export default function App() {
  const [state, setState] = useState<PortalState>(() => loadPortalState());
  const [activePage, setActivePage] = useState<PageId>('beranda');
  const [darkMode, setDarkMode] = useState<boolean>(() => loadThemePreference() === 'dark');
  const [fontScale, setFontScale] = useState<number>(() => loadFontScale());
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null);
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab>('jadwal');

  const [showAboutModal, setShowAboutModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [isExited, setIsExited] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [logoInput, setLogoInput] = useState(() => loadPortalState().profile.logoDriveUrl);
  const [offlineHymns, setOfflineHymns] = useState<Hymn[]>([]);
  const [hymnsOfflineStatus, setHymnsOfflineStatus] = useState<
    'checking' | 'loading' | 'ready' | 'error'
  >('checking');
  const [hymnsCachedAt, setHymnsCachedAt] = useState<string | null>(null);
  const [serverSermons, setServerSermons] = useState<SermonAudioItem[]>([]);
  const [serverGallery, setServerGallery] = useState<GalleryItem[]>([]);

  const { isInstallable, isInstalled, install } = usePWAInstall();

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2800);
  }, []);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Sync reading font scale CSS variable on <html>
  useEffect(() => {
    document.documentElement.style.setProperty('--reading-scale', String(fontScale));
    saveFontScale(fontScale);
  }, [fontScale]);

  // Auto-pull latest data on startup: prefer CasaOS cached proxy (/api/portal-data),
  // falling back to direct gasWebAppUrl configured in admin settings.
  useEffect(() => {
    const gasUrl = state.syncConfig.gasWebAppUrl;
    let cancelled = false;

    const applySyncedData = (data: Partial<PortalState>, message: string) => {
      if (cancelled) return;
      setState((prev) => {
        const next: PortalState = {
          ...prev,
          ...data,
          quizAttempts: data.quizAttempts
            ? mergeQuizAttempts(prev.quizAttempts || [], data.quizAttempts)
            : prev.quizAttempts,
          syncConfig: {
            ...prev.syncConfig,
            lastSyncedAt: new Date().toLocaleString('id-ID'),
            lastSyncStatus: 'success',
            lastSyncMessage: message,
          },
        };
        savePortalState(next);
        return next;
      });
    };

    (async () => {
      const [serverQuizAttempts, remoteSermons, remoteGallery] = await Promise.all([
        fetchQuizAttemptsFromServer(),
        fetchServerSermons(),
        fetchPublicServerGallery(),
      ]);
      if (!cancelled && remoteSermons.length > 0) {
        setServerSermons(remoteSermons);
      }
      if (!cancelled && remoteGallery.length > 0) {
        setServerGallery(remoteGallery);
      }
      if (!cancelled && serverQuizAttempts.length > 0) {
        setState((prev) => {
          const next: PortalState = {
            ...prev,
            quizAttempts: mergeQuizAttempts(prev.quizAttempts || [], serverQuizAttempts),
          };
          savePortalState(next);
          return next;
        });
      }

      const serverRes = await pullStateFromPortalServer(false);
      if (cancelled) return;
      if (serverRes.ok && serverRes.data) {
        applySyncedData(serverRes.data, serverRes.message);
        return;
      }
      if (gasUrl) {
        const directRes = await pullStateFromGoogleSheets(gasUrl);
        if (!cancelled && directRes.ok && directRes.data) {
          applySyncedData(directRes.data, directRes.message);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Android hardware Back button / browser history integration
  useEffect(() => {
    const initialState = window.history.state as { page?: PageId } | null;
    if (!initialState?.page) {
      window.history.replaceState({ page: 'beranda', modal: null }, '');
    }

    const handlePopState = (event: PopStateEvent) => {
      const hist = event.state as { page?: PageId; modal?: 'about' | 'settings' | null } | null;
      setShowAboutModal(hist?.modal === 'about');
      setShowSettingsModal(hist?.modal === 'settings');
      setActivePage(hist?.page || 'beranda');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const syncOfflineHymns = useCallback(async (forceDownload = false) => {
    try {
      if (!forceDownload) {
        const cached = await loadCachedFullHymns();
        if (cached.hymns.length >= 1000) {
          setOfflineHymns(cached.hymns);
          setHymnsCachedAt(cached.cachedAt);
          setHymnsOfflineStatus('ready');
          return;
        }
      }
      setHymnsOfflineStatus('loading');
      const downloaded = await downloadAndCacheFullHymns();
      setOfflineHymns(downloaded.hymns);
      setHymnsCachedAt(downloaded.cachedAt);
      setHymnsOfflineStatus('ready');
    } catch {
      setHymnsOfflineStatus('error');
    }
  }, []);

  useEffect(() => {
    syncOfflineHymns(false);
  }, [syncOfflineHymns]);

  const mergedHymns = useMemo(
    () => mergeHymns(offlineHymns, state.hymns),
    [offlineHymns, state.hymns]
  );

  const mergedSermons = useMemo(() => {
    const serverIds = new Set(serverSermons.map((s) => s.id));
    const fallback = (state.sermons && state.sermons.length > 0 ? state.sermons : SERMONS_LIST).filter(
      (s) => !serverIds.has(s.id) && !s.audioUrl?.startsWith('/api/media/')
    );
    return [...serverSermons, ...fallback];
  }, [serverSermons, state.sermons]);

  const mergedGallery = useMemo(() => {
    const serverIds = new Set(serverGallery.map((g) => g.id));
    const legacy = state.gallery.filter(
      (g) => !serverIds.has(g.id) && !g.imageUrl?.startsWith('/api/media/')
    );
    return [...serverGallery, ...legacy];
  }, [serverGallery, state.gallery]);

  const handleNavigate = useCallback(
    (page: PageId) => {
      setShowAboutModal(false);
      setShowSettingsModal(false);
      if (page !== activePage) {
        if (page === 'beranda') {
          window.history.pushState({ page: 'beranda', modal: null }, '');
        } else {
          window.history.pushState({ page, modal: null }, '');
        }
      }
      setActivePage(page);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activePage]
  );

  const openModalWithHistory = useCallback(
    (modal: 'about' | 'settings') => {
      window.history.pushState({ page: activePage, modal }, '');
      if (modal === 'about') setShowAboutModal(true);
      else setShowSettingsModal(true);
    },
    [activePage]
  );

  const closeModalWithHistory = useCallback((modal: 'about' | 'settings') => {
    const currentHist = window.history.state as { modal?: string | null } | null;
    if (currentHist?.modal === modal) {
      window.history.back();
      return;
    }
    if (modal === 'about') setShowAboutModal(false);
    else setShowSettingsModal(false);
  }, []);

  const handleUpdateState = useCallback(
    (updater: (prev: PortalState) => PortalState, syncTab?: string) => {
      setState((prev) => {
        const next = updater(prev);
        savePortalState(next);

        if (syncTab) {
          pushStateToGoogleSheets(next, syncTab).then((syncRes) => {
            setState((latest) => {
              const withSync: PortalState = {
                ...latest,
                syncConfig: {
                  ...latest.syncConfig,
                  lastSyncedAt: syncRes.syncedAt,
                  lastSyncStatus: syncRes.ok ? 'success' : 'error',
                  lastSyncMessage: syncRes.message,
                },
              };
              savePortalState(withSync);
              return withSync;
            });
          });
        }

        return next;
      });
    },
    []
  );

  const handleSubmitServiceRequest = useCallback(
    async (item: ServiceRequestItem): Promise<{ synced: boolean; message: string }> => {
      setState((prev) => {
        const next: PortalState = {
          ...prev,
          serviceRequests: [item, ...(prev.serviceRequests || [])].slice(0, 200),
        };
        savePortalState(next);
        return next;
      });

      let result = await submitServiceRequestToSheets(item, state.syncConfig.gasWebAppUrl);

      if (!result.synced && state.syncConfig.spreadsheetId) {
        const token = getCachedAccessToken();
        if (token) {
          try {
            await appendServiceRequestToSpreadsheet(
              token,
              state.syncConfig.spreadsheetId,
              item
            );
            result = {
              synced: true,
              message: 'Permohonan tersimpan otomatis ke tab Layanan Google Sheet.',
            };
          } catch {
            // Keep prior fallback message
          }
        }
      }

      if (result.synced) {
        setState((prev) => {
          const next: PortalState = {
            ...prev,
            syncConfig: {
              ...prev.syncConfig,
              lastSyncedAt: new Date().toLocaleString('id-ID'),
              lastSyncStatus: 'success',
              lastSyncMessage: result.message,
            },
          };
          savePortalState(next);
          return next;
        });
      }

      showToast(result.message);
      return result;
    },
    [state.syncConfig.gasWebAppUrl, state.syncConfig.spreadsheetId, showToast]
  );

  const handleSubmitQuizAttempt = useCallback(
    async (input: {
      participant: QuizParticipantProfile;
      question: string;
      bibleReference: string;
      isCorrect: boolean;
    }): Promise<{ item: QuizAttemptRecord; synced: boolean; message: string }> => {
      const localAttempt = buildQuizAttemptRecord(input, state.quizAttempts || []);
      const result = await submitQuizAttemptToServer(
        input,
        localAttempt,
        state.syncConfig.gasWebAppUrl
      );

      let finalResult = result;
      if (!finalResult.synced && state.syncConfig.spreadsheetId) {
        const token = getCachedAccessToken();
        if (token) {
          try {
            await appendQuizAttemptToSpreadsheet(
              token,
              state.syncConfig.spreadsheetId,
              finalResult.item
            );
            finalResult = {
              ...finalResult,
              synced: true,
              message: 'Skor kuis tersimpan ke server & tab Kuis Google Sheet.',
            };
          } catch {
            // keep local/server record
          }
        }
      }

      setState((prev) => {
        const next: PortalState = {
          ...prev,
          quizAttempts: mergeQuizAttempts(prev.quizAttempts || [], [finalResult.item]),
        };
        savePortalState(next);
        return next;
      });

      return finalResult;
    },
    [state.quizAttempts, state.syncConfig.gasWebAppUrl, state.syncConfig.spreadsheetId]
  );

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    const [serverQuizAttempts, remoteSermons, remoteGallery] = await Promise.all([
      fetchQuizAttemptsFromServer(),
      fetchServerSermons(),
      fetchPublicServerGallery(),
    ]);
    setServerSermons(remoteSermons);
    setServerGallery(remoteGallery);
    if (serverQuizAttempts.length > 0) {
      setState((prev) => {
        const next: PortalState = {
          ...prev,
          quizAttempts: mergeQuizAttempts(prev.quizAttempts || [], serverQuizAttempts),
        };
        savePortalState(next);
        return next;
      });
    }
    const applySynced = (data: Partial<PortalState>, message: string) => {
      setState((prev) => {
        const next: PortalState = {
          ...prev,
          ...data,
          quizAttempts: data.quizAttempts
            ? mergeQuizAttempts(prev.quizAttempts || [], data.quizAttempts)
            : prev.quizAttempts,
          syncConfig: {
            ...prev.syncConfig,
            lastSyncedAt: new Date().toLocaleString('id-ID'),
            lastSyncStatus: 'success',
            lastSyncMessage: message,
          },
        };
        savePortalState(next);
        return next;
      });
    };

    const serverRes = await pullStateFromPortalServer(true);
    if (serverRes.ok && serverRes.data) {
      applySynced(serverRes.data, serverRes.message);
      showToast(
        serverRes.stale
          ? 'Data cache server dimuat (Google Sheets sedang sibuk).'
          : 'Data terbaru berhasil disinkronkan dari server.'
      );
    } else {
      const gasUrl = state.syncConfig.gasWebAppUrl;
      if (gasUrl) {
        const res = await pullStateFromGoogleSheets(gasUrl);
        if (res.ok && res.data) {
          applySynced(res.data, res.message);
          showToast('Data terbaru berhasil disinkronkan.');
        } else {
          setState(loadPortalState());
          showToast('Data lokal dimuat ulang.');
        }
      } else {
        setState(loadPortalState());
        showToast('Data portal berhasil diperbarui.');
      }
    }
    setTimeout(() => setIsRefreshing(false), 350);
  }, [state.syncConfig.gasWebAppUrl, showToast]);

  const handleExit = useCallback(() => {
    if (currentUser) {
      setMediaAdminToken('');
      setCurrentUser(null);
      setActivePage('beranda');
      showToast('Sesi Admin telah keluar.');
      return;
    }
    setIsExited(true);
  }, [currentUser, showToast]);

  const handleSaveLogoUrl = () => {
    handleUpdateState(
      (prev) => ({
        ...prev,
        profile: { ...prev.profile, logoDriveUrl: logoInput.trim() },
      }),
      undefined
    );
    showToast('Tautan Logo GKI diperbarui.');
  };

  if (isExited) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120] p-6">
        <div className="max-w-sm w-full rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-8 text-center space-y-5 shadow-sm">
          <div className="flex justify-center">
            <ChurchEmblem logoUrl={state.profile.logoDriveUrl} size="xl" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-xl font-bold text-[#C2410C] dark:text-white">
              GKI VIADOLOROSA MALATIULUS
            </h1>
            <p className="text-xs font-semibold tracking-widest text-[#B89225] dark:text-[#E5A93C]">
              KLASIS SORONG
            </p>
            <p className="text-sm text-slate-600 dark:text-slate-300 pt-2">
              Terima kasih telah menggunakan Portal Jemaat. Damai sejahtera Tuhan Yesus Kristus menyertai kita sekalian.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsExited(false);
              setActivePage('beranda');
            }}
            className="w-full min-h-[44px] rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Buka Kembali Portal
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-[#F1F5F9] transition-colors">
      <TopNavigation
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        fontScale={fontScale}
        onChangeFontScale={setFontScale}
      />

      <OfflineIndicator />

      {toastMsg && (
        <div className="fixed top-16 right-4 z-50 rounded-xl bg-[#C2410C] dark:bg-[#D4AF37] text-white dark:text-[#0B1120] px-4 py-2.5 text-xs font-semibold shadow-lg flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 lg:px-6 pt-5 pb-24 lg:py-7">
        {activePage !== 'beranda' && (
          <div className="mb-5">
            <button
              type="button"
              onClick={() => handleNavigate('beranda')}
              className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#C2410C] dark:hover:text-[#E5A93C] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Beranda</span>
            </button>
          </div>
        )}

        <AnimatePresence mode="wait">
          <motion.div
            key={activePage}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.22, ease: 'easeInOut' }}
          >
            {activePage === 'beranda' && (
              <HomePage state={state} onNavigate={handleNavigate} />
            )}

            {activePage === 'liturgi' && (
              <LiturgiPage
                liturgy={state.liturgy}
                hymns={mergedHymns}
                fontScale={fontScale}
                onChangeFontScale={setFontScale}
              />
            )}

            {activePage === 'jadwal' && <JadwalPage schedules={state.schedules} />}

            {activePage === 'warta' && (
              <WartaPage
                warta={state.warta}
                fontScale={fontScale}
                onChangeFontScale={setFontScale}
              />
            )}

            {activePage === 'kidung' && (
              <KidungPage
                hymns={mergedHymns}
                fontScale={fontScale}
                onChangeFontScale={setFontScale}
                offlineStatus={hymnsOfflineStatus}
                cachedAt={hymnsCachedAt}
                onSyncOffline={() => syncOfflineHymns(true)}
              />
            )}

            {activePage === 'alkitab' && (
              <AlkitabPage
                books={state.bibleBooks}
                fontScale={fontScale}
                onChangeFontScale={setFontScale}
              />
            )}

            {activePage === 'layanan' && (
              <LayananPage
                whatsappSecretariat={state.profile.whatsappSecretariat}
                profile={state.profile}
                onSubmitServiceRequest={handleSubmitServiceRequest}
              />
            )}

            {activePage === 'keuangan' && (
              <KeuanganPage
                finance={state.finance}
                bankAccounts={state.profile.bankAccounts}
                whatsappSecretariat={state.profile.whatsappSecretariat}
              />
            )}

            {activePage === 'statistik' && <StatistikPage statistics={state.statistics} />}

            {activePage === 'galeri' && (
              <GaleriPage
                gallery={mergedGallery}
                fontScale={fontScale}
                onChangeFontScale={setFontScale}
              />
            )}

            {activePage === 'kuis' && (
              <KuisRenunganPage
                fontScale={fontScale}
                onChangeFontScale={setFontScale}
                quizAttempts={state.quizAttempts || []}
                onSubmitQuizAttempt={handleSubmitQuizAttempt}
              />
            )}

            {activePage === 'suara' && (
              <SuaraViadolorosaPage
                sermons={mergedSermons}
                fontScale={fontScale}
                onChangeFontScale={setFontScale}
              />
            )}

            {activePage === 'profil' && (
              <ProfilPage
                profile={state.profile}
                gallery={mergedGallery}
                onNavigate={handleNavigate}
              />
            )}

            {activePage === 'admin' && (
              <AdminDashboard
                state={{ ...state, hymns: mergedHymns }}
                currentUser={currentUser}
                onLogin={(user) => setCurrentUser(user)}
                onLogout={() => {
                  setMediaAdminToken('');
                  setCurrentUser(null);
                }}
                onUpdateState={handleUpdateState}
                onBackToPublic={() => handleNavigate('beranda')}
                initialTab={adminInitialTab}
                sermons={mergedSermons}
                onServerSermonsChange={setServerSermons}
                onServerGalleryChange={setServerGallery}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <FooterBar
        onOpenAbout={() => openModalWithHistory('about')}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
        onOpenSettings={() => openModalWithHistory('settings')}
        onExit={handleExit}
        klasisName={state.profile.klasisName}
      />

      <BottomNavigation
        onOpenAbout={() => openModalWithHistory('about')}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
        onOpenSettings={() => openModalWithHistory('settings')}
        onExit={handleExit}
      />

      {/* Modal: Tentang Aplikasi */}
      {showAboutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <ChurchEmblem logoUrl={state.profile.logoDriveUrl} size="md" />
                <div>
                  <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
                    Tentang Aplikasi
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    GKI Viadolorosa Malatiulus · Klasis Sorong
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => closeModalWithHistory('about')}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              <p>
                Portal <strong>GKI Viadolorosa Malatiulus</strong> (Progressive Web App) dirancang untuk memudahkan warga jemaat dan majelis mengakses Tata Ibadah, Jadwal Pelayanan Rayon & KSP, Warta Jemaat, Kidung Pujian, Alkitab, Kop Surat & Kartu Anggota, serta sinkronisasi Google Sheets & Google Drive.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tema Pelayanan: “{state.profile.yearlyTheme}”
              </p>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-2">
              {!isInstalled && isInstallable && (
                <button
                  type="button"
                  onClick={install}
                  className="min-h-[42px] px-4 rounded-xl bg-[#C2410C] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Pasang PWA ke Layar Utama</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowAboutModal(false);
                  handleNavigate('admin');
                }}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#C2410C] dark:text-[#E5A93C] flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Login Majelis / Admin</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Pengaturan */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
                Pengaturan Portal
              </h2>
              <button
                type="button"
                onClick={() => closeModalWithHistory('settings')}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Dark Mode */}
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-sm font-semibold">Mode Tampilan</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {darkMode ? 'Mode Gelap aktif (ramah ruang ibadah)' : 'Mode Terang aktif'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#C2410C] dark:bg-[#D4AF37] text-white dark:text-[#0B1120] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{darkMode ? 'Terang' : 'Gelap'}</span>
              </button>
            </div>

            {/* Ukuran Teks */}
            <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800">
              <p className="text-sm font-semibold">Ukuran Teks Bacaan (Ramah Lansia)</p>
              <div className="grid grid-cols-4 gap-2">
                {FONT_SCALES.map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setFontScale(sc)}
                    className={`min-h-[40px] rounded-xl font-mono-num text-xs font-bold transition-colors cursor-pointer ${
                      fontScale === sc
                        ? 'bg-[#C2410C] text-white dark:bg-[#D4AF37] dark:text-[#0B1120]'
                        : 'bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {Math.round(sc * 100)}%
                  </button>
                ))}
              </div>
            </div>

            {/* Tautan Logo_GKI_Big.png Google Drive */}
            <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800">
              <label className="block text-xs font-semibold">
                Tautan Berbagi Google Drive untuk Logo_GKI_Big.png
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={logoInput}
                  onChange={(e) => setLogoInput(e.target.value)}
                  placeholder="https://drive.google.com/file/d/.../view"
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs"
                />
                <button
                  type="button"
                  onClick={handleSaveLogoUrl}
                  className="min-h-[40px] px-3 rounded-xl bg-[#C2410C] text-white text-xs font-semibold cursor-pointer"
                >
                  Simpan
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Pastikan izin file <code>Logo_GKI_Big.png</code> di Google Drive disetel ke “Siapa saja yang memiliki link”.
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowSettingsModal(false);
                  setAdminInitialTab('sync');
                  handleNavigate('admin');
                }}
                className="w-full min-h-[44px] rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Buat & Sinkronkan Sheets & Drive</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowSettingsModal(false);
                  setAdminInitialTab('jadwal');
                  handleNavigate('admin');
                }}
                className="w-full min-h-[44px] rounded-xl border border-[#C2410C]/30 dark:border-[#D4AF37]/40 text-[#C2410C] dark:text-[#E5A93C] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>Buka Dashboard Majelis / Admin</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
