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

import {
  aggregateQuizLeaderboard,
  buildQuizAttemptRecord,
  findRecoverableParticipants,
  formatWitDateKey,
  leaderboardToCsv,
  maskPhoneForDisplay,
  normalizePhoneDigits,
  QUIZ_POINTS_PER_CORRECT,
  QUIZ_SHEET_HEADERS,
  quizAttemptToSheetRow,
} from './quizLeaderboardHelpers';

describe('quizLeaderboardHelpers scoring, period evaluation, and export', () => {
  it('computes points, consecutive streak increment, and reset on wrong answer', () => {
    const p = {
      participantId: 'jmt-paulus-r3',
      fullName: 'Paulus Wenda',
      wilayah: 'Rayon III · KSP 2',
      phone: '081248112233',
    };

    const a1 = buildQuizAttemptRecord(
      { participant: p, question: 'Q1', bibleReference: 'Yohanes 3:16', isCorrect: true },
      [],
      new Date('2026-10-02T10:00:00+09:00')
    );
    assert.equal(a1.dateKey, '2026-10-02');
    assert.equal(a1.pointsEarned, QUIZ_POINTS_PER_CORRECT);
    assert.equal(a1.totalScoreAfter, 10);
    assert.equal(a1.streakAfter, 1);

    const a2 = buildQuizAttemptRecord(
      { participant: p, question: 'Q2', bibleReference: 'Mazmur 23:1', isCorrect: true },
      [a1],
      new Date('2026-10-03T10:00:00+09:00')
    );
    assert.equal(a2.totalScoreAfter, 20);
    assert.equal(a2.streakAfter, 2);

    const a3 = buildQuizAttemptRecord(
      { participant: p, question: 'Q3', bibleReference: 'Roma 8:28', isCorrect: false },
      [a1, a2],
      new Date('2026-10-04T10:00:00+09:00')
    );
    assert.equal(a3.pointsEarned, 0);
    assert.equal(a3.totalScoreAfter, 20);
    assert.equal(a3.streakAfter, 0);

    const sheetRow = quizAttemptToSheetRow(a2);
    assert.equal(sheetRow.length, QUIZ_SHEET_HEADERS.length);
    assert.equal(sheetRow[4], 'Paulus Wenda');
    assert.equal(sheetRow[8], 'Benar');
    assert.equal(sheetRow[10], 20);
    assert.equal(sheetRow[11], 2);
  });

  it('aggregates leaderboard accurately across HUT GKI (Oktober) vs Tutup Tahun (Desember) windows', () => {
    const attempts = [
      // October (HUT GKI) - Maria gets 2 correct (20 pts, streak 2); Lukas gets 1 correct (10 pts)
      buildQuizAttemptRecord(
        {
          participant: { participantId: 'jmt-maria', fullName: 'Maria', wilayah: 'Rayon I · KSP 1' },
          question: 'Q1',
          bibleReference: 'Ref 1',
          isCorrect: true,
        },
        [],
        new Date('2026-10-05T08:00:00+09:00')
      ),
      buildQuizAttemptRecord(
        {
          participant: { participantId: 'jmt-maria', fullName: 'Maria', wilayah: 'Rayon I · KSP 1' },
          question: 'Q2',
          bibleReference: 'Ref 2',
          isCorrect: true,
        },
        [],
        new Date('2026-10-06T08:00:00+09:00')
      ),
      buildQuizAttemptRecord(
        {
          participant: { participantId: 'jmt-lukas', fullName: 'Lukas', wilayah: 'Rayon II · KSP 1' },
          question: 'Q1',
          bibleReference: 'Ref 1',
          isCorrect: true,
        },
        [],
        new Date('2026-10-10T08:00:00+09:00')
      ),
      // December (Tutup Tahun) - Lukas gets 3 correct (30 pts, streak 3)
      buildQuizAttemptRecord(
        {
          participant: { participantId: 'jmt-lukas', fullName: 'Lukas', wilayah: 'Rayon II · KSP 1' },
          question: 'Q3',
          bibleReference: 'Ref 3',
          isCorrect: true,
        },
        [],
        new Date('2026-12-01T09:00:00+09:00')
      ),
      buildQuizAttemptRecord(
        {
          participant: { participantId: 'jmt-lukas', fullName: 'Lukas', wilayah: 'Rayon II · KSP 1' },
          question: 'Q4',
          bibleReference: 'Ref 4',
          isCorrect: true,
        },
        [],
        new Date('2026-12-02T09:00:00+09:00')
      ),
      buildQuizAttemptRecord(
        {
          participant: { participantId: 'jmt-lukas', fullName: 'Lukas', wilayah: 'Rayon II · KSP 1' },
          question: 'Q5',
          bibleReference: 'Ref 5',
          isCorrect: true,
        },
        [],
        new Date('2026-12-03T09:00:00+09:00')
      ),
    ];

    const octRanking = aggregateQuizLeaderboard(attempts, {
      startDate: '2026-10-01',
      endDate: '2026-10-31',
      sortBy: 'score',
    });
    assert.equal(octRanking.length, 2);
    assert.equal(octRanking[0].fullName, 'Maria');
    assert.equal(octRanking[0].totalScore, 20);
    assert.equal(octRanking[0].bestStreak, 2);

    const decRanking = aggregateQuizLeaderboard(attempts, {
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      sortBy: 'bestStreak',
    });
    assert.equal(decRanking.length, 1);
    assert.equal(decRanking[0].fullName, 'Lukas');
    assert.equal(decRanking[0].totalScore, 30);
    assert.equal(decRanking[0].bestStreak, 3);

    const csv = leaderboardToCsv(
      [
        {
          ...decRanking[0],
          fullName: '=SUM(A1:A2)',
        },
      ],
      'Desember 2026'
    );
    assert.ok(csv.includes("'=SUM(A1:A2)"));
    assert.equal(formatWitDateKey(new Date('2026-12-26T20:00:00Z')), '2026-12-27');
  });

  it('finds and restores old phone participants via WhatsApp number, partial name, or KSP with masked phone privacy', () => {
    assert.equal(normalizePhoneDigits('+62 812-4811-2233'), '081248112233');
    assert.equal(maskPhoneForDisplay('+6281248112233'), '0812••••2233');

    const attempts = [
      buildQuizAttemptRecord(
        {
          participant: {
            participantId: 'jmt-ibu-marta-kambuaya-rayon-iv-ksp-3',
            fullName: 'Ibu Marta Kambuaya',
            wilayah: 'Rayon IV · KSP 3',
            phone: '+62 812-4800-9999',
          },
          question: 'Q1',
          bibleReference: 'Mazmur 23:1',
          isCorrect: true,
        },
        [],
        new Date('2026-12-20T09:00:00+09:00')
      ),
      buildQuizAttemptRecord(
        {
          participant: {
            participantId: 'jmt-bpk-paulus-wenda-rayon-iii-ksp-2',
            fullName: 'Bapak Paulus Wenda',
            wilayah: 'Rayon III · KSP 2',
            phone: '081248112233',
          },
          question: 'Q1',
          bibleReference: 'Yohanes 3:16',
          isCorrect: true,
        },
        [],
        new Date('2026-12-21T09:00:00+09:00')
      ),
    ];

    const byPhone = findRecoverableParticipants(attempts, { query: '081248009999' });
    assert.equal(byPhone.length, 1);
    assert.equal(byPhone[0].fullName, 'Ibu Marta Kambuaya');
    assert.equal(byPhone[0].maskedPhone, '0812••••9999');

    const byLastFour = findRecoverableParticipants(attempts, { query: '2233' });
    assert.equal(byLastFour.length, 1);
    assert.equal(byLastFour[0].fullName, 'Bapak Paulus Wenda');

    const byPartialName = findRecoverableParticipants(attempts, {
      query: 'marta',
      wilayahFilter: 'Rayon IV · KSP 3',
    });
    assert.equal(byPartialName.length, 1);
    assert.equal(byPartialName[0].totalScore, 10);
  });
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  STAGING_RETENTION_DAYS,
  assertSafeSubpath,
  buildBirthdayWhatsappText,
  buildScheduleWhatsappText,
  extractYoutubeVideoId,
  getStagingExpiryInfo,
  getUpcomingChurchEvent,
  sanitizeFilename,
  sanitizeFolderName,
} from './mediaStorageHelpers';
import { ServerMediaManager } from '../../serverMediaManager';

describe('mediaStorageHelpers & bonus shortcuts', () => {
  it('sanitizes folder names, filenames, and blocks directory traversal attempts', () => {
    assert.equal(
      sanitizeFolderName('Natal Jemaat GKI Viadolorosa 28-12-2026'),
      'Natal Jemaat GKI Viadolorosa 28-12-2026'
    );
    assert.equal(sanitizeFolderName('../etc/passwd'), 'etc passwd');
    assert.equal(sanitizeFolderName('..'), '');
    assert.equal(sanitizeFilename('../../evil photo (1).JPG'), 'evil-photo-1.jpg');

    const base = '/tmp/galeri-root';
    assert.equal(
      assertSafeSubpath(base, 'Natal 2026', 'upload'),
      path.resolve(base, 'Natal 2026', 'upload')
    );
    assert.throws(() => assertSafeSubpath(base, '../outside'));
    assert.throws(() => assertSafeSubpath(base, 'a/b'));
  });

  it('computes 180-day expiry countdown and 7-day warning accurately', () => {
    const now = Date.UTC(2026, 11, 28);
    const dayMs = 24 * 60 * 60 * 1000;

    const fresh = getStagingExpiryInfo(now - 10 * dayMs, now, STAGING_RETENTION_DAYS);
    assert.equal(fresh.isExpired, false);
    assert.equal(fresh.isWarning, false);
    assert.equal(fresh.daysLeft, 170);

    const warning = getStagingExpiryInfo(now - 175 * dayMs, now, STAGING_RETENTION_DAYS);
    assert.equal(warning.isExpired, false);
    assert.equal(warning.isWarning, true);
    assert.equal(warning.daysLeft, 5);

    const expired = getStagingExpiryInfo(now - 181 * dayMs, now, STAGING_RETENTION_DAYS);
    assert.equal(expired.isExpired, true);
    assert.equal(expired.daysLeft, 0);
  });

  it('extracts YouTube IDs, computes upcoming church feasts, and builds WhatsApp share text', () => {
    assert.equal(extractYoutubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(extractYoutubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=12'), 'dQw4w9WgXcQ');
    assert.equal(extractYoutubeVideoId('https://example.com/not-yt'), '');

    const feast = getUpcomingChurchEvent(new Date('2026-12-20T09:00:00+09:00'));
    assert.ok(feast.title.includes('Natal Yesus Kristus 2026'));
    assert.equal(feast.daysLeft, 5);

    const bdayMsg = buildBirthdayWhatsappText({
      id: 'b1',
      name: 'Bapak Y. Wambrauw',
      type: 'HUT Kelahiran',
      dateLabel: '28 Desember',
      wilayah: 'Rayon I · KSP 1',
    });
    assert.ok(bdayMsg.includes('Bapak Y. Wambrauw'));
    assert.ok(bdayMsg.includes('Bilangan 6:24-25'));

    const schMsg = buildScheduleWhatsappText(INITIAL_PORTAL_STATE.schedules[0]);
    assert.ok(schMsg.includes('GKI VIADOLOROSA MALATIULUS'));
    assert.ok(schMsg.includes(INITIAL_PORTAL_STATE.schedules[0].title));
  });
});

describe('ServerMediaManager folder isolation, 6-month semua foto cleanup & upload permanence', () => {
  it('deletes expired semua foto files (>=180 days) while keeping upload/ permanent forever', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'viadolorosa-media-test-'));
    try {
      const mgr = new ServerMediaManager(tmpDir);

      // Multimedia user auth works with signed HMAC token (including case-insensitive username)
      const badAuth = mgr.authenticateAdmin('multimedia', 'salah');
      assert.equal(badAuth, null);
      const auth = mgr.authenticateAdmin('Multimedia', 'viadolorosa-multimedia');
      assert.ok(auth);
      assert.equal(auth.user.username, 'multimedia');
      assert.equal(auth.user.role, 'multimedia');
      assert.equal(mgr.verifyToken(auth.token)?.role, 'multimedia');
      assert.equal(mgr.verifyToken(''), null);
      assert.equal(mgr.verifyToken(`${auth.token}tampered`), null);

      // Password update syncs immediately with server auth
      mgr.updateAdminPasswords({ multimedia: 'baru-multimedia-2026' });
      assert.equal(mgr.authenticateAdmin('multimedia', 'viadolorosa-multimedia'), null);
      assert.ok(mgr.authenticateAdmin('  MULTIMEDIA  ', 'baru-multimedia-2026'));
      mgr.updateAdminPasswords({ multimedia: 'viadolorosa-multimedia' });

      // Create activity folder (Natal Jemaat GKI Viadolorosa 28-12-2026) -> semua foto & upload
      const folderName = 'Natal Jemaat GKI Viadolorosa 28-12-2026';
      mgr.ensureActivityFolder({
        folderName,
        category: 'Hari Raya Gerejawi',
        dateLabel: '28 Desember 2026',
      });

      const stagingDir = path.join(mgr.galeriDir, folderName, 'semua foto');
      const uploadDir = path.join(mgr.galeriDir, folderName, 'upload');
      assert.equal(fs.existsSync(stagingDir), true);
      assert.equal(fs.existsSync(uploadDir), true);

      // Write 3 staging files: 1 selected to publish, 1 fresh unused, 1 expired unused (>180 days)
      const selectedFile = path.join(stagingDir, 'terpilih.jpg');
      const freshFile = path.join(stagingDir, 'baru-sisa.jpg');
      const expiredFile = path.join(stagingDir, 'lama-sisa.jpg');
      fs.writeFileSync(selectedFile, Buffer.from('selected-photo-bytes'));
      fs.writeFileSync(freshFile, Buffer.from('fresh-photo-bytes'));
      fs.writeFileSync(expiredFile, Buffer.from('expired-photo-bytes'));

      // Publish selectedFile into upload/
      const pubRes = mgr.publishFromStaging({
        folderName,
        filenames: ['terpilih.jpg'],
        title: 'Malam Natal 2026',
        caption: 'Paduan suara malam Natal',
      });
      assert.equal(pubRes.movedCount, 1);
      assert.equal(fs.existsSync(selectedFile), false);
      const uploadedPath = path.join(uploadDir, 'terpilih.jpg');
      assert.equal(fs.existsSync(uploadedPath), true);

      // Backdate BOTH expiredFile (semua foto) AND uploadedPath (upload) to 200 days ago
      const nowMs = Date.now();
      const oldTime = new Date(nowMs - 200 * 24 * 60 * 60 * 1000);
      fs.utimesSync(expiredFile, oldTime, oldTime);
      fs.utimesSync(uploadedPath, oldTime, oldTime);

      // Run 6-month cleanup
      const cleanup = mgr.runStagingCleanup('manual', nowMs, 180);
      assert.equal(cleanup.deletedFiles, 1);
      assert.equal(fs.existsSync(expiredFile), false, 'Expired file in semua foto must be deleted');
      assert.equal(fs.existsSync(freshFile), true, 'Fresh file in semua foto must remain');
      assert.equal(
        fs.existsSync(uploadedPath),
        true,
        'Published file in upload/ MUST remain permanently regardless of age'
      );

      // Sermon audio catalog test
      const dummyAudio = path.join(mgr.audioDir, 'khotbah-minggu.mp3');
      fs.writeFileSync(dummyAudio, Buffer.from('ID3-dummy-mp3-data'));
      const sermon = mgr.addUploadedSermon({
        title: 'Kasih Kristus',
        category: 'Khotbah Minggu',
        preacher: 'Pdt. Y. Rumere',
        dateLabel: 'Minggu, 28 Desember 2026',
        scripture: 'Yohanes 3:16',
        durationSeconds: 1800,
        description: 'Khotbah Minggu Adven',
        keyPoints: ['Kasih Allah nyata'],
        filename: 'khotbah-minggu.mp3',
        sizeBytes: 18,
      });
      assert.equal(mgr.listSermons().length, 1);
      assert.equal(mgr.deleteSermon(sermon.id), true);
      assert.equal(mgr.listSermons().length, 0);
      assert.equal(fs.existsSync(dummyAudio), false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});



