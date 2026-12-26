import { ChurchProfileData, MemberCardData } from '../types';

export const APP_IDENTITY = {
  appTitle: 'Database GKI Viadolorosa Malatiulus',
  shortTitle: 'Viadolorosa',
  churchName: 'GKI VIADOLOROSA MALATIULUS',
  churchDisplayName: 'GKI Viadolorosa Malatiulus',
  synodName: 'Gereja Kristen Injili di Tanah Papua',
  klasisName: 'Klasis Sorong',
  driveFolderName: 'Database GKI Viadolorosa Malatiulus',
  mainSpreadsheetPrefix: 'Database GKI Viadolorosa Malatiulus',
  hymnsSpreadsheetPrefix: 'Kidung Pujian GKI Viadolorosa Malatiulus',
  storagePrefix: 'gki_viadolorosa_malatiulus',
  androidPackageId: 'id.my.viadolorosamalatiulus.database',
  defaultEmail: 'sekretariat@gkiviadolorosamalatiulus.or.id',
} as const;

export function buildLetterheadLines(
  profile: Pick<ChurchProfileData, 'synodName' | 'klasisName' | 'churchName' | 'address' | 'email' | 'whatsappSecretariat'>
): string[] {
  const cleanPhone = profile.whatsappSecretariat.replace(/[^0-9]/g, '');
  const formattedPhone = cleanPhone ? `+${cleanPhone}` : '-';
  return [
    profile.synodName.toUpperCase(),
    `(${profile.klasisName.toUpperCase()})`,
    `JEMAAT ${profile.churchName.toUpperCase()}`,
    `Alamat: ${profile.address}`,
    `Telp/WA: ${formattedPhone} | Email: ${profile.email}`,
    '================================================================',
  ];
}

export function formatMemberNumber(sequence: number, year = new Date().getFullYear()): string {
  const safeSeq = Math.max(1, Math.floor(sequence));
  return `GKI-VM/${year}/${String(safeSeq).padStart(4, '0')}`;
}

export function buildDefaultMemberCard(profile: Pick<ChurchProfileData, 'address'>): MemberCardData {
  const today = new Date();
  return {
    memberNumber: formatMemberNumber(1, today.getFullYear()),
    fullName: '',
    familyName: '',
    birthPlaceDate: '',
    gender: 'Laki-laki',
    wilayah: 'Rayon I · KSP 1',
    unsur: 'PKB',
    sacramentStatus: 'Baptis & Sidi',
    address: profile.address,
    issuedDate: today.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
  };
}

export function validateDriveFolderName(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 120) : APP_IDENTITY.driveFolderName;
}
