import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_IDENTITY,
  buildDefaultMemberCard,
  buildLetterheadLines,
  formatMemberNumber,
  validateDriveFolderName,
} from './churchIdentity';
import {
  buildDriveFolderQuery,
  DEFAULT_DRIVE_FOLDER_NAME,
  escapeDriveQueryValue,
  extractDriveFileId,
} from './googleDriveApi';
import {
  getAllWilayahOptions,
  getKspsByRayon,
  WILAYAH_HIERARCHY,
} from '../data/wilayah';
import { INITIAL_PORTAL_STATE } from '../data/initialData';
import {
  buildServiceRequestItem,
  DEFAULT_WHATSAPP_SECRETARIAT,
  LAYANAN_SHEET_HEADERS,
  normalizeWhatsappPhone,
  serviceRequestToSheetRow,
} from './serviceRequestHelpers';

describe('APP_IDENTITY rebrand invariants', () => {
  it('uses GKI Viadolorosa Malatiulus across all identifiers', () => {
    assert.equal(APP_IDENTITY.appTitle, 'GKI Viadolorosa Malatiulus');
    assert.equal(APP_IDENTITY.churchName, 'GKI VIADOLOROSA MALATIULUS');
    assert.equal(APP_IDENTITY.driveFolderName, 'GKI Viadolorosa Malatiulus');
    assert.equal(DEFAULT_DRIVE_FOLDER_NAME, 'GKI Viadolorosa Malatiulus');
    assert.ok(APP_IDENTITY.storagePrefix.includes('viadolorosa_malatiulus'));
    assert.ok(APP_IDENTITY.androidPackageId.includes('viadolorosamalatiulus'));

    const serialized = JSON.stringify(APP_IDENTITY).toLowerCase();
    assert.equal(serialized.includes('database gki viadolorosa malatiulus'), false);
    assert.equal(serialized.includes('efata'), false);
    assert.equal(serialized.includes('malanu'), false);
  });
});

describe('GKI Viadolorosa Malatiulus territory structure (4 Rayon, 9 KSP)', () => {
  it('defines exactly 4 Rayons and 9 KSPs with exact mapping', () => {
    assert.equal(WILAYAH_HIERARCHY.length, 4);
    assert.deepEqual(
      WILAYAH_HIERARCHY.map((r) => r.name),
      ['Rayon I', 'Rayon II', 'Rayon III', 'Rayon IV']
    );
    assert.deepEqual(getKspsByRayon('Rayon I'), ['KSP 1', 'KSP 2']);
    assert.deepEqual(getKspsByRayon('Rayon II'), ['KSP 1', 'KSP 2']);
    assert.deepEqual(getKspsByRayon('Rayon III'), ['KSP 1', 'KSP 2']);
    assert.deepEqual(getKspsByRayon('Rayon IV'), ['KSP 1', 'KSP 2', 'KSP 3']);
    assert.deepEqual(getKspsByRayon('Rayon Tidak Ada'), []);

    const allOptions = getAllWilayahOptions();
    assert.equal(allOptions.length, 9);
    assert.equal(allOptions.includes('Rayon IV · KSP 3'), true);
    assert.equal(allOptions.includes('Rayon I · KSP 3'), false);
  });

  it('keeps initial portal state clean of Efata Malanu Sektor defaults', () => {
    const legacyTerms = [
      'efata',
      'malanu',
      'hermon',
      'sinai',
      'siloam',
      'genesaret',
      'zaitun',
      'kalvari',
      'galilea',
      'sion',
    ];
    const serialized = JSON.stringify(INITIAL_PORTAL_STATE).toLowerCase();
    for (const term of legacyTerms) {
      assert.equal(serialized.includes(term), false, `Found legacy term "${term}" in INITIAL_PORTAL_STATE`);
    }

    assert.equal(INITIAL_PORTAL_STATE.statistics.rayonStats.length, 4);
    for (const sch of INITIAL_PORTAL_STATE.schedules) {
      assert.equal(sch.sektor, undefined);
      if (sch.rayon && sch.ksp) {
        assert.ok(
          getKspsByRayon(sch.rayon).includes(sch.ksp),
          `Invalid KSP "${sch.ksp}" for "${sch.rayon}"`
        );
      }
    }
  });
});

describe('churchIdentity pure helpers', () => {
  it('formats member numbers with GKI-VM prefix and zero padding', () => {
    assert.equal(formatMemberNumber(1, 2026), 'GKI-VM/2026/0001');
    assert.equal(formatMemberNumber(42, 2026), 'GKI-VM/2026/0042');
    assert.equal(formatMemberNumber(0, 2026), 'GKI-VM/2026/0001');
    assert.equal(formatMemberNumber(-5, 2025), 'GKI-VM/2025/0001');
  });

  it('builds official letterhead lines with clean phone formatting', () => {
    const lines = buildLetterheadLines({
      synodName: 'Gereja Kristen Injili di Tanah Papua',
      klasisName: 'Klasis Sorong',
      churchName: 'GKI Viadolorosa Malatiulus',
      address: 'Malatiulus, Kota Sorong, Papua Barat Daya',
      email: 'sekretariat@gkiviadolorosamalatiulus.or.id',
      whatsappSecretariat: '+62 812-4800-1956',
    });

    assert.equal(lines[0], 'GEREJA KRISTEN INJILI DI TANAH PAPUA');
    assert.equal(lines[1], '(KLASIS SORONG)');
    assert.equal(lines[2], 'JEMAAT GKI VIADOLOROSA MALATIULUS');
    assert.ok(lines[3].includes('Malatiulus, Kota Sorong'));
    assert.ok(lines[4].includes('+6281248001956'));
    assert.ok(lines[4].includes('sekretariat@gkiviadolorosamalatiulus.or.id'));
  });

  it('builds default member card using profile address', () => {
    const card = buildDefaultMemberCard({ address: 'Jl. Malatiulus No. 1, Sorong' });
    assert.equal(card.address, 'Jl. Malatiulus No. 1, Sorong');
    assert.match(card.memberNumber, /^GKI-VM\/\d{4}\/0001$/);
    assert.equal(card.sacramentStatus, 'Baptis & Sidi');
    assert.equal(card.wilayah, 'Rayon I · KSP 1');
  });

  it('validates and trims Drive folder names with fallback default', () => {
    assert.equal(validateDriveFolderName('   '), APP_IDENTITY.driveFolderName);
    assert.equal(validateDriveFolderName('  Folder Gereja  '), 'Folder Gereja');
    assert.equal(validateDriveFolderName('a'.repeat(150)).length, 120);
  });
});

describe('googleDriveApi pure query helpers', () => {
  it('escapes single quotes and backslashes for Drive query syntax', () => {
    assert.equal(escapeDriveQueryValue("O'Connor\\Docs"), "O\\'Connor\\\\Docs");
  });

  it('builds non-trashed folder lookup query', () => {
    const q = buildDriveFolderQuery("GKI Viadolorosa's Folder");
    assert.equal(
      q,
      "mimeType = 'application/vnd.google-apps.folder' and name = 'GKI Viadolorosa\\'s Folder' and trashed = false"
    );
  });

  it('extracts Drive file and folder IDs from URLs and raw IDs', () => {
    assert.equal(
      extractDriveFileId('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrSt'),
      '1AbCdEfGhIjKlMnOpQrSt'
    );
    assert.equal(
      extractDriveFileId('https://drive.google.com/file/d/1XyZaBcDeFgHiJkLmNoPq/view?usp=sharing'),
      '1XyZaBcDeFgHiJkLmNoPq'
    );
    assert.equal(
      extractDriveFileId('https://drive.google.com/open?id=1234567890abcdef'),
      '1234567890abcdef'
    );
    assert.equal(extractDriveFileId('1234567890abcdef'), '1234567890abcdef');
    assert.equal(extractDriveFileId('short'), '');
    assert.equal(extractDriveFileId('   '), '');
  });
});

describe('serviceRequestHelpers and secretariat WhatsApp defaults', () => {
  it('uses +6282355337793 as default secretariat WhatsApp', () => {
    assert.equal(DEFAULT_WHATSAPP_SECRETARIAT, '6282355337793');
    assert.equal(INITIAL_PORTAL_STATE.profile.whatsappSecretariat, '6282355337793');
    assert.equal(normalizeWhatsappPhone('+62 823-5533-7793'), '6282355337793');
    assert.equal(normalizeWhatsappPhone('082355337793'), '6282355337793');
    assert.equal(normalizeWhatsappPhone('   '), '6282355337793');
  });

  it('builds structured ServiceRequestItem and Google Sheets row', () => {
    const fixedDate = new Date('2026-12-26T10:15:00+09:00');
    const item = buildServiceRequestItem(
      {
        category: 'sakit',
        applicantName: 'Ibu Marta Kambuaya',
        contactPhone: '081248009999',
        wilayah: 'Rayon IV · KSP 3',
        careLocation: 'RSUD Sele Be Solu Ruang Anggrek',
        details: 'Mohon dukungan doa pemulihan pasca operasi.',
      },
      fixedDate
    );

    assert.equal(item.category, 'sakit');
    assert.equal(item.categoryLabel, 'Laporan Jemaat Sakit');
    assert.equal(item.careLocation, 'RSUD Sele Be Solu Ruang Anggrek');
    assert.equal(item.serviceType, undefined);
    assert.equal(item.status, 'Baru');

    const row = serviceRequestToSheetRow(item);
    assert.equal(row.length, LAYANAN_SHEET_HEADERS.length);
    assert.equal(row[2], 'Laporan Jemaat Sakit');
    assert.equal(row[4], 'Ibu Marta Kambuaya');
    assert.equal(row[6], 'Rayon IV · KSP 3');
    assert.equal(row[7], 'RSUD Sele Be Solu Ruang Anggrek');
    assert.equal(row[9], 'Baru');
  });
});
