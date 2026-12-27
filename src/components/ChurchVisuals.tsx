import React, { useEffect, useState } from 'react';
import { Camera, User } from 'lucide-react';

interface EmblemProps {
  logoUrl?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export function normalizeDriveImageUrl(url?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\//i.test(trimmed)) {
    return '';
  }
  const fileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([^/?#]+)/);
  if (fileMatch && fileMatch[1]) {
    return `https://lh3.googleusercontent.com/d/${fileMatch[1]}`;
  }
  const openMatch = trimmed.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([^&#]+)/);
  if (openMatch && openMatch[1]) {
    return `https://lh3.googleusercontent.com/d/${openMatch[1]}`;
  }
  return trimmed;
}

export const DEFAULT_LOCAL_LOGO_URL = '/Logo_GKI_Big.png?v=20261226';

export const ChurchEmblem: React.FC<EmblemProps> = ({ logoUrl, size = 'md' }) => {
  const customUrl = normalizeDriveImageUrl(logoUrl);
  const hasCustom = Boolean(
    customUrl &&
      !customUrl.startsWith('/Logo_GKI_Big.png') &&
      customUrl !== '/assets/aistudio/Logo_GKI_Big_d5a1def2.png'
  );
  const [stage, setStage] = useState<'custom' | 'local' | 'bundled' | 'svg'>(
    hasCustom ? 'custom' : 'local'
  );

  useEffect(() => {
    setStage(hasCustom ? 'custom' : 'local');
  }, [hasCustom, customUrl]);

  const dims =
    size === 'sm'
      ? 'w-8 h-8'
      : size === 'lg'
      ? 'w-14 h-14'
      : size === 'xl'
      ? 'w-24 h-24 sm:w-28 sm:h-28'
      : 'w-10 h-10';

  if (stage === 'custom' && customUrl) {
    return (
      <img
        src={customUrl}
        alt="Logo GKI di Tanah Papua"
        referrerPolicy="no-referrer"
        onError={() => setStage('local')}
        className={`${dims} object-contain drop-shadow-sm shrink-0`}
      />
    );
  }

  if (stage === 'local') {
    return (
      <img
        src={DEFAULT_LOCAL_LOGO_URL}
        alt="Logo GKI di Tanah Papua"
        onError={() => setStage('bundled')}
        className={`${dims} object-contain drop-shadow-sm shrink-0`}
      />
    );
  }

  if (stage === 'bundled') {
    return (
      <img
        src="/assets/aistudio/Logo_GKI_Big_d5a1def2.png"
        alt="Logo GKI di Tanah Papua"
        onError={() => setStage('svg')}
        className={`${dims} object-contain drop-shadow-sm shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-full bg-[#FDE047] border-2 border-slate-900 flex items-center justify-center shrink-0 shadow-sm`}
      aria-label="Logo GKI di Tanah Papua"
    >
      <svg viewBox="0 0 80 80" className="w-[82%] h-[82%]" fill="none">
        <circle cx="40" cy="40" r="32" fill="#0284C7" stroke="#0F172A" strokeWidth="2" />
        <rect x="37" y="14" width="6" height="34" fill="#FFFFFF" stroke="#64748B" strokeWidth="1" />
        <rect x="26" y="23" width="28" height="6" fill="#FFFFFF" stroke="#64748B" strokeWidth="1" />
        <path d="M16 51 C28 45, 52 46, 66 54 A30 30 0 0 1 16 51 Z" fill="#16A34A" />
      </svg>
    </div>
  );
};

interface GalleryImageProps {
  imageUrl?: string;
  title: string;
  category: string;
}

export const GalleryCardMedia: React.FC<GalleryImageProps> = ({ imageUrl, title, category }) => {
  const [failed, setFailed] = useState(false);
  const resolvedUrl = normalizeDriveImageUrl(imageUrl);

  useEffect(() => {
    setFailed(false);
  }, [resolvedUrl]);

  if (resolvedUrl && !failed) {
    return (
      <img
        src={resolvedUrl}
        alt={title}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-44 object-cover"
      />
    );
  }

  return (
    <div className="w-full h-44 bg-gradient-to-br from-[#C2410C] to-[#9A3412] flex flex-col items-center justify-center px-4 text-center relative overflow-hidden">
      <div className="absolute inset-0 opacity-15">
        <svg viewBox="0 0 240 160" className="w-full h-full">
          <circle cx="120" cy="80" r="62" stroke="#D4AF37" strokeWidth="1.5" fill="none" />
          <line x1="120" y1="30" x2="120" y2="130" stroke="#D4AF37" strokeWidth="2" />
          <line x1="86" y1="64" x2="154" y2="64" stroke="#D4AF37" strokeWidth="2" />
        </svg>
      </div>
      <Camera className="w-6 h-6 text-[#D4AF37] mb-2 relative z-10" />
      <p className="text-xs font-medium text-[#F8FAFC]/90 relative z-10 line-clamp-2">{title}</p>
      <span className="text-[11px] text-[#D4AF37] mt-1 relative z-10">{category}</span>
    </div>
  );
};

interface MajelisPhotoProps {
  photoUrl?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}

function getMemberInitials(name: string): string {
  const cleaned = name
    .replace(/^(Pdt\.|Pnt\.|Sym\.|Dkn\.|Bpk\.|Ibu|Sdr\.)\s*/i, '')
    .replace(/,.*$/, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MJ';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export const MajelisPhoto: React.FC<MajelisPhotoProps> = ({
  photoUrl,
  name,
  size = 'lg',
}) => {
  const [failed, setFailed] = useState(false);
  const resolvedUrl = normalizeDriveImageUrl(photoUrl);

  useEffect(() => {
    setFailed(false);
  }, [resolvedUrl]);

  const sizeClass =
    size === 'sm'
      ? 'w-12 h-12 rounded-xl'
      : size === 'md'
      ? 'w-16 h-16 rounded-2xl'
      : 'w-24 h-24 sm:w-28 sm:h-28 rounded-2xl';

  if (resolvedUrl && !failed) {
    return (
      <img
        src={resolvedUrl}
        alt={`Foto ${name}`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} object-cover object-top shrink-0 border-2 border-[#D4AF37]/40 bg-slate-100 dark:bg-slate-800 shadow-xs`}
      />
    );
  }

  return (
    <div
      aria-label={`Foto ${name} belum tersedia`}
      className={`${sizeClass} shrink-0 border border-[#D4AF37]/35 bg-gradient-to-br from-orange-50 to-amber-100/70 dark:from-[#0B1120] dark:to-slate-800 text-[#C2410C] dark:text-[#E5A93C] flex flex-col items-center justify-center gap-0.5 select-none`}
    >
      <User className={size === 'sm' ? 'w-4 h-4 opacity-80' : size === 'md' ? 'w-5 h-5 opacity-80' : 'w-7 h-7 opacity-80'} />
      <span className={size === 'sm' ? 'text-[10px] font-bold leading-none' : 'text-xs font-bold tracking-wide leading-none'}>
        {getMemberInitials(name)}
      </span>
    </div>
  );
};

