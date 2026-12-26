import {
  CasaosStorageSummary,
  GalleryItem,
  MediaCleanupLogEntry,
  MediaFolderSummary,
  SermonAudioItem,
} from '../types';

const MEDIA_TOKEN_KEY = 'gki_viadolorosa_media_token';

export function getMediaAdminToken(): string {
  try {
    return sessionStorage.getItem(MEDIA_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setMediaAdminToken(token: string): void {
  try {
    if (token) {
      sessionStorage.setItem(MEDIA_TOKEN_KEY, token);
    } else {
      sessionStorage.removeItem(MEDIA_TOKEN_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

export async function loginAdminOnServer(
  username: string,
  password: string
): Promise<{ ok: boolean; token?: string; error?: string }> {
  try {
    const res = await fetch('/api/admin/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { ok: false, error: 'Server belum aktif.' };
    }
    const json = (await res.json()) as { ok?: boolean; token?: string; error?: string };
    if (res.ok && json.ok && json.token) {
      setMediaAdminToken(json.token);
      return { ok: true, token: json.token };
    }
    return { ok: false, error: json.error || 'Login gagal.' };
  } catch {
    return { ok: false, error: 'Gagal terhubung ke server.' };
  }
}

export async function updateServerPasswords(
  updates: Partial<Record<'admin1' | 'admin2' | 'multimedia' | 'superuser', string>>
): Promise<boolean> {
  const token = getMediaAdminToken();
  if (!token) return false;
  try {
    const res = await fetch('/api/admin/passwords', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(updates),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchServerSermons(): Promise<SermonAudioItem[]> {
  try {
    const res = await fetch('/api/media/sermons', { method: 'GET' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return [];
    const json = (await res.json()) as { ok?: boolean; sermons?: SermonAudioItem[] };
    return json.ok && Array.isArray(json.sermons) ? json.sermons : [];
  } catch {
    return [];
  }
}

export async function uploadSermonAudio(formData: FormData): Promise<{
  ok: boolean;
  sermon?: SermonAudioItem;
  message?: string;
  error?: string;
}> {
  const token = getMediaAdminToken();
  const res = await fetch('/api/media/sermons/upload', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: formData,
  });
  const json = (await res.json().catch(() => ({ ok: false, error: 'Respon tidak valid' }))) as {
    ok?: boolean;
    sermon?: SermonAudioItem;
    message?: string;
    error?: string;
  };
  return {
    ok: Boolean(res.ok && json.ok),
    sermon: json.sermon,
    message: json.message,
    error: json.error,
  };
}

export async function deleteServerSermon(id: string): Promise<{ ok: boolean; error?: string }> {
  const token = getMediaAdminToken();
  const res = await fetch(`/api/media/sermons/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  const json = (await res.json().catch(() => ({ ok: false }))) as { ok?: boolean; error?: string };
  return { ok: Boolean(res.ok && json.ok), error: json.error };
}

export async function fetchPublicServerGallery(): Promise<GalleryItem[]> {
  try {
    const res = await fetch('/api/media/gallery-public', { method: 'GET' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return [];
    const json = (await res.json()) as { ok?: boolean; items?: GalleryItem[] };
    return json.ok && Array.isArray(json.items) ? json.items : [];
  } catch {
    return [];
  }
}

export async function fetchGalleryFoldersAdmin(): Promise<{
  ok: boolean;
  folders: MediaFolderSummary[];
  storage: CasaosStorageSummary | null;
  error?: string;
}> {
  const token = getMediaAdminToken();
  if (!token) {
    return { ok: false, folders: [], storage: null, error: 'Sesi media belum aktif.' };
  }
  const res = await fetch('/api/media/gallery/folders', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const json = (await res.json().catch(() => ({ ok: false }))) as {
    ok?: boolean;
    folders?: MediaFolderSummary[];
    storage?: CasaosStorageSummary;
    error?: string;
  };
  return {
    ok: Boolean(res.ok && json.ok),
    folders: Array.isArray(json.folders) ? json.folders : [],
    storage: json.storage || null,
    error: json.error,
  };
}

export async function createGalleryFolder(input: {
  folderName: string;
  category: string;
  dateLabel: string;
}): Promise<{
  ok: boolean;
  folders?: MediaFolderSummary[];
  storage?: CasaosStorageSummary;
  message?: string;
  error?: string;
}> {
  const token = getMediaAdminToken();
  const res = await fetch('/api/media/gallery/folders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(input),
  });
  const json = (await res.json().catch(() => ({ ok: false }))) as {
    ok?: boolean;
    folders?: MediaFolderSummary[];
    storage?: CasaosStorageSummary;
    message?: string;
    error?: string;
  };
  return {
    ok: Boolean(res.ok && json.ok),
    folders: json.folders,
    storage: json.storage,
    message: json.message,
    error: json.error,
  };
}

/** Light client-side compression for large camera photos (up to 1600px JPEG 0.84) while preserving videos untouched */
export async function optimizeImageForUpload(file: File): Promise<File> {
  const isImage = /\.(jpe?g|png|webp)$/i.test(file.name) || file.type.startsWith('image/');
  if (!isImage || file.size < 450 * 1024 || typeof document === 'undefined') {
    return file;
  }
  try {
    const bitmapUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = bitmapUrl;
      });
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.drawImage(img, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.84)
      );
      if (!blob || blob.size >= file.size) return file;
      const nextName = file.name.replace(/\.(png|webp|jpeg|jpg)$/i, '.jpg');
      return new File([blob], nextName, { type: 'image/jpeg', lastModified: file.lastModified });
    } finally {
      URL.revokeObjectURL(bitmapUrl);
    }
  } catch {
    return file;
  }
}

export async function uploadFilesToStagingFolder(
  folderName: string,
  files: File[]
): Promise<{
  ok: boolean;
  folders?: MediaFolderSummary[];
  storage?: CasaosStorageSummary;
  message?: string;
  error?: string;
}> {
  const token = getMediaAdminToken();
  const formData = new FormData();
  for (const f of files) {
    const optimized = await optimizeImageForUpload(f);
    formData.append('files', optimized);
  }
  const res = await fetch(
    `/api/media/gallery/folders/${encodeURIComponent(folderName)}/staging`,
    {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
    }
  );
  const json = (await res.json().catch(() => ({ ok: false }))) as {
    ok?: boolean;
    folders?: MediaFolderSummary[];
    storage?: CasaosStorageSummary;
    message?: string;
    error?: string;
  };
  return {
    ok: Boolean(res.ok && json.ok),
    folders: json.folders,
    storage: json.storage,
    message: json.message,
    error: json.error,
  };
}

export async function publishStagingFilesToGallery(
  folderName: string,
  input: {
    filenames: string[];
    title?: string;
    caption?: string;
    category?: string;
    dateLabel?: string;
  }
): Promise<{
  ok: boolean;
  folders?: MediaFolderSummary[];
  items?: GalleryItem[];
  storage?: CasaosStorageSummary;
  message?: string;
  error?: string;
}> {
  const token = getMediaAdminToken();
  const res = await fetch(
    `/api/media/gallery/folders/${encodeURIComponent(folderName)}/publish`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(input),
    }
  );
  const json = (await res.json().catch(() => ({ ok: false }))) as {
    ok?: boolean;
    folders?: MediaFolderSummary[];
    items?: GalleryItem[];
    storage?: CasaosStorageSummary;
    message?: string;
    error?: string;
  };
  return {
    ok: Boolean(res.ok && json.ok),
    folders: json.folders,
    items: json.items,
    storage: json.storage,
    message: json.message,
    error: json.error,
  };
}

export async function addYoutubeVideoToFolder(
  folderName: string,
  input: { youtubeUrl: string; title: string; category?: string; dateLabel?: string }
): Promise<{
  ok: boolean;
  folders?: MediaFolderSummary[];
  items?: GalleryItem[];
  storage?: CasaosStorageSummary;
  message?: string;
  error?: string;
}> {
  const token = getMediaAdminToken();
  const res = await fetch(
    `/api/media/gallery/folders/${encodeURIComponent(folderName)}/youtube`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(input),
    }
  );
  const json = (await res.json().catch(() => ({ ok: false }))) as {
    ok?: boolean;
    folders?: MediaFolderSummary[];
    items?: GalleryItem[];
    storage?: CasaosStorageSummary;
    message?: string;
    error?: string;
  };
  return {
    ok: Boolean(res.ok && json.ok),
    folders: json.folders,
    items: json.items,
    storage: json.storage,
    message: json.message,
    error: json.error,
  };
}

export async function deleteStagingFileOnServer(
  folderName: string,
  filename: string
): Promise<{
  ok: boolean;
  folders?: MediaFolderSummary[];
  storage?: CasaosStorageSummary;
  message?: string;
  error?: string;
}> {
  const token = getMediaAdminToken();
  const res = await fetch(
    `/api/media/gallery/folders/${encodeURIComponent(folderName)}/staging/${encodeURIComponent(filename)}`,
    {
      method: 'DELETE',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }
  );
  const json = (await res.json().catch(() => ({ ok: false }))) as {
    ok?: boolean;
    folders?: MediaFolderSummary[];
    storage?: CasaosStorageSummary;
    message?: string;
    error?: string;
  };
  return {
    ok: Boolean(res.ok && json.ok),
    folders: json.folders,
    storage: json.storage,
    message: json.message,
    error: json.error,
  };
}

export async function emptyStagingFolderOnServer(folderName: string): Promise<{
  ok: boolean;
  folders?: MediaFolderSummary[];
  storage?: CasaosStorageSummary;
  message?: string;
  error?: string;
}> {
  const token = getMediaAdminToken();
  const res = await fetch(
    `/api/media/gallery/folders/${encodeURIComponent(folderName)}/empty-staging`,
    {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }
  );
  const json = (await res.json().catch(() => ({ ok: false }))) as {
    ok?: boolean;
    folders?: MediaFolderSummary[];
    storage?: CasaosStorageSummary;
    message?: string;
    error?: string;
  };
  return {
    ok: Boolean(res.ok && json.ok),
    folders: json.folders,
    storage: json.storage,
    message: json.message,
    error: json.error,
  };
}

export async function deletePublishedItemOnServer(
  folderName: string,
  itemId: string
): Promise<{
  ok: boolean;
  folders?: MediaFolderSummary[];
  items?: GalleryItem[];
  storage?: CasaosStorageSummary;
  message?: string;
  error?: string;
}> {
  const token = getMediaAdminToken();
  const res = await fetch(
    `/api/media/gallery/folders/${encodeURIComponent(folderName)}/published/${encodeURIComponent(itemId)}`,
    {
      method: 'DELETE',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }
  );
  const json = (await res.json().catch(() => ({ ok: false }))) as {
    ok?: boolean;
    folders?: MediaFolderSummary[];
    items?: GalleryItem[];
    storage?: CasaosStorageSummary;
    message?: string;
    error?: string;
  };
  return {
    ok: Boolean(res.ok && json.ok),
    folders: json.folders,
    items: json.items,
    storage: json.storage,
    message: json.message,
    error: json.error,
  };
}

export async function triggerManualStagingCleanup(): Promise<{
  ok: boolean;
  log?: MediaCleanupLogEntry;
  folders?: MediaFolderSummary[];
  storage?: CasaosStorageSummary;
  message?: string;
  error?: string;
}> {
  const token = getMediaAdminToken();
  const res = await fetch('/api/media/cleanup', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  const json = (await res.json().catch(() => ({ ok: false }))) as {
    ok?: boolean;
    log?: MediaCleanupLogEntry;
    folders?: MediaFolderSummary[];
    storage?: CasaosStorageSummary;
    message?: string;
    error?: string;
  };
  return {
    ok: Boolean(res.ok && json.ok),
    log: json.log,
    folders: json.folders,
    storage: json.storage,
    message: json.message,
    error: json.error,
  };
}
