import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  IdCard,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { ChurchProfileData, MemberCardData, UnsurType } from '../types';
import { ChurchEmblem } from './ChurchVisuals';
import {
  buildDefaultMemberCard,
  buildLetterheadLines,
  formatMemberNumber,
} from '../services/churchIdentity';
import { getAllWilayahOptions } from '../data/wilayah';

interface ChurchIdentityDocsProps {
  profile: ChurchProfileData;
}

export const ChurchIdentityDocs: React.FC<ChurchIdentityDocsProps> = ({ profile }) => {
  const [subTab, setSubTab] = useState<'kop' | 'kartu'>('kartu');

  // Kop Surat states
  const [letterNumber, setLetterNumber] = useState('001/MJ-GKI-VM/XII/2026');
  const [letterSubject, setLetterSubject] = useState('Surat Keterangan Anggota Jemaat');
  const [letterRecipient, setLetterRecipient] = useState('Bapak / Ibu / Saudara(i)');
  const [letterBody, setLetterBody] = useState(
    'Majelis Jemaat GKI Viadolorosa Malatiulus dengan ini menerangkan bahwa nama tersebut merupakan warga jemaat aktif yang terdaftar dalam database jemaat GKI Viadolorosa Malatiulus, Klasis Sorong.'
  );
  const [kopCopied, setKopCopied] = useState(false);

  // Kartu Anggota states
  const [card, setCard] = useState<MemberCardData>(() => buildDefaultMemberCard(profile));
  const [seq, setSeq] = useState(1);
  const [cardCopied, setCardCopied] = useState(false);

  const letterheadLines = buildLetterheadLines(profile);

  const fullLetterText = [
    ...letterheadLines,
    '',
    `Nomor   : ${letterNumber}`,
    `Lampiran: -`,
    `Perihal : ${letterSubject}`,
    '',
    `Kepada Yth.`,
    `${letterRecipient}`,
    `di Tempat`,
    '',
    'Salam sejahtera dalam kasih Tuhan Yesus Kristus,',
    '',
    letterBody,
    '',
    'Demikian surat ini dibuat untuk dipergunakan sebagaimana mestinya. Tuhan Yesus memberkati.',
    '',
    `Sorong, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`,
    `Majelis Jemaat ${profile.churchName}`,
    '',
    '( Ketua / Sekretaris Jemaat )',
  ].join('\n');

  const fullCardText = [
    ...letterheadLines,
    'KARTU ANGGOTA JEMAAT',
    `No. Anggota      : ${card.memberNumber}`,
    `Nama Lengkap     : ${card.fullName || '-'}`,
    `Keluarga / KK    : ${card.familyName || '-'}`,
    `Tempat/Tgl Lahir : ${card.birthPlaceDate || '-'}`,
    `Jenis Kelamin    : ${card.gender}`,
    `Wilayah          : ${card.wilayah}`,
    `Unsur Pelayanan  : ${card.unsur}`,
    `Status Sakramen  : ${card.sacramentStatus}`,
    `Alamat           : ${card.address}`,
    `Diterbitkan      : ${card.issuedDate}`,
  ].join('\n');

  const downloadTxt = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleCopy = async (text: string, type: 'kop' | 'kartu') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'kop') {
        setKopCopied(true);
        setTimeout(() => setKopCopied(false), 2000);
      } else {
        setCardCopied(true);
        setTimeout(() => setCardCopied(false), 2000);
      }
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleNextMemberNumber = () => {
    const next = seq + 1;
    setSeq(next);
    setCard((prev) => ({
      ...prev,
      memberNumber: formatMemberNumber(next, new Date().getFullYear()),
    }));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab('kartu')}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
            subTab === 'kartu'
              ? 'bg-[#C2410C] text-white dark:bg-[#D4AF37] dark:text-[#0B1120]'
              : 'bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
          }`}
        >
          <IdCard className="w-4 h-4" />
          <span>Kartu Anggota Jemaat</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('kop')}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
            subTab === 'kop'
              ? 'bg-[#C2410C] text-white dark:bg-[#D4AF37] dark:text-[#0B1120]'
              : 'bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Kop Surat Resmi</span>
        </button>
      </div>

      {subTab === 'kartu' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Form */}
          <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#C2410C] dark:text-white">
                Data Kartu Anggota Jemaat
              </h3>
              <button
                type="button"
                onClick={handleNextMemberNumber}
                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>No. Baru</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="mc-number" className="block text-xs font-semibold mb-1">
                  Nomor Anggota
                </label>
                <input
                  id="mc-number"
                  type="text"
                  value={card.memberNumber}
                  onChange={(e) => setCard((p) => ({ ...p, memberNumber: e.target.value }))}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-mono-num"
                />
              </div>

              <div>
                <label htmlFor="mc-name" className="block text-xs font-semibold mb-1">
                  Nama Lengkap
                </label>
                <input
                  id="mc-name"
                  type="text"
                  value={card.fullName}
                  onChange={(e) => setCard((p) => ({ ...p, fullName: e.target.value }))}
                  placeholder="Contoh: Yohanes Kambuaya"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>

              <div>
                <label htmlFor="mc-family" className="block text-xs font-semibold mb-1">
                  Nama Keluarga / KK
                </label>
                <input
                  id="mc-family"
                  type="text"
                  value={card.familyName}
                  onChange={(e) => setCard((p) => ({ ...p, familyName: e.target.value }))}
                  placeholder="Kel. Kambuaya"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>

              <div>
                <label htmlFor="mc-birth" className="block text-xs font-semibold mb-1">
                  Tempat / Tanggal Lahir
                </label>
                <input
                  id="mc-birth"
                  type="text"
                  value={card.birthPlaceDate}
                  onChange={(e) => setCard((p) => ({ ...p, birthPlaceDate: e.target.value }))}
                  placeholder="Sorong, 14 Mei 1990"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>

              <div>
                <label htmlFor="mc-gender" className="block text-xs font-semibold mb-1">
                  Jenis Kelamin
                </label>
                <select
                  id="mc-gender"
                  value={card.gender}
                  onChange={(e) =>
                    setCard((p) => ({ ...p, gender: e.target.value as 'Laki-laki' | 'Perempuan' }))
                  }
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <option value="Laki-laki">Laki-laki</option>
                  <option value="Perempuan">Perempuan</option>
                </select>
              </div>

              <div>
                <label htmlFor="mc-unsur" className="block text-xs font-semibold mb-1">
                  Unsur Pelayanan
                </label>
                <select
                  id="mc-unsur"
                  value={card.unsur}
                  onChange={(e) => setCard((p) => ({ ...p, unsur: e.target.value as UnsurType }))}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                >
                  {(['PKB', 'PW', 'PAM', 'PAR', 'Lansia'] as UnsurType[]).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="mc-wilayah" className="block text-xs font-semibold mb-1">
                  Wilayah (Rayon / KSP)
                </label>
                <select
                  id="mc-wilayah"
                  value={card.wilayah}
                  onChange={(e) => setCard((p) => ({ ...p, wilayah: e.target.value }))}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                >
                  {getAllWilayahOptions().map((val) => (
                    <option key={val} value={val}>
                      {val}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="mc-status" className="block text-xs font-semibold mb-1">
                  Status Sakramen
                </label>
                <select
                  id="mc-status"
                  value={card.sacramentStatus}
                  onChange={(e) =>
                    setCard((p) => ({
                      ...p,
                      sacramentStatus: e.target.value as MemberCardData['sacramentStatus'],
                    }))
                  }
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <option value="Baptis & Sidi">Baptis & Sidi</option>
                  <option value="Baptis Anak">Baptis Anak</option>
                  <option value="Simpatisan">Simpatisan</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="mc-addr" className="block text-xs font-semibold mb-1">
                Alamat Domisili
              </label>
              <input
                id="mc-addr"
                type="text"
                value={card.address}
                onChange={(e) => setCard((p) => ({ ...p, address: e.target.value }))}
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full min-h-[40px] px-3.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak / Simpan PDF</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadTxt(
                      `Kartu_Anggota_${(card.fullName || 'Jemaat').replace(/[^a-zA-Z0-9]+/g, '_')}_GKI_Viadolorosa_Malatiulus.txt`,
                      fullCardText
                    )
                  }
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh .TXT</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(fullCardText, 'kartu')}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {cardCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{cardCopied ? 'Tersalin' : 'Salin Data'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Live Member Card Preview */}
          <div className="lg:col-span-6 space-y-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Pratinjau Kartu Anggota Resmi
            </p>
            <div
              data-testid="member-card-preview"
              className="rounded-2xl overflow-hidden shadow-lg border-2 border-[#D4AF37] bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white"
            >
              {/* Card Header */}
              <div className="bg-gradient-to-r from-[#C2410C] via-[#9A3412] to-[#7C2D12] px-5 py-4 text-white flex items-center gap-3.5">
                <ChurchEmblem logoUrl={profile.logoDriveUrl} size="md" />
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold tracking-widest uppercase text-[#FDE68A] truncate">
                    {profile.synodName}
                  </p>
                  <p className="font-display text-sm sm:text-base font-bold leading-tight">
                    {profile.churchName}
                  </p>
                  <p className="text-[11px] text-orange-100/90">
                    {profile.klasisName} · KARTU ANGGOTA JEMAAT
                  </p>
                </div>
              </div>

              {/* Card Body */}
              <div className="p-5 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Nama Lengkap
                    </p>
                    <p className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      {card.fullName.trim() || 'Nama Warga Jemaat'}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      {card.familyName.trim() || 'Keluarga / KK'} · {card.gender}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      No. Anggota
                    </p>
                    <p className="font-mono-num text-xs font-bold text-[#C2410C] dark:text-[#E5A93C]">
                      {card.memberNumber}
                    </p>
                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {card.sacramentStatus}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-[11px]">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Tempat / Tgl Lahir</p>
                    <p className="font-semibold">{card.birthPlaceDate || '-'}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Unsur Pelayanan</p>
                    <p className="font-semibold">{card.unsur}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-slate-500 dark:text-slate-400">Wilayah Pelayanan</p>
                    <p className="font-semibold">{card.wilayah}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-slate-500 dark:text-slate-400">Alamat</p>
                    <p className="font-medium">{card.address}</p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                  <span>Diterbitkan: {card.issuedDate}</span>
                  <span className="font-semibold text-[#C2410C] dark:text-[#E5A93C]">
                    Database {profile.churchName}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Kop Surat Form */}
          <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-5 space-y-3.5">
            <h3 className="font-display text-base font-bold text-[#C2410C] dark:text-white">
              Pengaturan Kop Surat Resmi
            </h3>

            <div>
              <label htmlFor="kop-no" className="block text-xs font-semibold mb-1">
                Nomor Surat
              </label>
              <input
                id="kop-no"
                type="text"
                value={letterNumber}
                onChange={(e) => setLetterNumber(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-mono-num"
              />
            </div>

            <div>
              <label htmlFor="kop-subj" className="block text-xs font-semibold mb-1">
                Perihal
              </label>
              <input
                id="kop-subj"
                type="text"
                value={letterSubject}
                onChange={(e) => setLetterSubject(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>

            <div>
              <label htmlFor="kop-rec" className="block text-xs font-semibold mb-1">
                Tujuan / Kepada Yth.
              </label>
              <input
                id="kop-rec"
                type="text"
                value={letterRecipient}
                onChange={(e) => setLetterRecipient(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>

            <div>
              <label htmlFor="kop-body" className="block text-xs font-semibold mb-1">
                Isi Surat
              </label>
              <textarea
                id="kop-body"
                rows={4}
                value={letterBody}
                onChange={(e) => setLetterBody(e.target.value)}
                className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full min-h-[40px] px-3.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak / Simpan PDF</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadTxt('Kop_Surat_GKI_Viadolorosa_Malatiulus.txt', fullLetterText)
                  }
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh .TXT</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(fullLetterText, 'kop')}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {kopCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{kopCopied ? 'Tersalin' : 'Salin Teks'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Live Letterhead Preview */}
          <div className="lg:col-span-7 rounded-2xl bg-white text-slate-900 border border-slate-300 shadow-sm p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-4 border-b-4 border-double border-slate-900 pb-4">
              <ChurchEmblem logoUrl={profile.logoDriveUrl} size="lg" />
              <div className="text-center flex-1 space-y-0.5">
                <p className="text-[11px] font-bold tracking-wider uppercase text-slate-800">
                  {profile.synodName}
                </p>
                <p className="text-[11px] font-semibold uppercase text-slate-700">
                  ({profile.klasisName})
                </p>
                <h3 className="font-display text-lg sm:text-xl font-bold text-[#C2410C] tracking-tight">
                  JEMAAT {profile.churchName}
                </h3>
                <p className="text-[11px] text-slate-600">
                  {profile.address} · Telp/WA: +{profile.whatsappSecretariat.replace(/[^0-9]/g, '')} ·{' '}
                  {profile.email}
                </p>
              </div>
            </div>

            <div className="text-xs space-y-3 leading-relaxed">
              <div className="grid grid-cols-[80px_1fr] gap-y-0.5">
                <span className="font-semibold">Nomor</span>
                <span>: {letterNumber}</span>
                <span className="font-semibold">Perihal</span>
                <span>: {letterSubject}</span>
              </div>

              <div className="pt-2">
                <p>Kepada Yth.</p>
                <p className="font-semibold">{letterRecipient}</p>
                <p>di Tempat</p>
              </div>

              <p>Salam sejahtera dalam kasih Tuhan Yesus Kristus,</p>
              <p className="whitespace-pre-line">{letterBody}</p>
              <p>
                Demikian surat ini dibuat untuk dipergunakan sebagaimana mestinya. Tuhan Yesus
                memberkati.
              </p>

              <div className="pt-4 text-right">
                <p>
                  Sorong,{' '}
                  {new Date().toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </p>
                <p className="font-semibold mt-0.5">Majelis Jemaat {profile.churchName}</p>
                <p className="mt-10 font-semibold">( Ketua / Sekretaris Jemaat )</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
