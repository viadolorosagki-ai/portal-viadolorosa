import { PortalState } from '../types';
import { APP_IDENTITY, validateDriveFolderName } from './churchIdentity';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

export const DEFAULT_DRIVE_FOLDER_NAME = APP_IDENTITY.driveFolderName;

export interface DriveFolderInfo {
  id: string;
  name: string;
  webViewLink: string;
  created: boolean;
}

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  modifiedTime?: string;
  size?: string;
}

export function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function buildDriveFolderQuery(folderName: string): string {
  const safeName = escapeDriveQueryValue(validateDriveFolderName(folderName));
  return `mimeType = 'application/vnd.google-apps.folder' and name = '${safeName}' and trashed = false`;
}

export function extractDriveFileId(urlOrId: string): string {
  const trimmed = urlOrId.trim();
  if (!trimmed) return '';
  const folderMatch = trimmed.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch?.[1]) return folderMatch[1];
  const fileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch?.[1]) return fileMatch[1];
  const openMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (openMatch?.[1]) return openMatch[1];
  return /^[a-zA-Z0-9_-]{10,}$/.test(trimmed) ? trimmed : '';
}

function buildDriveError(actionLabel: string, status: number, bodyText: string): Error {
  if (status === 401) {
    const err = new Error('Sesi Google telah berakhir (401). Silakan masuk kembali dengan Google.');
    (err as Error & { status?: number }).status = 401;
    return err;
  }
  const err = new Error(`${actionLabel} (${status}): ${bodyText}`);
  (err as Error & { status?: number }).status = status;
  return err;
}

export async function findOrCreateDriveFolder(
  accessToken: string,
  folderName: string = DEFAULT_DRIVE_FOLDER_NAME
): Promise<DriveFolderInfo> {
  const normalizedName = validateDriveFolderName(folderName);
  const query = buildDriveFolderQuery(normalizedName);

  const searchRes = await fetch(
    `${DRIVE_FILES_API}?q=${encodeURIComponent(query)}&fields=files(id,name,webViewLink)&spaces=drive&pageSize=5`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!searchRes.ok) {
    throw buildDriveError('Gagal mencari folder Google Drive', searchRes.status, await searchRes.text());
  }

  const searchJson = (await searchRes.json()) as {
    files?: { id: string; name: string; webViewLink?: string }[];
  };
  const existing = searchJson.files?.[0];
  if (existing?.id) {
    return {
      id: existing.id,
      name: existing.name,
      webViewLink: existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`,
      created: false,
    };
  }

  const createRes = await fetch(`${DRIVE_FILES_API}?fields=id,name,webViewLink`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: normalizedName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (!createRes.ok) {
    throw buildDriveError('Gagal membuat folder Google Drive', createRes.status, await createRes.text());
  }

  const created = (await createRes.json()) as {
    id: string;
    name: string;
    webViewLink?: string;
  };

  return {
    id: created.id,
    name: created.name,
    webViewLink: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
    created: true,
  };
}

export async function moveFileToFolder(
  accessToken: string,
  fileId: string,
  folderId: string
): Promise<void> {
  const metaRes = await fetch(
    `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?fields=parents`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!metaRes.ok) {
    throw buildDriveError('Gagal membaca metadata file Drive', metaRes.status, await metaRes.text());
  }

  const meta = (await metaRes.json()) as { parents?: string[] };
  const currentParents = (meta.parents || []).filter((p) => p !== folderId);
  const params = new URLSearchParams({ addParents: folderId });
  if (currentParents.length > 0) {
    params.set('removeParents', currentParents.join(','));
  }

  const patchRes = await fetch(
    `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?${params.toString()}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    }
  );

  if (!patchRes.ok) {
    throw buildDriveError('Gagal memindahkan file ke folder Drive', patchRes.status, await patchRes.text());
  }
}

export async function listFilesInFolder(
  accessToken: string,
  folderId: string
): Promise<DriveFileSummary[]> {
  const safeId = escapeDriveQueryValue(folderId);
  const q = `'${safeId}' in parents and trashed = false`;
  const res = await fetch(
    `${DRIVE_FILES_API}?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,webViewLink,modifiedTime,size)&orderBy=modifiedTime%20desc&pageSize=50`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!res.ok) {
    throw buildDriveError('Gagal membaca daftar file folder Drive', res.status, await res.text());
  }

  const json = (await res.json()) as { files?: DriveFileSummary[] };
  return json.files || [];
}

export async function uploadJsonBackupToDrive(
  accessToken: string,
  folderId: string,
  state: PortalState
): Promise<DriveFileSummary> {
  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = `Database_GKI_Viadolorosa_Malatiulus_Backup_${dateTag}.json`;
  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    parents: [folderId],
  };

  const payload = JSON.stringify(
    {
      identity: APP_IDENTITY.appTitle,
      exportedAt: new Date().toISOString(),
      profile: state.profile,
      liturgy: state.liturgy,
      schedules: state.schedules,
      warta: state.warta,
      finance: state.finance,
      statistics: state.statistics,
      gallery: state.gallery,
    },
    null,
    2
  );

  const boundary = `viadolorosa_boundary_${Date.now()}`;
  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    payload,
    `--${boundary}--`,
  ].join('\r\n');

  const res = await fetch(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,mimeType,webViewLink,modifiedTime,size`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (!res.ok) {
    throw buildDriveError('Gagal mengunggah cadangan JSON ke Google Drive', res.status, await res.text());
  }

  return (await res.json()) as DriveFileSummary;
}

export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    throw buildDriveError('Gagal menghapus file dari Google Drive', res.status, await res.text());
  }
}
