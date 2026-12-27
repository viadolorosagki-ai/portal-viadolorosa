import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AdminUser,
  CasaosStorageSummary,
  GalleryItem,
  MediaCleanupLogEntry,
  MediaFolderSummary,
  MediaPublishedFile,
  MediaStagingFile,
  SermonAudioItem,
  UserRole,
} from './src/types';
import {
  STAGING_RETENTION_DAYS,
  assertSafeSubpath,
  getStagingExpiryInfo,
  sanitizeFilename,
  sanitizeFolderName,
} from './src/services/mediaStorageHelpers';

interface FolderMetadataRecord {
  folderName: string;
  title: string;
  category: string;
  dateLabel: string;
  createdAt: string;
  lastStagingUploadAt: string | null;
  publishedMeta: Record<
    string,
    {
      id: string;
      title: string;
      caption: string;
      publishedAt: string;
    }
  >;
  youtubeItems: MediaPublishedFile[];
}

interface MediaCatalogStore {
  sermons: SermonAudioItem[];
  folders: Record<string, FolderMetadataRecord>;
  cleanupLogs: MediaCleanupLogEntry[];
}

interface StoredAdminUser {
  username: 'admin1' | 'admin2' | 'multimedia' | 'superuser';
  displayName: string;
  roleTitle: string;
  role: Exclude<UserRole, 'jemaat'>;
  password: string;
}

const DEFAULT_ADMIN_USERS: StoredAdminUser[] = [
  {
    username: 'admin1',
    displayName: 'Sekretaris / Warta Jemaat',
    roleTitle: 'Admin Pengurus (Warta & Jadwal)',
    role: 'admin1',
    password: 'viadolorosa-admin1',
  },
  {
    username: 'admin2',
    displayName: 'Urusan Ibadah & Liturgi',
    roleTitle: 'Admin Pengurus (Ibadah & Tata Ibadah)',
    role: 'admin2',
    password: 'viadolorosa-admin2',
  },
  {
    username: 'multimedia',
    displayName: 'Tim Multimedia Gereja',
    roleTitle: 'Admin Multimedia (Khotbah, Renungan & Galeri)',
    role: 'multimedia',
    password: 'viadolorosa-multimedia',
  },
  {
    username: 'superuser',
    displayName: 'Ketua Majelis / Tim IT',
    roleTitle: 'Super User (Akses Penuh)',
    role: 'superuser',
    password: 'viadolorosa-superuser',
  },
];

const AUDIO_EXTS = new Set(['.mp3', '.m4a', '.aac', '.ogg', '.wav']);
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm']);

export function isAllowedAudioFile(filename: string): boolean {
  return AUDIO_EXTS.has(path.extname(filename).toLowerCase());
}

export function getGalleryMediaType(filename: string): 'image' | 'video' | null {
  const ext = path.extname(filename).toLowerCase();
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (VIDEO_EXTS.has(ext)) return 'video';
  return null;
}

export class ServerMediaManager {
  public readonly dataDir: string;
  public readonly audioDir: string;
  public readonly galeriDir: string;
  private readonly catalogFile: string;
  private readonly adminUsersFile: string;
  private readonly secretFile: string;
  private readonly tokenSecret: string;
  private catalog: MediaCatalogStore;
  private adminUsers: StoredAdminUser[];

  constructor(dataDir: string) {
    this.dataDir = path.resolve(dataDir);
    this.audioDir = path.join(this.dataDir, 'audio');
    this.galeriDir = path.join(this.dataDir, 'Galeri');
    this.catalogFile = path.join(this.dataDir, 'media-catalog.json');
    this.adminUsersFile = path.join(this.dataDir, 'admin-users.json');
    this.secretFile = path.join(this.dataDir, '.media-secret');

    fs.mkdirSync(this.audioDir, { recursive: true });
    fs.mkdirSync(this.galeriDir, { recursive: true });

    this.tokenSecret = this.loadOrCreateSecret();
    this.catalog = this.loadCatalog();
    this.adminUsers = this.loadAdminUsers();
  }

  private loadOrCreateSecret(): string {
    const envSecret = (process.env.MEDIA_ADMIN_SECRET || '').trim();
    if (envSecret.length >= 16) return envSecret;
    try {
      if (fs.existsSync(this.secretFile)) {
        const existing = fs.readFileSync(this.secretFile, 'utf8').trim();
        if (existing.length >= 16) return existing;
      }
      const generated = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(this.secretFile, generated, { encoding: 'utf8', mode: 0o600 });
      return generated;
    } catch {
      return crypto.randomBytes(32).toString('hex');
    }
  }

  private loadCatalog(): MediaCatalogStore {
    try {
      if (!fs.existsSync(this.catalogFile)) {
        return { sermons: [], folders: {}, cleanupLogs: [] };
      }
      const parsed = JSON.parse(fs.readFileSync(this.catalogFile, 'utf8')) as Partial<MediaCatalogStore>;
      return {
        sermons: Array.isArray(parsed.sermons) ? parsed.sermons : [],
        folders: parsed.folders && typeof parsed.folders === 'object' ? parsed.folders : {},
        cleanupLogs: Array.isArray(parsed.cleanupLogs) ? parsed.cleanupLogs : [],
      };
    } catch {
      return { sermons: [], folders: {}, cleanupLogs: [] };
    }
  }

  private saveCatalog(): void {
    try {
      const tmp = `${this.catalogFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.catalog, null, 2), 'utf8');
      fs.renameSync(tmp, this.catalogFile);
    } catch (err) {
      console.warn('Unable to save media catalog:', err instanceof Error ? err.message : err);
    }
  }

  private loadAdminUsers(): StoredAdminUser[] {
    try {
      if (fs.existsSync(this.adminUsersFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.adminUsersFile, 'utf8'));
        if (Array.isArray(parsed) && parsed.length > 0) {
          const existingMap = new Map<string, StoredAdminUser>(
            parsed.filter((u) => u && u.username).map((u) => [u.username, u as StoredAdminUser])
          );
          for (const def of DEFAULT_ADMIN_USERS) {
            if (!existingMap.has(def.username)) {
              existingMap.set(def.username, def);
            }
          }
          const merged = Array.from(existingMap.values());
          this.saveAdminUsers(merged);
          return merged;
        }
      }
    } catch {
      // fall through to defaults
    }
    this.saveAdminUsers(DEFAULT_ADMIN_USERS);
    return DEFAULT_ADMIN_USERS.map((u) => ({ ...u }));
  }

  private saveAdminUsers(users: StoredAdminUser[]): void {
    try {
      const tmp = `${this.adminUsersFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(users, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, this.adminUsersFile);
    } catch (err) {
      console.warn('Unable to save admin users:', err instanceof Error ? err.message : err);
    }
  }

  private safeComparePassword(input: string, stored: string): boolean {
    const a = crypto.createHash('sha256').update(input).digest();
    const b = crypto.createHash('sha256').update(stored).digest();
    return crypto.timingSafeEqual(a, b);
  }

  public authenticateAdmin(
    username: string,
    password: string
  ): {
    token: string;
    user: Omit<AdminUser, 'password'>;
  } | null {
    const normalizedUser = username.trim().toLowerCase();
    const matched = this.adminUsers.find((u) => u.username.toLowerCase() === normalizedUser);
    if (!matched || !this.safeComparePassword(password, matched.password)) {
      return null;
    }

    const exp = Date.now() + 24 * 60 * 60 * 1000;
    const payload = Buffer.from(
      JSON.stringify({
        sub: matched.username,
        role: matched.role,
        exp,
      })
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', this.tokenSecret).update(payload).digest('base64url');
    return {
      token: `${payload}.${sig}`,
      user: {
        username: matched.username,
        displayName: matched.displayName,
        roleTitle: matched.roleTitle,
        role: matched.role,
      },
    };
  }

  public verifyToken(token: string): { username: string; role: Exclude<UserRole, 'jemaat'> } | null {
    if (!token || !token.includes('.')) return null;
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', this.tokenSecret)
      .update(payload)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        sub?: string;
        role?: Exclude<UserRole, 'jemaat'>;
        exp?: number;
      };
      if (!parsed.sub || !parsed.role || !parsed.exp || Date.now() > parsed.exp) {
        return null;
      }
      return { username: parsed.sub, role: parsed.role };
    } catch {
      return null;
    }
  }

  public updateAdminPasswords(updates: Partial<Record<StoredAdminUser['username'], string>>): void {
    this.adminUsers = this.adminUsers.map((u) => {
      const nextPass = updates[u.username];
      if (typeof nextPass === 'string' && nextPass.trim().length >= 4) {
        return { ...u, password: nextPass.trim() };
      }
      return u;
    });
    this.saveAdminUsers(this.adminUsers);
  }

  // ---------------- WARTA SUARA ----------------
  public listSermons(): SermonAudioItem[] {
    return this.catalog.sermons
      .slice()
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  public addUploadedSermon(input: {
    title: string;
    category: SermonAudioItem['category'];
    preacher: string;
    dateLabel: string;
    scripture: string;
    durationSeconds: number;
    description: string;
    keyPoints: string[];
    filename?: string;
    sizeBytes?: number;
    externalAudioUrl?: string;
  }): SermonAudioItem {
    const mins = Math.max(1, Math.round((input.durationSeconds || 600) / 60));
    const audioUrl = input.filename
      ? `/api/media/audio/${encodeURIComponent(input.filename)}`
      : input.externalAudioUrl || undefined;

    const item: SermonAudioItem = {
      id: `sermon-srv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: input.title.trim(),
      category: input.category,
      preacher: input.preacher.trim(),
      dateLabel: input.dateLabel.trim(),
      durationLabel: `${mins} Menit`,
      durationSeconds: Math.max(60, input.durationSeconds || 600),
      scripture: input.scripture.trim() || '-',
      audioUrl,
      fileSizeBytes: input.sizeBytes,
      createdAt: new Date().toISOString(),
      description: input.description.trim(),
      keyPoints: input.keyPoints.filter(Boolean).slice(0, 8),
    };

    this.catalog.sermons.unshift(item);
    this.saveCatalog();
    return item;
  }

  public deleteSermon(id: string): boolean {
    const idx = this.catalog.sermons.findIndex((s) => s.id === id);
    if (idx === -1) return false;
    const [removed] = this.catalog.sermons.splice(idx, 1);
    this.saveCatalog();
    if (removed?.audioUrl?.startsWith('/api/media/audio/')) {
      const encodedName = removed.audioUrl.replace('/api/media/audio/', '');
      const decoded = sanitizeFilename(decodeURIComponent(encodedName));
      try {
        const target = assertSafeSubpath(this.audioDir, decoded);
        if (fs.existsSync(target)) fs.unlinkSync(target);
      } catch {
        // ignore missing file
      }
    }
    return true;
  }

  // ---------------- GALERI FOLDERS (semua foto + upload) ----------------
  public ensureActivityFolder(input: {
    folderName: string;
    category?: string;
    dateLabel?: string;
  }): FolderMetadataRecord {
    const cleanName = sanitizeFolderName(input.folderName);
    if (!cleanName) {
      throw new Error('Nama folder kegiatan tidak boleh kosong.');
    }
    const activityDir = assertSafeSubpath(this.galeriDir, cleanName);
    const stagingDir = path.join(activityDir, 'semua foto');
    const uploadDir = path.join(activityDir, 'upload');
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.mkdirSync(uploadDir, { recursive: true });

    const existing = this.catalog.folders[cleanName];
    const meta: FolderMetadataRecord = existing || {
      folderName: cleanName,
      title: cleanName,
      category: (input.category || 'Ibadah Raya').trim() || 'Ibadah Raya',
      dateLabel: (input.dateLabel || new Date().toLocaleDateString('id-ID')).trim(),
      createdAt: new Date().toISOString(),
      lastStagingUploadAt: null,
      publishedMeta: {},
      youtubeItems: [],
    };
    if (input.category?.trim()) meta.category = input.category.trim();
    if (input.dateLabel?.trim()) meta.dateLabel = input.dateLabel.trim();

    this.catalog.folders[cleanName] = meta;
    this.saveCatalog();
    return meta;
  }

  public recordStagingUpload(folderName: string): void {
    const cleanName = sanitizeFolderName(folderName);
    if (!cleanName) return;
    const meta = this.ensureActivityFolder({ folderName: cleanName });
    meta.lastStagingUploadAt = new Date().toISOString();
    this.catalog.folders[cleanName] = meta;
    this.saveCatalog();
  }

  public listFolders(nowMs: number = Date.now()): MediaFolderSummary[] {
    if (!fs.existsSync(this.galeriDir)) return [];
    const entries = fs.readdirSync(this.galeriDir, { withFileTypes: true });
    const summaries: MediaFolderSummary[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const folderName = sanitizeFolderName(entry.name);
      if (!folderName) continue;

      const activityDir = assertSafeSubpath(this.galeriDir, folderName);
      const stagingDir = path.join(activityDir, 'semua foto');
      const uploadDir = path.join(activityDir, 'upload');
      const stat = fs.statSync(activityDir);

      const meta = this.catalog.folders[folderName] || {
        folderName,
        title: folderName,
        category: 'Ibadah Raya',
        dateLabel: new Date(stat.birthtimeMs || stat.mtimeMs).toLocaleDateString('id-ID'),
        createdAt: new Date(stat.birthtimeMs || stat.mtimeMs).toISOString(),
        lastStagingUploadAt: null,
        publishedMeta: {},
        youtubeItems: [],
      };

      const stagingFiles: MediaStagingFile[] = [];
      let stagingBytes = 0;
      let minDaysLeft: number | null = null;
      let anyWarning = false;

      if (fs.existsSync(stagingDir)) {
        for (const fname of fs.readdirSync(stagingDir)) {
          const mediaType = getGalleryMediaType(fname);
          if (!mediaType) continue;
          const fpath = path.join(stagingDir, fname);
          const fstat = fs.statSync(fpath);
          if (!fstat.isFile()) continue;
          stagingBytes += fstat.size;
          const expiry = getStagingExpiryInfo(fstat.mtimeMs, nowMs, STAGING_RETENTION_DAYS);
          if (minDaysLeft === null || expiry.daysLeft < minDaysLeft) {
            minDaysLeft = expiry.daysLeft;
          }
          if (expiry.isWarning) anyWarning = true;
          stagingFiles.push({
            filename: fname,
            mediaType,
            sizeBytes: fstat.size,
            uploadedAt: new Date(fstat.mtimeMs).toISOString(),
            expiresAt: expiry.expiresAtIso,
            daysLeft: expiry.daysLeft,
            isWarning: expiry.isWarning,
            previewUrl: `/api/media/gallery-files/${encodeURIComponent(folderName)}/staging/${encodeURIComponent(fname)}`,
          });
        }
      }

      const uploadFiles: MediaPublishedFile[] = [];
      let uploadBytes = 0;

      if (fs.existsSync(uploadDir)) {
        for (const fname of fs.readdirSync(uploadDir)) {
          const mediaType = getGalleryMediaType(fname);
          if (!mediaType) continue;
          const fpath = path.join(uploadDir, fname);
          const fstat = fs.statSync(fpath);
          if (!fstat.isFile()) continue;
          uploadBytes += fstat.size;
          const pubInfo = meta.publishedMeta?.[fname];
          uploadFiles.push({
            id: pubInfo?.id || `gal-srv-${folderName}-${fname}`,
            filename: fname,
            title: pubInfo?.title || meta.title,
            mediaType,
            url: `/api/media/gallery-files/${encodeURIComponent(folderName)}/upload/${encodeURIComponent(fname)}`,
            sizeBytes: fstat.size,
            publishedAt: pubInfo?.publishedAt || new Date(fstat.mtimeMs).toISOString(),
          });
        }
      }

      for (const yt of meta.youtubeItems || []) {
        uploadFiles.push(yt);
      }

      summaries.push({
        folderName,
        title: meta.title,
        category: meta.category,
        dateLabel: meta.dateLabel,
        createdAt: meta.createdAt,
        lastStagingUploadAt: meta.lastStagingUploadAt,
        stagingCount: stagingFiles.length,
        stagingBytes,
        stagingDaysLeft: minDaysLeft,
        stagingWarning: anyWarning,
        uploadCount: uploadFiles.length,
        uploadBytes,
        stagingFiles: stagingFiles.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
        uploadFiles: uploadFiles.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
      });
    }

    return summaries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public publishFromStaging(input: {
    folderName: string;
    filenames: string[];
    title?: string;
    caption?: string;
    category?: string;
    dateLabel?: string;
  }): { movedCount: number; folder: MediaFolderSummary } {
    const cleanFolder = sanitizeFolderName(input.folderName);
    const meta = this.ensureActivityFolder({
      folderName: cleanFolder,
      category: input.category,
      dateLabel: input.dateLabel,
    });
    const stagingDir = assertSafeSubpath(this.galeriDir, cleanFolder, 'semua foto');
    const uploadDir = assertSafeSubpath(this.galeriDir, cleanFolder, 'upload');
    fs.mkdirSync(uploadDir, { recursive: true });

    let movedCount = 0;
    for (const rawFile of input.filenames) {
      const safeFile = sanitizeFilename(rawFile);
      if (!safeFile || !getGalleryMediaType(safeFile)) continue;
      const src = assertSafeSubpath(stagingDir, safeFile);
      if (!fs.existsSync(src)) continue;

      let destName = safeFile;
      let dest = assertSafeSubpath(uploadDir, destName);
      if (fs.existsSync(dest)) {
        const ext = path.extname(safeFile);
        const stem = path.basename(safeFile, ext);
        destName = `${stem}-${Date.now().toString(36)}${ext}`;
        dest = assertSafeSubpath(uploadDir, destName);
      }

      try {
        fs.renameSync(src, dest);
      } catch {
        fs.copyFileSync(src, dest);
        fs.unlinkSync(src);
      }

      meta.publishedMeta[destName] = {
        id: `gal-srv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: (input.title || meta.title).trim(),
        caption: (input.caption || `Dokumentasi kegiatan ${meta.title}`).trim(),
        publishedAt: new Date().toISOString(),
      };
      movedCount += 1;
    }

    this.catalog.folders[cleanFolder] = meta;
    this.saveCatalog();
    const updated = this.listFolders().find((f) => f.folderName === cleanFolder)!;
    return { movedCount, folder: updated };
  }

  public addYoutubeToFolder(input: {
    folderName: string;
    youtubeId: string;
    title: string;
    category?: string;
    dateLabel?: string;
  }): MediaPublishedFile {
    const cleanFolder = sanitizeFolderName(input.folderName);
    const meta = this.ensureActivityFolder({
      folderName: cleanFolder,
      category: input.category,
      dateLabel: input.dateLabel,
    });
    const entry: MediaPublishedFile = {
      id: `gal-yt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: input.title.trim() || meta.title,
      mediaType: 'youtube',
      url: `https://www.youtube.com/watch?v=${input.youtubeId}`,
      sizeBytes: 0,
      publishedAt: new Date().toISOString(),
    };
    meta.youtubeItems.unshift(entry);
    this.catalog.folders[cleanFolder] = meta;
    this.saveCatalog();
    return entry;
  }

  public deleteStagingFile(folderName: string, filename: string): boolean {
    const cleanFolder = sanitizeFolderName(folderName);
    const cleanFile = sanitizeFilename(filename);
    const target = assertSafeSubpath(this.galeriDir, cleanFolder, 'semua foto', cleanFile);
    if (!fs.existsSync(target)) return false;
    fs.unlinkSync(target);
    return true;
  }

  public emptyStagingFolder(folderName: string): { deletedFiles: number; freedBytes: number } {
    const cleanFolder = sanitizeFolderName(folderName);
    const stagingDir = assertSafeSubpath(this.galeriDir, cleanFolder, 'semua foto');
    if (!fs.existsSync(stagingDir)) return { deletedFiles: 0, freedBytes: 0 };

    let deletedFiles = 0;
    let freedBytes = 0;
    for (const fname of fs.readdirSync(stagingDir)) {
      const fpath = path.join(stagingDir, fname);
      const st = fs.statSync(fpath);
      if (st.isFile()) {
        freedBytes += st.size;
        fs.unlinkSync(fpath);
        deletedFiles += 1;
      }
    }
    this.catalog.cleanupLogs.unshift({
      runAt: new Date().toISOString(),
      deletedFiles,
      freedBytes,
      foldersCleaned: deletedFiles > 0 ? [`${cleanFolder}/semua foto`] : [],
      mode: 'manual',
    });
    this.catalog.cleanupLogs = this.catalog.cleanupLogs.slice(0, 20);
    this.saveCatalog();
    return { deletedFiles, freedBytes };
  }

  public deletePublishedItem(folderName: string, idOrFilename: string): boolean {
    const cleanFolder = sanitizeFolderName(folderName);
    const meta = this.catalog.folders[cleanFolder];
    if (meta) {
      const ytIdx = meta.youtubeItems.findIndex((y) => y.id === idOrFilename);
      if (ytIdx !== -1) {
        meta.youtubeItems.splice(ytIdx, 1);
        this.saveCatalog();
        return true;
      }
      const matchedEntry = Object.entries(meta.publishedMeta).find(
        ([fname, info]) => info.id === idOrFilename || fname === idOrFilename
      );
      const targetFilename = matchedEntry ? matchedEntry[0] : sanitizeFilename(idOrFilename);
      const uploadPath = assertSafeSubpath(this.galeriDir, cleanFolder, 'upload', targetFilename);
      let deleted = false;
      if (fs.existsSync(uploadPath)) {
        fs.unlinkSync(uploadPath);
        deleted = true;
      }
      if (matchedEntry) {
        delete meta.publishedMeta[matchedEntry[0]];
        this.saveCatalog();
        deleted = true;
      }
      return deleted;
    }
    return false;
  }

  public listPublicGalleryItems(): GalleryItem[] {
    const folders = this.listFolders();
    const items: GalleryItem[] = [];
    for (const folder of folders) {
      const meta = this.catalog.folders[folder.folderName];
      for (const file of folder.uploadFiles) {
        const pubMeta = file.filename ? meta?.publishedMeta?.[file.filename] : undefined;
        items.push({
          id: file.id,
          title: file.title || folder.title,
          dateLabel: folder.dateLabel,
          category: folder.category,
          imageUrl: file.url,
          caption: pubMeta?.caption || `Dokumentasi kegiatan ${folder.title}`,
          albumName: folder.title,
          mediaType: file.mediaType,
          fileSizeBytes: file.sizeBytes,
        });
      }
    }
    return items;
  }

  public runStagingCleanup(
    mode: 'auto' | 'manual' = 'auto',
    nowMs: number = Date.now(),
    retentionDays: number = STAGING_RETENTION_DAYS
  ): MediaCleanupLogEntry {
    let deletedFiles = 0;
    let freedBytes = 0;
    const foldersCleaned: string[] = [];

    if (fs.existsSync(this.galeriDir)) {
      const entries = fs.readdirSync(this.galeriDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const folderName = sanitizeFolderName(entry.name);
        if (!folderName) continue;

        const activityDir = assertSafeSubpath(this.galeriDir, folderName);
        const stagingDir = path.join(activityDir, 'semua foto');
        const uploadDir = path.join(activityDir, 'upload');

        if (fs.existsSync(stagingDir)) {
          let folderDeleted = 0;
          for (const fname of fs.readdirSync(stagingDir)) {
            const fpath = path.join(stagingDir, fname);
            const fstat = fs.statSync(fpath);
            if (!fstat.isFile()) continue;
            const expiry = getStagingExpiryInfo(fstat.mtimeMs, nowMs, retentionDays);
            if (expiry.isExpired) {
              freedBytes += fstat.size;
              fs.unlinkSync(fpath);
              deletedFiles += 1;
              folderDeleted += 1;
            }
          }
          const remaining = fs.readdirSync(stagingDir);
          const dirStat = fs.statSync(stagingDir);
          const dirExpiry = getStagingExpiryInfo(dirStat.mtimeMs, nowMs, retentionDays);
          if (remaining.length === 0 && (folderDeleted > 0 || dirExpiry.isExpired)) {
            try {
              fs.rmdirSync(stagingDir);
              foldersCleaned.push(`${folderName}/semua foto`);
            } catch {
              // ignore
            }
          } else if (folderDeleted > 0) {
            foldersCleaned.push(`${folderName}/semua foto`);
          }
        }

        // Remove completely empty parent folder only if upload/ has 0 files, no YouTube links, and semua foto/ is gone
        const hasUploadFiles =
          fs.existsSync(uploadDir) && fs.readdirSync(uploadDir).some((f) => Boolean(getGalleryMediaType(f)));
        const hasYoutube = (this.catalog.folders[folderName]?.youtubeItems || []).length > 0;
        const hasStagingDir = fs.existsSync(stagingDir);

        if (!hasUploadFiles && !hasYoutube && !hasStagingDir) {
          const actStat = fs.statSync(activityDir);
          if (getStagingExpiryInfo(actStat.mtimeMs, nowMs, retentionDays).isExpired) {
            try {
              fs.rmSync(activityDir, { recursive: true, force: true });
              delete this.catalog.folders[folderName];
            } catch {
              // ignore
            }
          }
        }
      }
    }

    const logEntry: MediaCleanupLogEntry = {
      runAt: new Date(nowMs).toISOString(),
      deletedFiles,
      freedBytes,
      foldersCleaned,
      mode,
    };

    if (deletedFiles > 0 || mode === 'manual') {
      this.catalog.cleanupLogs.unshift(logEntry);
      this.catalog.cleanupLogs = this.catalog.cleanupLogs.slice(0, 20);
      this.saveCatalog();
    }

    return logEntry;
  }

  public getStorageSummary(): CasaosStorageSummary {
    let totalDiskBytes: number | null = null;
    let freeDiskBytes: number | null = null;
    let usedDiskBytes: number | null = null;

    try {
      const stats = fs.statfsSync(this.dataDir);
      totalDiskBytes = Number(stats.bsize) * Number(stats.blocks);
      freeDiskBytes = Number(stats.bsize) * Number(stats.bavail);
      usedDiskBytes = Math.max(0, totalDiskBytes - freeDiskBytes);
    } catch {
      // ignore on unsupported environments
    }

    let audioBytes = 0;
    let audioCount = 0;
    if (fs.existsSync(this.audioDir)) {
      for (const fname of fs.readdirSync(this.audioDir)) {
        const fpath = path.join(this.audioDir, fname);
        const st = fs.statSync(fpath);
        if (st.isFile() && isAllowedAudioFile(fname)) {
          audioBytes += st.size;
          audioCount += 1;
        }
      }
    }

    const folders = this.listFolders();
    let galeriUploadBytes = 0;
    let galeriUploadCount = 0;
    let galeriStagingBytes = 0;
    let galeriStagingCount = 0;
    let expiringSoonFilesCount = 0;

    for (const f of folders) {
      galeriUploadBytes += f.uploadBytes;
      galeriUploadCount += f.uploadCount;
      galeriStagingBytes += f.stagingBytes;
      galeriStagingCount += f.stagingCount;
      expiringSoonFilesCount += f.stagingFiles.filter((s) => s.isWarning).length;
    }

    return {
      totalDiskBytes,
      freeDiskBytes,
      usedDiskBytes,
      audioBytes,
      audioCount,
      galeriUploadBytes,
      galeriUploadCount,
      galeriStagingBytes,
      galeriStagingCount,
      expiringSoonFilesCount,
      recentCleanups: this.catalog.cleanupLogs.slice(0, 10),
    };
  }
}
