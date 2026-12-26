import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Film,
  Images,
  Image as ImageIcon,
  Search,
  Youtube,
} from 'lucide-react';
import { GalleryItem } from '../types';
import { GalleryCardMedia } from '../components/ChurchVisuals';
import { ReadingToolbar } from '../components/ReadingToolbar';
import { extractYoutubeVideoId } from '../services/mediaStorageHelpers';

interface GaleriPageProps {
  gallery: GalleryItem[];
  fontScale: number;
  onChangeFontScale: (scale: number) => void;
}

interface GalleryAlbum {
  key: string;
  title: string;
  category: string;
  dateLabel: string;
  caption: string;
  items: GalleryItem[];
}

export const GaleriPage: React.FC<GaleriPageProps> = ({
  gallery,
  fontScale,
  onChangeFontScale,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [query, setQuery] = useState('');
  const [activeAlbum, setActiveAlbum] = useState<GalleryAlbum | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(0);

  const categories = useMemo(() => {
    const set = new Set(gallery.map((g) => g.category));
    return ['Semua', ...Array.from(set)];
  }, [gallery]);

  const filteredGallery = useMemo(() => {
    const q = query.trim().toLowerCase();
    return gallery.filter((g) => {
      if (selectedCategory !== 'Semua' && g.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.caption.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        g.dateLabel.toLowerCase().includes(q) ||
        (g.albumName || '').toLowerCase().includes(q)
      );
    });
  }, [gallery, selectedCategory, query]);

  const albums = useMemo<GalleryAlbum[]>(() => {
    const grouped = new Map<string, GalleryAlbum>();
    for (const item of filteredGallery) {
      const key = item.albumName ? `album:${item.albumName}` : `single:${item.id}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        grouped.set(key, {
          key,
          title: item.albumName || item.title,
          category: item.category,
          dateLabel: item.dateLabel,
          caption: item.caption,
          items: [item],
        });
      }
    }
    return Array.from(grouped.values());
  }, [filteredGallery]);

  const activeMedia = activeAlbum?.items[activeIndex] || null;
  const activeYoutubeId = activeMedia?.mediaType === 'youtube' ? extractYoutubeVideoId(activeMedia.imageUrl || '') : '';

  const openAlbum = (album: GalleryAlbum, index = 0) => {
    setActiveAlbum(album);
    setActiveIndex(index);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#C2410C] dark:text-white">
            Galeri & Dokumentasi Kegiatan Jemaat
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Arsip foto, album kegiatan, dan video pelayanan GKI Viadolorosa Malatiulus yang dikurasi oleh Tim Multimedia.
          </p>
        </div>
      </div>

      <ReadingToolbar
        fontScale={fontScale}
        onChangeScale={onChangeFontScale}
        title="Ukuran Teks Keterangan"
      />

      {/* Filter & Search Bar */}
      <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari dokumentasi atau album kegiatan..."
            className="w-full min-h-[42px] pl-10 pr-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap gap-1.5 pt-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-[#C2410C] text-white dark:bg-[#D4AF37] dark:text-[#0B1120]'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Gallery Grid (Grouped by Activity Album) */}
      {albums.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
          <ImageIcon className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            Tidak ada foto atau album galeri ditemukan untuk pencarian “{query}”.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {albums.map((album) => {
            const cover = album.items[0];
            const isVideoCover = cover.mediaType === 'video';
            const isYoutubeCover = cover.mediaType === 'youtube';
            const ytThumbId = isYoutubeCover ? extractYoutubeVideoId(cover.imageUrl || '') : '';
            const count = album.items.length;

            return (
              <article
                key={album.key}
                onClick={() => openAlbum(album, 0)}
                className="group rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs hover:shadow-md transition-all cursor-pointer flex flex-col"
              >
                <div className="overflow-hidden relative">
                  <div className="group-hover:scale-105 transition-transform duration-300">
                    {isVideoCover && cover.imageUrl ? (
                      <div className="w-full h-44 bg-slate-900 flex flex-col items-center justify-center text-amber-300 gap-2">
                        <Film className="w-9 h-9" />
                        <span className="text-xs font-semibold text-white px-3 text-center line-clamp-1">
                          {cover.title}
                        </span>
                      </div>
                    ) : isYoutubeCover && ytThumbId ? (
                      <img
                        src={`https://img.youtube.com/vi/${ytThumbId}/hqdefault.jpg`}
                        alt={album.title}
                        className="w-full h-44 object-cover"
                      />
                    ) : (
                      <GalleryCardMedia
                        imageUrl={cover.imageUrl}
                        title={album.title}
                        category={album.category}
                      />
                    )}
                  </div>

                  {count > 1 && (
                    <span className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-black/70 text-white text-[11px] font-bold flex items-center gap-1">
                      <Images className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>{count} Media</span>
                    </span>
                  )}

                  {isYoutubeCover && (
                    <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold flex items-center gap-1">
                      <Youtube className="w-3 h-3" />
                      <span>Video YouTube</span>
                    </span>
                  )}
                </div>

                <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#C2410C] dark:text-[#E5A93C] uppercase tracking-wider">
                        {album.category}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono-num">
                        {album.dateLabel}
                      </span>
                    </div>
                    <h3 className="reading-scaled-title font-display font-bold text-slate-900 dark:text-white">
                      {album.title}
                    </h3>
                  </div>
                  <p className="reading-scaled text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-1 border-t border-slate-100 dark:border-slate-800/80">
                    {album.caption}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Lightbox Modal (supports Album Carousel, Video MP4, YouTube, Download) */}
      {activeAlbum && activeMedia && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          onClick={() => setActiveAlbum(null)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 overflow-hidden shadow-2xl space-y-4 p-5 sm:p-6 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#C2410C] dark:text-[#E5A93C] uppercase tracking-wider">
                {activeMedia.category} · {activeMedia.dateLabel}
                {activeAlbum.items.length > 1
                  ? ` (${activeIndex + 1}/${activeAlbum.items.length})`
                  : ''}
              </span>
              <div className="flex items-center gap-2">
                {activeMedia.imageUrl && activeMedia.mediaType !== 'youtube' && (
                  <a
                    href={activeMedia.imageUrl}
                    download
                    className="h-8 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Simpan Foto</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setActiveAlbum(null)}
                  className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 flex items-center justify-center text-xs font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="rounded-xl overflow-hidden bg-slate-900 relative flex items-center justify-center min-h-[240px] max-h-[60vh]">
              {activeMedia.mediaType === 'video' && activeMedia.imageUrl ? (
                <video
                  controls
                  playsInline
                  src={activeMedia.imageUrl}
                  className="w-full max-h-[58vh]"
                />
              ) : activeMedia.mediaType === 'youtube' && activeYoutubeId ? (
                <iframe
                  title={activeMedia.title}
                  src={`https://www.youtube.com/embed/${activeYoutubeId}`}
                  className="w-full aspect-video max-h-[58vh]"
                  allowFullScreen
                />
              ) : activeMedia.imageUrl ? (
                <img
                  src={activeMedia.imageUrl}
                  alt={activeMedia.title}
                  className="max-h-[58vh] w-auto object-contain"
                />
              ) : (
                <GalleryCardMedia
                  imageUrl={activeMedia.imageUrl}
                  title={activeMedia.title}
                  category={activeMedia.category}
                />
              )}

              {activeAlbum.items.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Sebelumnya"
                    onClick={() =>
                      setActiveIndex((idx) =>
                        idx === 0 ? activeAlbum.items.length - 1 : idx - 1
                      )
                    }
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Berikutnya"
                    onClick={() =>
                      setActiveIndex((idx) => (idx + 1) % activeAlbum.items.length)
                    }
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {activeAlbum.items.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {activeAlbum.items.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className={`w-14 h-14 rounded-lg overflow-hidden shrink-0 border-2 cursor-pointer bg-slate-900 flex items-center justify-center ${
                      idx === activeIndex
                        ? 'border-[#C2410C] dark:border-[#D4AF37]'
                        : 'border-transparent opacity-65 hover:opacity-100'
                    }`}
                  >
                    {item.mediaType === 'video' ? (
                      <Film className="w-5 h-5 text-amber-300" />
                    ) : item.mediaType === 'youtube' ? (
                      <Youtube className="w-5 h-5 text-rose-500" />
                    ) : (
                      <img src={item.imageUrl} alt="" className="w-full h-full object-cover" />
                    )}
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-lg text-slate-900 dark:text-white">
                  {activeMedia.title}
                </h3>
                {activeMedia.mediaType === 'youtube' && activeMedia.imageUrl && (
                  <a
                    href={activeMedia.imageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-rose-600 flex items-center gap-1"
                  >
                    <span>Buka YouTube</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {activeMedia.caption}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
