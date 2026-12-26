import React, { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  LogOut,
  Music,
  Plus,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { PortalState } from '../types';
import { APP_IDENTITY, validateDriveFolderName } from '../services/churchIdentity';
import {
  clearCachedAccessToken,
  getCachedAccessToken,
  initGoogleAuth,
  signInWithGoogleWorkspace,
  signOutGoogle,
} from '../services/googleAuth';
import {
  DEFAULT_DRIVE_FOLDER_NAME,
  DriveFileSummary,
  deleteDriveFile,
  findOrCreateDriveFolder,
  listFilesInFolder,
  uploadJsonBackupToDrive,
} from '../services/googleDriveApi';
import {
  createNewChurchSpreadsheet,
  createNewHymnsSpreadsheet,
  pullDataFromSpreadsheet,
  pullHymnsFromSpreadsheet,
  syncAllDataToSpreadsheet,
  syncHymnsToSpreadsheet,
} from '../services/googleSheetsApi';

interface GoogleSheetsSyncPanelProps {
  state: PortalState;
  onUpdateState: (updater: (prev: PortalState) => PortalState, syncTab?: string) => void;
  onNotify: (message: string) => void;
}

type PendingAction =
  | { type: 'connect-all' }
  | { type: 'ensure-folder' }
  | { type: 'upload-backup' }
  | { type: 'delete-file'; file: DriveFileSummary }
  | { type: 'create-main' }
  | { type: 'push-main' }
  | { type: 'create-hymns' }
  | { type: 'push-hymns' }
  | null;

export const GoogleSheetsSyncPanel: React.FC<GoogleSheetsSyncPanelProps> = ({
  state,
  onUpdateState,
  onNotify,
}) => {
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() => getCachedAccessToken());
  const [authBusy, setAuthBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingAction>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const [folderNameInput, setFolderNameInput] = useState(
    state.syncConfig.driveFolderName || DEFAULT_DRIVE_FOLDER_NAME
  );
  const [manualSheetId, setManualSheetId] = useState(state.syncConfig.spreadsheetId || '');
  const [manualHymnsSheetId, setManualHymnsSheetId] = useState(
    state.syncConfig.hymnsSpreadsheetId || ''
  );

  useEffect(() => {
    const unsub = initGoogleAuth((user, token) => {
      setGoogleUser(user);
      setAccessToken(token);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    setManualSheetId(state.syncConfig.spreadsheetId || '');
  }, [state.syncConfig.spreadsheetId]);

  useEffect(() => {
    setManualHymnsSheetId(state.syncConfig.hymnsSpreadsheetId || '');
  }, [state.syncConfig.hymnsSpreadsheetId]);

  const handleApiError = useCallback((err: unknown, fallback: string) => {
    const status = (err as { status?: number })?.status;
    if (status === 401) {
      clearCachedAccessToken();
      setAccessToken(null);
      setDriveFiles([]);
      setErrorMsg('Sesi Google telah berakhir. Silakan masuk kembali dengan Google.');
      return;
    }
    setErrorMsg(err instanceof Error ? err.message : fallback);
  }, []);

  const refreshDriveFiles = useCallback(
    async (token: string, folderId: string) => {
      if (!token || !folderId) return;
      setLoadingFiles(true);
      try {
        const files = await listFilesInFolder(token, folderId);
        setDriveFiles(files);
      } catch (err) {
        handleApiError(err, 'Gagal memuat daftar file dari Google Drive.');
      } finally {
        setLoadingFiles(false);
      }
    },
    [handleApiError]
  );

  useEffect(() => {
    if (accessToken && state.syncConfig.driveFolderId) {
      refreshDriveFiles(accessToken, state.syncConfig.driveFolderId);
    }
  }, [accessToken, state.syncConfig.driveFolderId, refreshDriveFiles]);

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setAuthBusy(true);
    try {
      const res = await signInWithGoogleWorkspace();
      setGoogleUser(res.user);
      setAccessToken(res.accessToken);
      onNotify(
        `Terhubung ke Google Sheets & Google Drive sebagai ${res.user.email || res.user.displayName}.`
      );
    } catch (err) {
      handleApiError(err, 'Gagal masuk dengan Google. Pastikan pop-up diizinkan.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogle();
    setGoogleUser(null);
    setAccessToken(null);
    setDriveFiles([]);
    onNotify('Sesi Google Sheets & Google Drive telah keluar.');
  };

  const ensureDriveFolder = async (): Promise<string | null> => {
    if (!accessToken) {
      setErrorMsg('Silakan masuk dengan Google terlebih dahulu.');
      return null;
    }
    const cleanName = validateDriveFolderName(folderNameInput);
    const folder = await findOrCreateDriveFolder(accessToken, cleanName);
    const syncedAt = new Date().toLocaleString('id-ID');
    onUpdateState((prev) => ({
      ...prev,
      syncConfig: {
        ...prev.syncConfig,
        driveFolderId: folder.id,
        driveFolderName: folder.name,
        driveFolderUrl: folder.webViewLink,
        lastSyncedAt: syncedAt,
        lastSyncStatus: 'success',
        lastSyncMessage: folder.created
          ? `Folder Google Drive "${folder.name}" berhasil dibuat.`
          : `Folder Google Drive "${folder.name}" berhasil disambungkan ulang.`,
      },
    }));
    await refreshDriveFiles(accessToken, folder.id);
    return folder.id;
  };

  const executeConfirmedAction = async (action: NonNullable<PendingAction>) => {
    setPendingConfirm(null);
    if (!accessToken) {
      setErrorMsg('Silakan masuk dengan Google terlebih dahulu.');
      return;
    }
    setErrorMsg('');
    setSyncBusy(true);

    try {
      if (action.type === 'ensure-folder') {
        const folderId = await ensureDriveFolder();
        if (folderId) {
          onNotify(`Folder Google Drive "${validateDriveFolderName(folderNameInput)}" siap digunakan.`);
        }
      } else if (action.type === 'connect-all') {
        const folderId = await ensureDriveFolder();
        if (!folderId) return;
        const mainSheet = await createNewChurchSpreadsheet(accessToken, state, folderId);
        const hymnsSheet = await createNewHymnsSpreadsheet(accessToken, state.hymns, folderId);
        const syncedAt = new Date().toLocaleString('id-ID');
        onUpdateState((prev) => ({
          ...prev,
          syncConfig: {
            ...prev.syncConfig,
            driveFolderId: folderId,
            driveFolderName: validateDriveFolderName(folderNameInput),
            spreadsheetId: mainSheet.spreadsheetId,
            spreadsheetUrl: mainSheet.spreadsheetUrl,
            hymnsSpreadsheetId: hymnsSheet.spreadsheetId,
            hymnsSpreadsheetUrl: hymnsSheet.spreadsheetUrl,
            lastSyncedAt: syncedAt,
            lastSyncStatus: 'success',
            lastSyncMessage:
              'Folder Drive, Spreadsheet Utama, dan Spreadsheet Kidung Pujian berhasil disambungkan.',
          },
        }));
        setManualSheetId(mainSheet.spreadsheetId);
        setManualHymnsSheetId(hymnsSheet.spreadsheetId);
        await refreshDriveFiles(accessToken, folderId);
        onNotify(
          'Berhasil menyambungkan ulang Folder Google Drive, Database Utama, dan Kidung Pujian!'
        );
      } else if (action.type === 'upload-backup') {
        const folderId = state.syncConfig.driveFolderId || (await ensureDriveFolder());
        if (!folderId) return;
        const uploaded = await uploadJsonBackupToDrive(accessToken, folderId, state);
        await refreshDriveFiles(accessToken, folderId);
        onNotify(`Cadangan JSON "${uploaded.name}" tersimpan di Google Drive.`);
      } else if (action.type === 'delete-file') {
        await deleteDriveFile(accessToken, action.file.id);
        setDriveFiles((prev) => prev.filter((f) => f.id !== action.file.id));
        onNotify(`File "${action.file.name}" dihapus dari Google Drive.`);
      } else if (action.type === 'create-main') {
        const folderId = state.syncConfig.driveFolderId || undefined;
        const created = await createNewChurchSpreadsheet(accessToken, state, folderId);
        const syncedAt = new Date().toLocaleString('id-ID');
        onUpdateState((prev) => ({
          ...prev,
          syncConfig: {
            ...prev.syncConfig,
            spreadsheetId: created.spreadsheetId,
            spreadsheetUrl: created.spreadsheetUrl,
            lastSyncedAt: syncedAt,
            lastSyncStatus: 'success',
            lastSyncMessage: `Google Sheet "${created.title}" berhasil dibuat & disinkronkan.`,
          },
        }));
        setManualSheetId(created.spreadsheetId);
        if (folderId) await refreshDriveFiles(accessToken, folderId);
        onNotify('Google Sheet utama berhasil dibuat dan seluruh data database telah disinkronkan!');
      } else if (action.type === 'push-main') {
        const targetId = manualSheetId.trim() || state.syncConfig.spreadsheetId || '';
        if (!targetId) throw new Error('ID Google Sheet Utama belum diisi.');
        await syncAllDataToSpreadsheet(accessToken, targetId, state);
        const syncedAt = new Date().toLocaleString('id-ID');
        onUpdateState((prev) => ({
          ...prev,
          syncConfig: {
            ...prev.syncConfig,
            spreadsheetId: targetId,
            spreadsheetUrl:
              prev.syncConfig.spreadsheetUrl ||
              `https://docs.google.com/spreadsheets/d/${targetId}/edit`,
            lastSyncedAt: syncedAt,
            lastSyncStatus: 'success',
            lastSyncMessage: 'Seluruh data database berhasil dikirim (Push) ke Google Sheets.',
          },
        }));
        onNotify('Seluruh data aplikasi berhasil disinkronkan ke Google Sheets.');
      } else if (action.type === 'create-hymns') {
        const folderId = state.syncConfig.driveFolderId || undefined;
        const created = await createNewHymnsSpreadsheet(accessToken, state.hymns, folderId);
        const syncedAt = new Date().toLocaleString('id-ID');
        onUpdateState((prev) => ({
          ...prev,
          syncConfig: {
            ...prev.syncConfig,
            hymnsSpreadsheetId: created.spreadsheetId,
            hymnsSpreadsheetUrl: created.spreadsheetUrl,
            lastSyncedAt: syncedAt,
            lastSyncStatus: 'success',
            lastSyncMessage: `Google Sheet Kidung Pujian "${created.title}" berhasil dibuat.`,
          },
        }));
        setManualHymnsSheetId(created.spreadsheetId);
        if (folderId) await refreshDriveFiles(accessToken, folderId);
        onNotify('Google Sheet Kidung Pujian berhasil dibuat & disinkronkan!');
      } else if (action.type === 'push-hymns') {
        const targetId = manualHymnsSheetId.trim() || state.syncConfig.hymnsSpreadsheetId || '';
        if (!targetId) throw new Error('ID Google Sheet Kidung Pujian belum diisi.');
        await syncHymnsToSpreadsheet(accessToken, targetId, state.hymns);
        const syncedAt = new Date().toLocaleString('id-ID');
        onUpdateState((prev) => ({
          ...prev,
          syncConfig: {
            ...prev.syncConfig,
            hymnsSpreadsheetId: targetId,
            hymnsSpreadsheetUrl:
              prev.syncConfig.hymnsSpreadsheetUrl ||
              `https://docs.google.com/spreadsheets/d/${targetId}/edit`,
            lastSyncedAt: syncedAt,
            lastSyncStatus: 'success',
            lastSyncMessage: 'Seluruh Kidung Pujian (NR, KJ, PKJ, NKB, DSL) berhasil di-push ke Sheet.',
          },
        }));
        onNotify('Seluruh Kidung Pujian berhasil disinkronkan ke Google Sheet.');
      }
    } catch (err) {
      handleApiError(err, 'Gagal menjalankan sinkronisasi Google Sheets & Drive.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePullMainSheet = async () => {
    const targetId = manualSheetId.trim() || state.syncConfig.spreadsheetId || '';
    if (!accessToken || !targetId) {
      setErrorMsg('Silakan hubungkan akun Google dan masukkan ID Google Sheet.');
      return;
    }
    setErrorMsg('');
    setSyncBusy(true);
    try {
      const pulled = await pullDataFromSpreadsheet(accessToken, targetId);
      const syncedAt = new Date().toLocaleString('id-ID');
      onUpdateState((prev) => ({
        ...prev,
        ...pulled,
        syncConfig: {
          ...prev.syncConfig,
          spreadsheetId: targetId,
          lastSyncedAt: syncedAt,
          lastSyncStatus: 'success',
          lastSyncMessage: 'Data terbaru berhasil ditarik (Pull) dari Google Sheets.',
        },
      }));
      onNotify('Data database berhasil diperbarui dari Google Sheets.');
    } catch (err) {
      handleApiError(err, 'Gagal menarik data dari Google Sheets.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePullHymnsSheet = async () => {
    const targetId = manualHymnsSheetId.trim() || state.syncConfig.hymnsSpreadsheetId || '';
    if (!accessToken || !targetId) {
      setErrorMsg('Silakan hubungkan akun Google dan masukkan ID Google Sheet Kidung Pujian.');
      return;
    }
    setErrorMsg('');
    setSyncBusy(true);
    try {
      const pulledHymns = await pullHymnsFromSpreadsheet(accessToken, targetId);
      const syncedAt = new Date().toLocaleString('id-ID');
      onUpdateState((prev) => ({
        ...prev,
        hymns: pulledHymns,
        syncConfig: {
          ...prev.syncConfig,
          hymnsSpreadsheetId: targetId,
          lastSyncedAt: syncedAt,
          lastSyncStatus: 'success',
          lastSyncMessage: `${pulledHymns.length} Kidung Pujian berhasil ditarik dari Google Sheet.`,
        },
      }));
      onNotify(`${pulledHymns.length} Kidung Pujian berhasil disinkronkan dari Google Sheet.`);
    } catch (err) {
      handleApiError(err, 'Gagal menarik Kidung Pujian dari Sheet.');
    } finally {
      setSyncBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Auth */}
      <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
                Integrasi Google Sheets & Google Drive
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                {APP_IDENTITY.appTitle} — Kelola folder Google Drive, cadangan JSON, dan spreadsheet database secara terpusat.
              </p>
            </div>
          </div>

          {accessToken && googleUser && (
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                <span className="max-w-[160px] truncate">
                  {googleUser.email || googleUser.displayName}
                </span>
              </span>
              <button
                type="button"
                onClick={handleGoogleSignOut}
                className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            {!accessToken && (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="px-3 py-1.5 rounded-lg bg-rose-700 text-white font-semibold shrink-0 cursor-pointer"
              >
                Masuk Ulang
              </button>
            )}
          </div>
        )}

        {!accessToken ? (
          <div className="rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Sambungkan Akun Google ({APP_IDENTITY.churchDisplayName})
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Masuk dengan Google untuk membuat folder <strong>{APP_IDENTITY.driveFolderName}</strong>, spreadsheet database, dan cadangan di Google Drive dengan izin Anda.
              </p>
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={authBusy}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 shadow-xs text-sm font-medium inline-flex items-center justify-center gap-3 transition-colors shrink-0 cursor-pointer disabled:opacity-60"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>{authBusy ? 'Menghubungkan...' : 'Sign in with Google'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-6 pt-2">
            {/* One-click reconnect action */}
            <div className="p-4 rounded-xl bg-orange-50/70 dark:bg-orange-950/30 border border-[#C2410C]/30 dark:border-[#D4AF37]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-[#C2410C] dark:text-[#E5A93C]">
                  Sambungkan Ulang Paket Lengkap
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Membuat/menghubungkan folder Drive <strong>{folderNameInput}</strong> serta menempatkan Spreadsheet Database Utama & Kidung Pujian di dalamnya.
                </p>
              </div>
              <button
                type="button"
                disabled={syncBusy}
                onClick={() => setPendingConfirm({ type: 'connect-all' })}
                className="min-h-[42px] px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120] text-white text-xs font-semibold flex items-center gap-2 shrink-0 cursor-pointer disabled:opacity-50"
              >
                <HardDrive className="w-4 h-4" />
                <span>Sambungkan Ulang Semua</span>
              </button>
            </div>

            {/* Section 1: Folder Google Drive */}
            <div className="p-5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <FolderOpen className="w-5 h-5 text-[#C2410C] dark:text-[#E5A93C] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-display text-base font-bold text-[#C2410C] dark:text-white">
                      Folder Google Drive
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Menyimpan spreadsheet database dan cadangan JSON aplikasi di folder resmi gereja.
                    </p>
                  </div>
                </div>

                {state.syncConfig.driveFolderUrl && (
                  <a
                    href={state.syncConfig.driveFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka Folder</span>
                  </a>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={folderNameInput}
                  onChange={(e) => setFolderNameInput(e.target.value)}
                  aria-label="Nama Folder Google Drive"
                  placeholder={DEFAULT_DRIVE_FOLDER_NAME}
                  className="flex-1 min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs"
                />
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={() => setPendingConfirm({ type: 'ensure-folder' })}
                  className="min-h-[40px] px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat / Sambungkan Folder</span>
                </button>
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={() => setPendingConfirm({ type: 'upload-backup' })}
                  className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <FileJson className="w-4 h-4 text-[#C2410C] dark:text-[#E5A93C]" />
                  <span>Simpan Cadangan JSON</span>
                </button>
              </div>

              {/* Live Drive File List */}
              {state.syncConfig.driveFolderId && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Isi Folder ({driveFiles.length} file)
                    </p>
                    <button
                      type="button"
                      disabled={loadingFiles}
                      onClick={() =>
                        state.syncConfig.driveFolderId &&
                        refreshDriveFiles(accessToken, state.syncConfig.driveFolderId)
                      }
                      className="text-[11px] font-semibold text-[#C2410C] dark:text-[#E5A93C] flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingFiles ? 'animate-spin' : ''}`} />
                      <span>Muat ulang</span>
                    </button>
                  </div>

                  {loadingFiles ? (
                    <div className="space-y-2">
                      <div className="h-10 rounded-lg bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
                      <div className="h-10 rounded-lg bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
                    </div>
                  ) : driveFiles.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      Belum ada file di dalam folder Google Drive ini. Buat spreadsheet atau simpan cadangan JSON untuk mengisi folder.
                    </div>
                  ) : (
                    <div className="rounded-lg bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                      {driveFiles.map((file) => (
                        <div
                          key={file.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {file.name}
                            </p>
                            {file.modifiedTime && (
                              <p className="text-[11px] text-slate-400">
                                Diubah: {new Date(file.modifiedTime).toLocaleString('id-ID')}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[32px] px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1 hover:bg-slate-200"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Buka</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setPendingConfirm({ type: 'delete-file', file })}
                              aria-label={`Hapus ${file.name}`}
                              className="min-h-[32px] min-w-[32px] rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Section 2: Spreadsheet Utama */}
            <div className="p-5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 space-y-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#C2410C] dark:text-white">
                  Spreadsheet Database Utama (7 Tab Administrasi)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Jadwal, Warta, Liturgi, Keuangan, Statistik, Galeri, dan Users.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={() => setPendingConfirm({ type: 'create-main' })}
                  className="min-h-[42px] px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Spreadsheet Utama Baru</span>
                </button>

                {state.syncConfig.spreadsheetUrl && (
                  <a
                    href={state.syncConfig.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-2"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Buka Spreadsheet Utama</span>
                  </a>
                )}
              </div>

              <div className="space-y-2.5">
                <input
                  type="text"
                  value={manualSheetId}
                  onChange={(e) => setManualSheetId(e.target.value)}
                  placeholder="ID Google Sheet Utama (terisi otomatis setelah dibuat)"
                  className="w-full min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs font-mono-num"
                />
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={syncBusy || !manualSheetId.trim()}
                    onClick={() => setPendingConfirm({ type: 'push-main' })}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <UploadCloud className="w-4 h-4 text-[#C2410C] dark:text-[#E5A93C]" />
                    <span>Push Data Utama ke Sheet Ini</span>
                  </button>

                  <button
                    type="button"
                    disabled={syncBusy || !manualSheetId.trim()}
                    onClick={handlePullMainSheet}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-4 h-4 text-[#C2410C] dark:text-[#E5A93C] ${
                        syncBusy ? 'animate-spin' : ''
                      }`}
                    />
                    <span>Tarik Data Utama (Pull)</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Section 3: Spreadsheet Kidung Pujian */}
            <div className="p-5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-[#D4AF37]/40 space-y-4">
              <div className="flex items-start gap-3">
                <Music className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display text-base font-bold text-[#C2410C] dark:text-white">
                    Spreadsheet Kidung Pujian (5 Buku Nyanyian)
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    5 tab terstruktur: <strong>NR</strong>, <strong>KJ</strong>, <strong>PKJ</strong>, <strong>NKB</strong>, dan <strong>DSL</strong>.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={() => setPendingConfirm({ type: 'create-hymns' })}
                  className="min-h-[42px] px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:hover:bg-[#E5A93C] text-white dark:text-[#0B1120] text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Spreadsheet Kidung Pujian</span>
                </button>

                {state.syncConfig.hymnsSpreadsheetUrl && (
                  <a
                    href={state.syncConfig.hymnsSpreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-2"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Buka Sheet Kidung</span>
                  </a>
                )}
              </div>

              <div className="space-y-2.5">
                <input
                  type="text"
                  value={manualHymnsSheetId}
                  onChange={(e) => setManualHymnsSheetId(e.target.value)}
                  placeholder="ID Google Sheet Kidung Pujian (terisi otomatis setelah dibuat)"
                  className="w-full min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs font-mono-num"
                />
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={syncBusy || !manualHymnsSheetId.trim()}
                    onClick={() => setPendingConfirm({ type: 'push-hymns' })}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <UploadCloud className="w-4 h-4 text-[#C2410C] dark:text-[#E5A93C]" />
                    <span>Push Kidung ke Sheet Ini</span>
                  </button>

                  <button
                    type="button"
                    disabled={syncBusy || !manualHymnsSheetId.trim()}
                    onClick={handlePullHymnsSheet}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-4 h-4 text-[#C2410C] dark:text-[#E5A93C] ${
                        syncBusy ? 'animate-spin' : ''
                      }`}
                    />
                    <span>Tarik Kidung (Pull)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mandatory User Confirmation Dialog */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 p-6 shadow-xl space-y-4">
            <h3 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
              {pendingConfirm.type === 'connect-all' && 'Konfirmasi Sambungkan Ulang Semua'}
              {pendingConfirm.type === 'ensure-folder' && 'Konfirmasi Folder Google Drive'}
              {pendingConfirm.type === 'upload-backup' && 'Konfirmasi Simpan Cadangan JSON'}
              {pendingConfirm.type === 'delete-file' && 'Konfirmasi Hapus File Drive'}
              {pendingConfirm.type === 'create-hymns' && 'Konfirmasi Buat Sheet Kidung Pujian'}
              {pendingConfirm.type === 'push-hymns' && 'Konfirmasi Perbarui Sheet Kidung Pujian'}
              {pendingConfirm.type === 'create-main' && 'Konfirmasi Buat Sheet Utama Database'}
              {pendingConfirm.type === 'push-main' && 'Konfirmasi Perbarui Sheet Utama Database'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {pendingConfirm.type === 'connect-all' &&
                `Aplikasi akan membuat/menyambungkan folder Google Drive "${validateDriveFolderName(folderNameInput)}", lalu membuat 2 Google Sheet baru ("${APP_IDENTITY.mainSpreadsheetPrefix}" dan "${APP_IDENTITY.hymnsSpreadsheetPrefix}") di dalam folder tersebut.`}
              {pendingConfirm.type === 'ensure-folder' &&
                `Aplikasi akan mencari atau membuat folder Google Drive bernama "${validateDriveFolderName(folderNameInput)}".`}
              {pendingConfirm.type === 'upload-backup' &&
                `Aplikasi akan mengunggah salinan cadangan JSON seluruh data ${APP_IDENTITY.appTitle} ke folder Google Drive "${validateDriveFolderName(folderNameInput)}".`}
              {pendingConfirm.type === 'delete-file' &&
                `Apakah Anda yakin ingin menghapus permanen file "${pendingConfirm.file.name}" dari Google Drive? Tindakan ini tidak dapat dibatalkan.`}
              {pendingConfirm.type === 'create-hymns' &&
                `Aplikasi akan membuat Google Sheet baru bernama "${APP_IDENTITY.hymnsSpreadsheetPrefix}" dengan 5 tab (NR, KJ, PKJ, NKB, DSL) serta mengisi ${state.hymns.length} lagu.`}
              {pendingConfirm.type === 'push-hymns' &&
                `Aplikasi akan menulis ulang seluruh ${state.hymns.length} lagu ke 5 tab Kidung Pujian pada Google Sheet ID "${manualHymnsSheetId.trim()}".`}
              {pendingConfirm.type === 'create-main' &&
                `Aplikasi akan membuat Google Sheet baru bernama "${APP_IDENTITY.mainSpreadsheetPrefix}" dengan 7 tab: Jadwal, Warta, Liturgi, Keuangan, Statistik, Galeri, dan Users.`}
              {pendingConfirm.type === 'push-main' &&
                `Aplikasi akan memperbarui dan menimpa isi seluruh 7 tab pada Google Sheet ID "${manualSheetId.trim()}".`}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => executeConfirmedAction(pendingConfirm)}
                className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold cursor-pointer ${
                  pendingConfirm.type === 'delete-file'
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-[#C2410C] dark:bg-[#D4AF37] text-white dark:text-[#0B1120]'
                }`}
              >
                {pendingConfirm.type === 'delete-file' ? 'Hapus Permanen' : 'Konfirmasi & Lanjutkan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
