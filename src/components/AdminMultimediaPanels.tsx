import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckSquare,
  Film,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  Radio,
  RefreshCw,
  Square,
  Trash2,
  Upload,
  Youtube,
  AlertTriangle,
} from 'lucide-react';
import {
  CasaosStorageSummary,
  GalleryItem,
  MediaFolderSummary,
  SermonAudioItem,
} from '../types';
import { formatBytes } from '../services/mediaStorageHelpers';
import {
  addYoutubeVideoToFolder,
  createGalleryFolder,
  deletePublishedItemOnServer,
  deleteServerSermon,
  deleteStagingFileOnServer,
  emptyStagingFolderOnServer,
  fetchGalleryFoldersAdmin,
  fetchServerSermons,
  getMediaAdminToken,
  publishStagingFilesToGallery,
  triggerManualStagingCleanup,
  uploadFilesToStagingFolder,
  uploadSermonAudio,
} from '../services/mediaApi';

interface AdminWartaSuaraPanelProps {
  sermons: SermonAudioItem[];
  onSermonsUpdated: (nextSermons: SermonAudioItem[]) => void;
  onNotify: (msg: string) => void;
  onSessionExpired?: () => void;
}

export const AdminWartaSuaraPanel: React.FC<AdminWartaSuaraPanelProps> = ({
  sermons,
  onSermonsUpdated,
  onNotify,
  onSessionExpired,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<SermonAudioItem['category']>('Khotbah Minggu');
  const [preacher, setPreacher] = useState('');
  const [dateLabel, setDateLabel] = useState(
    new Date().toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
  );
  const [scripture, setScripture] = useState('');
  const [description, setDescription] = useState('');
  const [keyPointsText, setKeyPointsText] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [detectedDuration, setDetectedDuration] = useState<number>(1200);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const audioInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleSelectAudio = (file: File | null) => {
    setAudioFile(file);
    setErrorMsg('');
    if (!file) return;
    try {
      const objUrl = URL.createObjectURL(file);
      const audioEl = new Audio(objUrl);
      audioEl.addEventListener('loadedmetadata', () => {
        if (Number.isFinite(audioEl.duration) && audioEl.duration > 5) {
          setDetectedDuration(Math.round(audioEl.duration));
        }
        URL.revokeObjectURL(objUrl);
      });
    } catch {
      // ignore duration detection errors
    }
  };

  const handleUploadSermon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!audioFile) {
      setErrorMsg('Pilih file rekaman khotbah (.mp3 / .m4a / .ogg / .wav) terlebih dahulu.');
      return;
    }
    setUploading(true);
    setErrorMsg('');
    try {
      const fd = new FormData();
      fd.append('audio', audioFile);
      fd.append('title', title.trim());
      fd.append('category', category);
      fd.append('preacher', preacher.trim());
      fd.append('dateLabel', dateLabel.trim());
      fd.append('scripture', scripture.trim() || '-');
      fd.append('durationSeconds', String(detectedDuration));
      fd.append('description', description.trim());
      fd.append('keyPoints', keyPointsText);

      const res = await uploadSermonAudio(fd);
      if (!res.ok || !res.sermon) {
        const msg = res.error || 'Gagal mengunggah rekaman ke server CasaOS.';
        setErrorMsg(msg);
        if (res.status === 401) {
          onSessionExpired?.();
        }
        return;
      }

      const fresh = await fetchServerSermons();
      onSermonsUpdated(fresh.length > 0 ? fresh : [res.sermon, ...sermons]);
      setTitle('');
      setPreacher('');
      setScripture('');
      setDescription('');
      setKeyPointsText('');
      setAudioFile(null);
      if (audioInputRef.current) {
        audioInputRef.current.value = '';
      }
      onNotify(res.message || 'Rekaman khotbah berhasil disimpan ke CasaOS.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteSermon = async (id: string) => {
    const res = await deleteServerSermon(id);
    if (!res.ok) {
      const msg = res.error || 'Gagal menghapus rekaman khotbah.';
      setErrorMsg(msg);
      onNotify(msg);
      if (res.status === 401) {
        onSessionExpired?.();
      }
      return;
    }
    const fresh = await fetchServerSermons();
    onSermonsUpdated(fresh);
    onNotify('Rekaman khotbah dihapus dari server CasaOS.');
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleUploadSermon}
        className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white flex items-center gap-2">
            <Radio className="w-5 h-5" />
            <span>Unggah Rekaman Khotbah Mingguan (Khotbah & Renungan CasaOS)</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            File audio langsung tersimpan di folder permanen server CasaOS (<code className="font-mono-num">/data/audio/</code>). Disarankan format <strong>.mp3</strong> (64–96 kbps) agar ringan & cepat diputar jemaat.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="sermon-title" className="block text-xs font-semibold mb-1">
              Judul Khotbah / Renungan *
            </label>
            <input
              id="sermon-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Menjadi Garam dan Terang Dunia"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div>
            <label htmlFor="sermon-category" className="block text-xs font-semibold mb-1">
              Kategori
            </label>
            <select
              id="sermon-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as SermonAudioItem['category'])}
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
            >
              <option value="Khotbah Minggu">Khotbah Minggu</option>
              <option value="Khotbah Unsur">Khotbah Unsur</option>
              <option value="Renungan Suara">Renungan Suara</option>
            </select>
          </div>
          <div>
            <label htmlFor="sermon-preacher" className="block text-xs font-semibold mb-1">
              Pelayan Firman / Pengkhotbah *
            </label>
            <input
              id="sermon-preacher"
              type="text"
              required
              value={preacher}
              onChange={(e) => setPreacher(e.target.value)}
              placeholder="Contoh: Pdt. Y. Rumere, S.Th"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div>
            <label htmlFor="sermon-scripture" className="block text-xs font-semibold mb-1">
              Nats Pembacaan Alkitab
            </label>
            <input
              id="sermon-scripture"
              type="text"
              value={scripture}
              onChange={(e) => setScripture(e.target.value)}
              placeholder="Contoh: Matius 5:13–16"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div>
            <label htmlFor="sermon-date" className="block text-xs font-semibold mb-1">
              Tanggal Ibadah
            </label>
            <input
              id="sermon-date"
              type="text"
              value={dateLabel}
              onChange={(e) => setDateLabel(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div>
            <label htmlFor="sermon-audio-file" className="block text-xs font-semibold mb-1">
              File Rekaman Audio (.mp3 / .m4a / .ogg, maks 120 MB) *
            </label>
            <input
              ref={audioInputRef}
              id="sermon-audio-file"
              type="file"
              accept="audio/*,.mp3,.m4a,.aac,.ogg,.wav"
              onChange={(e) => handleSelectAudio(e.target.files?.[0] || null)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="sermon-desc" className="block text-xs font-semibold mb-1">
              Ringkasan Singkat Khotbah
            </label>
            <textarea
              id="sermon-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ringkasan pesan firman Tuhan minggu ini..."
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
            />
          </div>
          <div>
            <label htmlFor="sermon-points" className="block text-xs font-semibold mb-1">
              Pokok-Pokok Khotbah (1 baris per poin)
            </label>
            <textarea
              id="sermon-points"
              rows={2}
              value={keyPointsText}
              onChange={(e) => setKeyPointsText(e.target.value)}
              placeholder={"Poin 1...\nPoin 2..."}
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
            />
          </div>
        </div>

        {audioFile && (
          <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
            File dipilih: {audioFile.name} ({formatBytes(audioFile.size)} · perkiraan durasi{' '}
            {Math.max(1, Math.round(detectedDuration / 60))} menit)
          </p>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">{errorMsg}</p>
            {onSessionExpired && errorMsg.toLowerCase().includes('sesi') && (
              <button
                type="button"
                onClick={onSessionExpired}
                className="min-h-[32px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Login Ulang
              </button>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={uploading}
          className="min-h-[42px] px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <Upload className="w-4 h-4" />
          <span>{uploading ? 'Mengunggah ke CasaOS...' : 'Unggah & Terbitkan ke Khotbah & Renungan'}</span>
        </button>
      </form>

      <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        <div className="p-4 flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Daftar Rekaman Khotbah di Server ({sermons.filter((s) => Boolean(s.audioUrl)).length} audio aktif)
          </h3>
        </div>
        {sermons.filter((s) => Boolean(s.audioUrl)).length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada file rekaman audio asli yang diunggah ke server CasaOS.
          </div>
        ) : (
          sermons
            .filter((s) => Boolean(s.audioUrl))
            .map((s) => (
              <div key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {s.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {s.preacher} · {s.scripture} · {s.dateLabel} · {s.durationLabel}
                    {s.fileSizeBytes ? ` (${formatBytes(s.fileSizeBytes)})` : ''}
                  </p>
                  {s.audioUrl && (
                    <audio controls preload="none" src={s.audioUrl} className="h-8 mt-1.5 max-w-sm w-full" />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteSermon(s.id)}
                  className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 self-end sm:self-center cursor-pointer"
                  aria-label={`Hapus khotbah ${s.title}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
        )}
      </div>
    </div>
  );
};

interface AdminGalleryFoldersPanelProps {
  onPublicGallerySynced: (items: GalleryItem[]) => void;
  onNotify: (msg: string) => void;
  onSessionExpired?: () => void;
}

export const AdminGalleryFoldersPanel: React.FC<AdminGalleryFoldersPanelProps> = ({
  onPublicGallerySynced,
  onNotify,
  onSessionExpired,
}) => {
  const [folders, setFolders] = useState<MediaFolderSummary[]>([]);
  const [storage, setStorage] = useState<CasaosStorageSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeFolderName, setActiveFolderName] = useState<string>('');
  const [sessionError, setSessionError] = useState('');

  // Create Folder Form
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderCategory, setNewFolderCategory] = useState('Hari Raya Gerejawi');
  const [newFolderDate, setNewFolderDate] = useState(
    new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  );

  // Selected files for curation
  const [selectedStaging, setSelectedStaging] = useState<string[]>([]);
  const [publishCaption, setPublishCaption] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [youtubeTitle, setYoutubeTitle] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const token = getMediaAdminToken();

  const refreshFolders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchGalleryFoldersAdmin();
      if (res.ok) {
        setSessionError('');
        setFolders(res.folders);
        setStorage(res.storage);
        if (!activeFolderName && res.folders.length > 0) {
          setActiveFolderName(res.folders[0].folderName);
        }
      } else if (res.status === 401) {
        setSessionError(
          res.error || 'Sesi admin berakhir atau tidak memiliki izin. Silakan login ulang di Dashboard.'
        );
      } else if (res.error) {
        setSessionError(res.error);
      }
    } finally {
      setLoading(false);
    }
  }, [activeFolderName]);

  useEffect(() => {
    refreshFolders();
  }, [refreshFolders]);

  const activeFolder = folders.find((f) => f.folderName === activeFolderName) || null;

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setBusyAction(true);
    try {
      const res = await createGalleryFolder({
        folderName: newFolderName.trim(),
        category: newFolderCategory.trim(),
        dateLabel: newFolderDate.trim(),
      });
      if (!res.ok) {
        const msg = res.error || 'Gagal membuat folder kegiatan.';
        if (res.status === 401) setSessionError(msg);
        onNotify(msg);
        return;
      }
      setSessionError('');
      if (res.folders) setFolders(res.folders);
      if (res.storage) setStorage(res.storage);
      const createdName =
        res.folders?.find((f) =>
          f.folderName.toLowerCase().includes(newFolderName.trim().toLowerCase().slice(0, 12))
        )?.folderName ||
        res.folders?.[0]?.folderName ||
        '';
      if (createdName) setActiveFolderName(createdName);
      setNewFolderName('');
      setSelectedStaging([]);
      onNotify(res.message || 'Folder kegiatan berhasil dibuat.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleUploadStagingFiles = async (files: FileList | null) => {
    if (!activeFolder || !files || files.length === 0) return;
    setBusyAction(true);
    try {
      const res = await uploadFilesToStagingFolder(activeFolder.folderName, Array.from(files));
      if (!res.ok) {
        const msg = res.error || 'Gagal mengunggah file.';
        if (res.status === 401) setSessionError(msg);
        onNotify(msg);
        return;
      }
      setSessionError('');
      if (res.folders) setFolders(res.folders);
      if (res.storage) setStorage(res.storage);
      onNotify(res.message || 'File tersimpan ke folder semua foto.');
    } finally {
      setBusyAction(false);
    }
  };

  const toggleSelectStaging = (fname: string) => {
    setSelectedStaging((prev) =>
      prev.includes(fname) ? prev.filter((x) => x !== fname) : [...prev, fname]
    );
  };

  const handlePublishSelected = async () => {
    if (!activeFolder || selectedStaging.length === 0) return;
    setBusyAction(true);
    try {
      const res = await publishStagingFilesToGallery(activeFolder.folderName, {
        filenames: selectedStaging,
        title: activeFolder.title,
        caption: publishCaption.trim() || undefined,
        category: activeFolder.category,
        dateLabel: activeFolder.dateLabel,
      });
      if (!res.ok) {
        const msg = res.error || 'Gagal menayangkan file ke Galeri.';
        if (res.status === 401) setSessionError(msg);
        onNotify(msg);
        return;
      }
      setSessionError('');
      if (res.folders) setFolders(res.folders);
      if (res.storage) setStorage(res.storage);
      if (res.items) onPublicGallerySynced(res.items);
      setSelectedStaging([]);
      setPublishCaption('');
      onNotify(res.message || 'File terpilih dipindahkan ke folder upload & tayang di Galeri.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddYoutube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFolder || !youtubeUrl.trim()) return;
    setBusyAction(true);
    try {
      const res = await addYoutubeVideoToFolder(activeFolder.folderName, {
        youtubeUrl: youtubeUrl.trim(),
        title: youtubeTitle.trim() || activeFolder.title,
        category: activeFolder.category,
        dateLabel: activeFolder.dateLabel,
      });
      if (!res.ok) {
        const msg = res.error || 'Gagal menambahkan tautan YouTube.';
        if (res.status === 401) setSessionError(msg);
        onNotify(msg);
        return;
      }
      setSessionError('');
      if (res.folders) setFolders(res.folders);
      if (res.storage) setStorage(res.storage);
      if (res.items) onPublicGallerySynced(res.items);
      setYoutubeUrl('');
      setYoutubeTitle('');
      onNotify(res.message || 'Video YouTube ditambahkan ke Galeri.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleEmptyStaging = async () => {
    if (!activeFolder) return;
    setBusyAction(true);
    try {
      const res = await emptyStagingFolderOnServer(activeFolder.folderName);
      if (!res.ok) {
        const msg = res.error || 'Gagal mengosongkan folder semua foto.';
        if (res.status === 401) setSessionError(msg);
        onNotify(msg);
        return;
      }
      setSessionError('');
      if (res.folders) setFolders(res.folders);
      if (res.storage) setStorage(res.storage);
      setSelectedStaging([]);
      onNotify(res.message || 'Folder semua foto dibersihkan.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRunCleanup = async () => {
    setBusyAction(true);
    try {
      const res = await triggerManualStagingCleanup();
      if (!res.ok) {
        const msg = res.error || 'Gagal menjalankan pembersihan 6 bulan.';
        if (res.status === 401) setSessionError(msg);
        onNotify(msg);
        return;
      }
      setSessionError('');
      if (res.folders) setFolders(res.folders);
      if (res.storage) setStorage(res.storage);
      onNotify(res.message || 'Pemeriksaan 6 bulan selesai.');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-6">
      {sessionError && (
        <div className="rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-rose-800 dark:text-rose-200">
                Sesi Server Media Tidak Aktif
              </p>
              <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">{sessionError}</p>
            </div>
          </div>
          {onSessionExpired && (
            <button
              type="button"
              onClick={onSessionExpired}
              className="min-h-[38px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              Login Ulang
            </button>
          )}
        </div>
      )}

      {/* CasaOS Storage Monitor */}
      {storage && (
        <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#C2410C] dark:text-white flex items-center gap-2">
                <HardDrive className="w-4 h-4" />
                <span>Penyimpanan Server CasaOS (Khotbah & Renungan & Galeri)</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Folder <code className="font-mono-num">semua foto</code> otomatis terhapus permanen setelah <strong>6 bulan (180 hari)</strong>, sedangkan folder <code className="font-mono-num">upload</code> & <code className="font-mono-num">audio</code> tersimpan permanen.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={refreshFolders}
                disabled={loading}
                className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Muat Ulang</span>
              </button>
              <button
                type="button"
                onClick={handleRunCleanup}
                disabled={busyAction}
                className="min-h-[36px] px-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer"
              >
                Cek Pembersihan 6 Bulan
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">Disk CasaOS Tersedia</p>
              <p className="text-sm font-bold font-mono-num text-slate-900 dark:text-white mt-0.5">
                {storage.freeDiskBytes !== null ? formatBytes(storage.freeDiskBytes) : 'Aktif'}
              </p>
              {storage.totalDiskBytes !== null && storage.usedDiskBytes !== null && (
                <p className="text-[11px] text-slate-400">
                  Terpakai {formatBytes(storage.usedDiskBytes)} / {formatBytes(storage.totalDiskBytes)}
                </p>
              )}
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">Audio Khotbah & Renungan</p>
              <p className="text-sm font-bold font-mono-num text-slate-900 dark:text-white mt-0.5">
                {formatBytes(storage.audioBytes)}
              </p>
              <p className="text-[11px] text-slate-400">{storage.audioCount} rekaman permanen</p>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800">
              <p className="text-emerald-700 dark:text-emerald-300">Galeri (Folder upload)</p>
              <p className="text-sm font-bold font-mono-num text-emerald-900 dark:text-white mt-0.5">
                {formatBytes(storage.galeriUploadBytes)}
              </p>
              <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
                {storage.galeriUploadCount} item tayang permanen
              </p>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800">
              <p className="text-amber-800 dark:text-amber-300">Arsip (semua foto)</p>
              <p className="text-sm font-bold font-mono-num text-amber-900 dark:text-white mt-0.5">
                {formatBytes(storage.galeriStagingBytes)}
              </p>
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                {storage.galeriStagingCount} file · {storage.expiringSoonFilesCount} segera kedaluwarsa
              </p>
            </div>
          </div>

          {storage.recentCleanups.length > 0 && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
              Riwayat pembersihan terakhir ({new Date(storage.recentCleanups[0].runAt).toLocaleDateString('id-ID')}):{' '}
              <strong>{storage.recentCleanups[0].deletedFiles} file</strong> ({formatBytes(storage.recentCleanups[0].freedBytes)}) dibebaskan.
            </div>
          )}
        </div>
      )}

      {/* Create New Activity Folder */}
      <form
        onSubmit={handleCreateFolder}
        className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white flex items-center gap-2">
            <FolderPlus className="w-5 h-5" />
            <span>Buat Folder Kegiatan Baru (Tim Multimedia)</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Di dalam folder kegiatan akan otomatis dibuat 2 sub-folder: <strong>semua foto</strong> (tersimpan 6 bulan) dan <strong>upload</strong> (permanen tampil di Galeri Jemaat).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Contoh: Natal Jemaat GKI Viadolorosa 28-12-2026"
            className="sm:col-span-2 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
          />
          <input
            type="text"
            value={newFolderCategory}
            onChange={(e) => setNewFolderCategory(e.target.value)}
            placeholder="Kategori (cth: Hari Raya Gerejawi)"
            className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
          />
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <input
            type="text"
            value={newFolderDate}
            onChange={(e) => setNewFolderDate(e.target.value)}
            placeholder="Tanggal tampilan (cth: 28 Desember 2026)"
            className="sm:w-64 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
          />
          <button
            type="submit"
            disabled={busyAction}
            className="min-h-[42px] px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Buat Folder Kegiatan</span>
          </button>
        </div>
      </form>

      {/* Folder List & Curation Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Sidebar of folders */}
        <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 px-2 py-1">
            Folder Kegiatan ({folders.length})
          </p>
          {folders.length === 0 ? (
            <p className="text-xs text-slate-500 p-3">
              Belum ada folder kegiatan. Buat folder pertama di atas.
            </p>
          ) : (
            folders.map((f) => {
              const selected = f.folderName === activeFolderName;
              return (
                <button
                  key={f.folderName}
                  type="button"
                  onClick={() => {
                    setActiveFolderName(f.folderName);
                    setSelectedStaging([]);
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                    selected
                      ? 'bg-orange-50/70 dark:bg-orange-950/30 border-[#C2410C] dark:border-[#D4AF37]'
                      : 'bg-slate-50/70 dark:bg-[#0B1120] border-slate-200 dark:border-slate-800 hover:border-slate-300'
                  }`}
                >
                  <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2">
                    {f.folderName}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{f.stagingCount} semua foto</span>
                    <span>·</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      {f.uploadCount} upload
                    </span>
                  </div>
                  {f.stagingDaysLeft !== null && f.stagingCount > 0 && (
                    <p
                      className={`text-[10px] font-semibold flex items-center gap-1 ${
                        f.stagingWarning ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {f.stagingWarning && <AlertTriangle className="w-3 h-3" />}
                      <span>Sisa waktu semua foto: {f.stagingDaysLeft} hari</span>
                    </p>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Workspace inside active folder */}
        <div className="lg:col-span-8 space-y-5">
          {!activeFolder ? (
            <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
              Pilih folder kegiatan di sebelah kiri untuk mengunggah foto/video atau memilih konten ke Galeri.
            </div>
          ) : (
            <>
              {/* Subfolder: semua foto */}
              <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      1. Sub-Folder: <span className="text-amber-700 dark:text-amber-300">{activeFolder.folderName} / semua foto</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Unggah banyak foto sekaligus atau cuplikan video pendek (.mp4 maks 100 MB). File tidak terpakai terhapus permanen setelah 6 bulan.
                    </p>
                  </div>
                  <label className="min-h-[38px] px-3.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{busyAction ? 'Mengunggah...' : 'Pilih Banyak Foto / Video'}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,video/mp4,video/quicktime,video/webm"
                      disabled={busyAction}
                      onChange={(e) => {
                        handleUploadStagingFiles(e.target.files);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>

                {activeFolder.stagingFiles.length === 0 ? (
                  <div className="p-6 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                    Folder <strong>semua foto</strong> masih kosong. Klik tombol di atas untuk mengunggah hasil liputan kegiatan.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedStaging.length === activeFolder.stagingFiles.length) {
                              setSelectedStaging([]);
                            } else {
                              setSelectedStaging(activeFolder.stagingFiles.map((f) => f.filename));
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          {selectedStaging.length === activeFolder.stagingFiles.length
                            ? 'Batal Pilih Semua'
                            : `Pilih Semua (${activeFolder.stagingFiles.length})`}
                        </button>
                        <button
                          type="button"
                          onClick={handleEmptyStaging}
                          disabled={busyAction}
                          className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold cursor-pointer"
                        >
                          Kosongkan Sisa semua foto
                        </button>
                      </div>
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Dipilih: {selectedStaging.length} file
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {activeFolder.stagingFiles.map((sf) => {
                        const checked = selectedStaging.includes(sf.filename);
                        const previewSrc = token
                          ? `${sf.previewUrl}?token=${encodeURIComponent(token)}`
                          : sf.previewUrl;
                        return (
                          <div
                            key={sf.filename}
                            onClick={() => toggleSelectStaging(sf.filename)}
                            className={`rounded-xl border overflow-hidden cursor-pointer transition-all ${
                              checked
                                ? 'border-[#C2410C] ring-2 ring-[#C2410C]/30 dark:border-[#D4AF37]'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <div className="aspect-square bg-slate-900 relative flex items-center justify-center overflow-hidden">
                              {sf.mediaType === 'video' ? (
                                <Film className="w-8 h-8 text-amber-300" />
                              ) : (
                                <img
                                  src={previewSrc}
                                  alt={sf.filename}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                />
                              )}
                              <div className="absolute top-1.5 left-1.5 bg-black/60 text-white rounded-md p-0.5">
                                {checked ? (
                                  <CheckSquare className="w-4 h-4 text-amber-300" />
                                ) : (
                                  <Square className="w-4 h-4" />
                                )}
                              </div>
                              <button
                                type="button"
                                aria-label={`Hapus ${sf.filename}`}
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  const res = await deleteStagingFileOnServer(
                                    activeFolder.folderName,
                                    sf.filename
                                  );
                                  if (!res.ok) {
                                    const msg = res.error || 'Gagal menghapus file.';
                                    if (res.status === 401) setSessionError(msg);
                                    onNotify(msg);
                                    return;
                                  }
                                  if (res.folders) setFolders(res.folders);
                                  if (res.storage) setStorage(res.storage);
                                }}
                                className="absolute top-1.5 right-1.5 bg-black/60 hover:bg-rose-600 text-white rounded-md p-1 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            <div className="p-2 bg-slate-50 dark:bg-[#0B1120] space-y-0.5">
                              <p className="text-[11px] font-semibold truncate text-slate-800 dark:text-slate-200">
                                {sf.filename}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {formatBytes(sf.sizeBytes)} · sisa {sf.daysLeft} hr
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {selectedStaging.length > 0 && (
                      <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="text"
                          value={publishCaption}
                          onChange={(e) => setPublishCaption(e.target.value)}
                          placeholder="Keterangan singkat untuk foto terpilih (opsional)..."
                          className="flex-1 min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                        />
                        <button
                          type="button"
                          onClick={handlePublishSelected}
                          disabled={busyAction}
                          className="min-h-[40px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer shrink-0"
                        >
                          Pindahkan {selectedStaging.length} File ke Galeri (upload)
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Subfolder: upload (Permanent Gallery) + Optional YouTube */}
              <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    2. Sub-Folder: <span className="text-emerald-700 dark:text-emerald-400">{activeFolder.folderName} / upload</span> (Permanen di Galeri Jemaat)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Seluruh file di folder <strong>upload</strong> aman permanen dan tampil langsung di menu <strong>Galeri</strong> jemaat.
                  </p>
                </div>

                {activeFolder.uploadFiles.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada foto/video di folder <strong>upload</strong>. Pilih file di sub-folder <strong>semua foto</strong> lalu klik pindahkan.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {activeFolder.uploadFiles.map((uf) => (
                      <div
                        key={uf.id}
                        className="rounded-xl border border-emerald-200 dark:border-emerald-800 overflow-hidden bg-slate-50 dark:bg-[#0B1120]"
                      >
                        <div className="aspect-square bg-slate-900 relative flex items-center justify-center overflow-hidden">
                          {uf.mediaType === 'youtube' ? (
                            <Youtube className="w-8 h-8 text-rose-500" />
                          ) : uf.mediaType === 'video' ? (
                            <Film className="w-8 h-8 text-emerald-400" />
                          ) : (
                            <img src={uf.url} alt={uf.title} className="w-full h-full object-cover" loading="lazy" />
                          )}
                          <button
                            type="button"
                            aria-label={`Hapus dari galeri ${uf.title}`}
                            onClick={async () => {
                              const res = await deletePublishedItemOnServer(
                                activeFolder.folderName,
                                uf.id
                              );
                              if (!res.ok) {
                                const msg = res.error || 'Gagal menghapus item dari Galeri.';
                                if (res.status === 401) setSessionError(msg);
                                onNotify(msg);
                                return;
                              }
                              if (res.folders) setFolders(res.folders);
                              if (res.items) onPublicGallerySynced(res.items);
                              if (res.storage) setStorage(res.storage);
                              onNotify('Item dihapus dari Galeri.');
                            }}
                            className="absolute top-1.5 right-1.5 bg-black/60 hover:bg-rose-600 text-white rounded-md p-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="p-2">
                          <p className="text-[11px] font-semibold truncate text-slate-800 dark:text-slate-200">
                            {uf.filename || uf.title}
                          </p>
                          <p className="text-[10px] text-emerald-700 dark:text-emerald-400">
                            {uf.mediaType === 'youtube' ? 'Video YouTube' : formatBytes(uf.sizeBytes)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={handleAddYoutube}
                  className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
                >
                  <input
                    type="url"
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    placeholder="Tautan YouTube rekaman ibadah penuh (opsional)..."
                    className="md:col-span-6 min-w-0 w-full min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                  />
                  <input
                    type="text"
                    value={youtubeTitle}
                    onChange={(e) => setYoutubeTitle(e.target.value)}
                    placeholder="Judul video"
                    className="md:col-span-4 min-w-0 w-full min-h-[38px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="md:col-span-2 min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>+YT</span>
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
