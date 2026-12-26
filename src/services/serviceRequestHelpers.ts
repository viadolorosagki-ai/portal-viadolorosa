import {
  ServiceRequestCategory,
  ServiceRequestItem,
} from '../types';

export const DEFAULT_WHATSAPP_SECRETARIAT = '6282355337793';

export const LAYANAN_SHEET_HEADERS = [
  'ID',
  'Waktu Kirim',
  'Kategori Layanan',
  'Jenis Sakramen',
  'Nama Pemohon',
  'No. HP/WA',
  'Wilayah (Rayon/KSP)',
  'Lokasi Perawatan / RS',
  'Isi Permohonan / Catatan',
  'Status',
] as const;

export function normalizeWhatsappPhone(
  rawPhone: string | undefined,
  fallback = DEFAULT_WHATSAPP_SECRETARIAT
): string {
  const trimmed = (rawPhone || '').trim();
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (!digits) return fallback;
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  return digits;
}

export function getServiceCategoryLabel(category: ServiceRequestCategory): string {
  if (category === 'doa') return 'Pengajuan Pokok Doa';
  if (category === 'sakit') return 'Laporan Jemaat Sakit';
  return 'Pendaftaran Sakramen / Pelayanan';
}

export interface ServiceRequestDraft {
  category: ServiceRequestCategory;
  serviceType?: string;
  applicantName: string;
  contactPhone: string;
  wilayah: string;
  careLocation?: string;
  details: string;
}

export function buildServiceRequestItem(
  draft: ServiceRequestDraft,
  now = new Date()
): ServiceRequestItem {
  const category = draft.category;
  const createdAt = now.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return {
    id: `srv-${now.getTime()}`,
    createdAt,
    category,
    categoryLabel: getServiceCategoryLabel(category),
    serviceType: category === 'sakramen' ? (draft.serviceType || '').trim().slice(0, 80) : undefined,
    applicantName: draft.applicantName.trim().slice(0, 120),
    contactPhone: draft.contactPhone.trim().slice(0, 40),
    wilayah: (draft.wilayah || 'Rayon I · KSP 1').trim().slice(0, 80),
    careLocation: category === 'sakit' ? (draft.careLocation || '').trim().slice(0, 180) : undefined,
    details: draft.details.trim().slice(0, 2000),
    status: 'Baru',
  };
}

export function serviceRequestToSheetRow(item: ServiceRequestItem): string[] {
  return [
    item.id,
    item.createdAt,
    item.categoryLabel,
    item.serviceType || '-',
    item.applicantName,
    item.contactPhone,
    item.wilayah,
    item.careLocation || '-',
    item.details,
    item.status,
  ];
}
