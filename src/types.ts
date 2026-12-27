export type UserRole = 'jemaat' | 'admin1' | 'admin2' | 'multimedia' | 'superuser';

export interface AdminUser {
  username: 'admin1' | 'admin2' | 'multimedia' | 'superuser';
  displayName: string;
  roleTitle: string;
  role: Exclude<UserRole, 'jemaat'>;
  password: string;
}

export type PageId =
  | 'beranda'
  | 'liturgi'
  | 'jadwal'
  | 'warta'
  | 'kidung'
  | 'alkitab'
  | 'layanan'
  | 'keuangan'
  | 'statistik'
  | 'profil'
  | 'galeri'
  | 'kuis'
  | 'suara'
  | 'admin';

export interface SermonAudioItem {
  id: string;
  title: string;
  category: 'Khotbah Minggu' | 'Renungan Suara' | 'Khotbah Unsur';
  preacher: string;
  dateLabel: string;
  durationLabel: string;
  durationSeconds: number;
  scripture: string;
  audioUrl?: string;
  fileSizeBytes?: number;
  createdAt?: string;
  description: string;
  keyPoints: string[];
}

export type HymnBook = 'NR' | 'KJ' | 'PKJ' | 'NKB' | 'DSL';

export interface HymnVerse {
  number: number;
  lines: string[];
}

export interface Hymn {
  id: string;
  book: HymnBook;
  number: number;
  title: string;
  tempoOrTone?: string;
  verses: HymnVerse[];
  refrain?: string[];
}

export interface BibleChapter {
  chapter: number;
  verses: { verse: number; text: string }[];
}

export interface BibleBook {
  id: string;
  name: string;
  testament: 'PL' | 'PB';
  chapters: BibleChapter[];
}

export type LiturgyStepType = 'doa' | 'nyanyian' | 'pembacaan' | 'pengakuan' | 'persembahan' | 'berkat';

export interface LiturgyStep {
  id: string;
  order: number;
  title: string;
  type: LiturgyStepType;
  instruction?: string;
  content: string;
  hymnBook?: HymnBook;
  hymnNumber?: number;
  hymnVersesLabel?: string;
  selectedVerseNumbers?: number[];
}

export interface LiturgyData {
  title: string;
  sundayDate: string;
  liturgicalColor: string;
  theme: string;
  pelayanFirman: string;
  liturgos: string;
  pemusik: string;
  pembacaanAlkitab: string;
  steps: LiturgyStep[];
}

export type ScheduleCategory = 'Ibadah Minggu' | 'Ibadah Unsur' | 'Rayon/KSP';
export type UnsurType = 'PKB' | 'PW' | 'PAM' | 'PAR' | 'Lansia';

export interface ScheduleItem {
  id: string;
  title: string;
  category: ScheduleCategory;
  unsur?: UnsurType;
  rayon?: string;
  sektor?: string;
  ksp?: string;
  dateLabel: string;
  timeWit: string;
  hostFamily: string;
  address: string;
  pelayanFirman: string;
  mapsQuery: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  category: 'Sidang & Sakramen' | 'Pelayanan' | 'Diakonia' | 'Umum';
  dateLabel: string;
  summary: string;
}

export interface BirthdayItem {
  id: string;
  name: string;
  type: 'HUT Kelahiran' | 'HUT Pernikahan';
  dateLabel: string;
  wilayah: string;
}

export interface PrayerSupportItem {
  id: string;
  name: string;
  category: 'Sakit' | 'Duka' | 'Pemulihan';
  locationOrNote: string;
  wilayah: string;
}

export interface WartaData {
  editionTitle: string;
  publishDate: string;
  allowPdfDownload: boolean;
  pdfDriveUrl: string;
  announcements: AnnouncementItem[];
  birthdays: BirthdayItem[];
  prayerSupports: PrayerSupportItem[];
}

export interface OfferingBreakdown {
  id: string;
  label: string;
  category: 'Kolekte' | 'Persepuluhan' | 'Syukur' | 'Pembangunan';
  amount: number;
}

export interface FinanceData {
  periodLabel: string;
  kasBalance: number;
  weeklyIncome: number;
  weeklyExpense: number;
  buildingFundCollected: number;
  buildingFundTarget: number;
  buildingFundLabel: string;
  offerings: OfferingBreakdown[];
  notes: string;
}

export interface RayonStat {
  rayon: string;
  sektors: string;
  kkCount: number;
  maleCount: number;
  femaleCount: number;
}

export interface UnsurStat {
  unsur: UnsurType;
  label: string;
  memberCount: number;
}

export interface StatisticsData {
  lastUpdated: string;
  totalBaptized: number;
  totalSidi: number;
  rayonStats: RayonStat[];
  unsurStats: UnsurStat[];
}

export interface GalleryItem {
  id: string;
  title: string;
  dateLabel: string;
  category: string;
  imageUrl: string;
  caption: string;
  albumName?: string;
  mediaType?: 'image' | 'video' | 'youtube';
  fileSizeBytes?: number;
}

export interface MediaStagingFile {
  filename: string;
  mediaType: 'image' | 'video';
  sizeBytes: number;
  uploadedAt: string;
  expiresAt: string;
  daysLeft: number;
  isWarning: boolean;
  previewUrl: string;
}

export interface MediaPublishedFile {
  id: string;
  filename?: string;
  title: string;
  mediaType: 'image' | 'video' | 'youtube';
  url: string;
  sizeBytes: number;
  publishedAt: string;
}

export interface MediaFolderSummary {
  folderName: string;
  title: string;
  category: string;
  dateLabel: string;
  createdAt: string;
  lastStagingUploadAt: string | null;
  stagingCount: number;
  stagingBytes: number;
  stagingDaysLeft: number | null;
  stagingWarning: boolean;
  uploadCount: number;
  uploadBytes: number;
  stagingFiles: MediaStagingFile[];
  uploadFiles: MediaPublishedFile[];
}

export interface MediaCleanupLogEntry {
  runAt: string;
  deletedFiles: number;
  freedBytes: number;
  foldersCleaned: string[];
  mode: 'auto' | 'manual';
}

export interface CasaosStorageSummary {
  totalDiskBytes: number | null;
  freeDiskBytes: number | null;
  usedDiskBytes: number | null;
  audioBytes: number;
  audioCount: number;
  galeriUploadBytes: number;
  galeriUploadCount: number;
  galeriStagingBytes: number;
  galeriStagingCount: number;
  expiringSoonFilesCount: number;
  recentCleanups: MediaCleanupLogEntry[];
}

export interface BankAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  purpose: string;
}

export interface MajelisMember {
  id: string;
  name: string;
  position: string;
  photoUrl?: string;
}

export interface ChurchProfileData {
  churchName: string;
  synodName: string;
  klasisName: string;
  yearlyTheme: string;
  weeklyVerseRef: string;
  weeklyVerseText: string;
  address: string;
  whatsappSecretariat: string;
  email: string;
  logoDriveUrl: string;
  mapsEmbedQuery: string;
  historyParagraphs: string[];
  majelis: MajelisMember[];
  bankAccounts: BankAccount[];
}

export interface MemberCardData {
  memberNumber: string;
  fullName: string;
  familyName: string;
  birthPlaceDate: string;
  gender: 'Laki-laki' | 'Perempuan';
  wilayah: string;
  unsur: UnsurType;
  sacramentStatus: 'Baptis & Sidi' | 'Baptis Anak' | 'Simpatisan';
  address: string;
  issuedDate: string;
}

export type ServiceRequestCategory = 'doa' | 'sakit' | 'sakramen';

export type ServiceRequestStatus = 'Baru' | 'Diproses' | 'Selesai';

export interface ServiceRequestItem {
  id: string;
  createdAt: string;
  category: ServiceRequestCategory;
  categoryLabel: string;
  serviceType?: string;
  applicantName: string;
  contactPhone: string;
  wilayah: string;
  careLocation?: string;
  details: string;
  status: ServiceRequestStatus;
}

export interface SyncConfig {
  gasWebAppUrl: string;
  driveFolderUrl: string;
  driveFolderId?: string;
  driveFolderName?: string;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  hymnsSpreadsheetId?: string;
  hymnsSpreadsheetUrl?: string;
  lastSyncedAt: string | null;
  lastSyncStatus: 'idle' | 'syncing' | 'success' | 'error';
  lastSyncMessage?: string;
}

export interface QuizParticipantProfile {
  participantId: string;
  fullName: string;
  wilayah: string;
  phone?: string;
}

export interface QuizAttemptRecord {
  id: string;
  submittedAt: string;
  dateKey: string;
  participantId: string;
  fullName: string;
  wilayah: string;
  phone?: string;
  question: string;
  bibleReference: string;
  isCorrect: boolean;
  pointsEarned: number;
  totalScoreAfter: number;
  streakAfter: number;
}

export interface QuizLeaderboardRow {
  participantId: string;
  fullName: string;
  wilayah: string;
  phone?: string;
  totalScore: number;
  correctCount: number;
  attemptCount: number;
  activeDaysCount: number;
  currentStreak: number;
  bestStreak: number;
  lastDateKey: string;
  lastSubmittedAt: string;
}

export interface PortalState {
  profile: ChurchProfileData;
  liturgy: LiturgyData;
  schedules: ScheduleItem[];
  warta: WartaData;
  hymns: Hymn[];
  bibleBooks: BibleBook[];
  finance: FinanceData;
  statistics: StatisticsData;
  gallery: GalleryItem[];
  serviceRequests: ServiceRequestItem[];
  quizAttempts: QuizAttemptRecord[];
  sermons?: SermonAudioItem[];
  users: AdminUser[];
  syncConfig: SyncConfig;
}
