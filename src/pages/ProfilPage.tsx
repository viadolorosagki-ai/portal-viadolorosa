import React from 'react';
import { Lock, Mail, MapPin, Phone, Users } from 'lucide-react';
import { ChurchProfileData, PageId } from '../types';
import { ChurchEmblem, MajelisPhoto } from '../components/ChurchVisuals';

interface ProfilPageProps {
  profile: ChurchProfileData;
  onNavigate: (page: PageId) => void;
}

export const ProfilPage: React.FC<ProfilPageProps> = ({
  profile,
  onNavigate,
}) => {
  const embedUrl = `https://www.google.com/maps?q=${encodeURIComponent(
    profile.mapsEmbedQuery
  )}&output=embed`;

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* Identity Header */}
      <section className="rounded-2xl bg-[#C2410C] text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-start sm:items-center gap-4">
          <ChurchEmblem logoUrl={profile.logoDriveUrl} size="lg" />
          <div>
            <p className="text-xs font-medium text-[#E5A93C]">
              {profile.synodName} · {profile.klasisName}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1">
              Profil & Kontak {profile.churchName}
            </h1>
            <p className="text-xs sm:text-sm text-orange-100 mt-1.5 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#E5A93C] shrink-0" />
              <span>{profile.address}</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('admin')}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5 text-[#E5A93C]" />
          <span>Login Majelis / Admin</span>
        </button>
      </section>

      {/* Sejarah Singkat Jemaat */}
      <section className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <h2 className="font-display text-xl font-bold text-[#C2410C] dark:text-white pb-3 border-b border-slate-100 dark:border-slate-800">
          Sejarah Singkat Jemaat
        </h2>
        <div className="space-y-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
          {profile.historyParagraphs.map((p, idx) => (
            <p key={idx}>{p}</p>
          ))}
        </div>
      </section>

      {/* Struktur Majelis Jemaat dengan Foto */}
      <section className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#D4AF37]" />
            <h2 className="font-display text-xl font-bold text-[#C2410C] dark:text-white">
              Struktur Majelis Jemaat
            </h2>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {profile.majelis.length} Pelayan Majelis
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {profile.majelis.map((m) => (
            <article
              key={m.id}
              className="rounded-2xl bg-slate-50/80 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 p-5 flex flex-col items-center text-center gap-3 hover:border-[#C2410C]/40 dark:hover:border-[#D4AF37]/50 transition-colors"
            >
              <MajelisPhoto photoUrl={m.photoUrl} name={m.name} size="lg" />
              <div className="space-y-1">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug">
                  {m.name}
                </h3>
                <p className="text-xs font-medium text-[#C2410C] dark:text-[#E5A93C]">
                  {m.position}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Peta Lokasi & Kontak Sekretariat */}
      <section className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-5 p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <h2 className="font-display text-xl font-bold text-[#C2410C] dark:text-white">
              Lokasi Gedung Gereja & Sekretariat
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">{profile.address}</p>

            <div className="pt-2 space-y-2 text-sm text-slate-700 dark:text-slate-200">
              <p className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-[#D4AF37]" />
                <span className="font-mono-num">+{profile.whatsappSecretariat}</span>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#D4AF37]" />
                <span>{profile.email}</span>
              </p>
            </div>
          </div>

          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              profile.mapsEmbedQuery
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold flex items-center justify-center transition-colors"
          >
            Buka di Aplikasi Google Maps
          </a>
        </div>

        <div className="lg:col-span-7 min-h-[280px] bg-slate-100 dark:bg-slate-800">
          <iframe
            title="Peta Lokasi Gedung Gereja GKI Viadolorosa Malatiulus"
            src={embedUrl}
            className="w-full h-full min-h-[280px] border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
      </section>
    </div>
  );
};
