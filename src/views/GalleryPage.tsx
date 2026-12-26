import React, { useEffect, useState } from 'react';
import { GalleryEvent, Language } from '../types';
import { platformService } from '../services/platformService';
import { ChevronLeft, ChevronRight, Images, Loader2, X } from 'lucide-react';
import { motion } from 'motion/react';

interface GalleryPageProps {
  lang: Language;
}

export const GalleryPage: React.FC<GalleryPageProps> = ({ lang }) => {
  const isAr = lang === 'ar';
  const [albums, setAlbums] = useState<GalleryEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [lightbox, setLightbox] = useState<{ album: GalleryEvent; index: number } | null>(null);

  useEffect(() => {
    setIsLoading(true);
    void platformService.fetchPublicGallery().then((list) => {
      setAlbums(list);
      setIsLoading(false);
    });
  }, []);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
      <div className="aurora-card border-cyan-500/30 rounded-2xl p-6 sm:p-8 flex items-center gap-3.5">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-violet-500/20 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
          <Images className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-white">
            {isAr ? 'معرض صور الفعاليات السابقة' : 'Previous Events Gallery'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            {isAr
              ? 'لقطات وذكريات من ورش العمل والفعاليات السابقة.'
              : 'Highlights and moments captured across our past workshops and events.'}
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="py-16 text-center aurora-card rounded-2xl">
          <Loader2 className="w-8 h-8 text-cyan-400 animate-spin mx-auto mb-2" />
          <p className="text-xs text-slate-400">{isAr ? 'جاري تحميل المعرض...' : 'Loading gallery...'}</p>
        </div>
      ) : albums.length === 0 ? (
        <div className="py-16 text-center aurora-card border-dashed rounded-2xl space-y-2">
          <Images className="w-8 h-8 text-slate-500 mx-auto" />
          <h2 className="text-base font-bold text-white">
            {isAr ? 'لا توجد ألبومات منشورة حالياً' : 'No Gallery Albums Published Yet'}
          </h2>
          <p className="text-xs text-slate-400">
            {isAr ? 'سيتم نشر صور الفعاليات السابقة قريباً.' : 'Event photos will appear here once published.'}
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {albums.map((album) => {
            const sortedPhotos = [...(album.photos || [])].sort((a, b) => a.order - b.order);
            return (
              <motion.section
                key={album.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="aurora-card rounded-2xl p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <h2 className="text-lg font-black text-white">
                      {isAr ? album.titleAr : album.titleEn}
                    </h2>
                    {(album.descriptionAr || album.descriptionEn) && (
                      <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                        {isAr ? album.descriptionAr : album.descriptionEn}
                      </p>
                    )}
                  </div>
                  {album.eventDate && (
                    <span className="text-xs font-mono text-cyan-300 bg-[#050814] border border-slate-800 px-3 py-1 rounded-lg" dir="ltr">
                      {album.eventDate} · {sortedPhotos.length} {isAr ? 'صورة' : 'photos'}
                    </span>
                  )}
                </div>

                {sortedPhotos.length === 0 ? (
                  <p className="text-xs text-slate-500">{isAr ? 'لا توجد صور في هذا الألبوم بعد.' : 'No photos in this album yet.'}</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {sortedPhotos.map((photo, idx) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setLightbox({ album: { ...album, photos: sortedPhotos }, index: idx })}
                        className="aspect-square rounded-xl overflow-hidden bg-[#040712] border border-slate-800 hover:border-cyan-500/50 cursor-pointer group relative"
                      >
                        <img
                          src={photo.url}
                          alt={(isAr ? photo.captionAr : photo.captionEn) || album.titleEn}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </motion.section>
            );
          })}
        </div>
      )}

      {lightbox && lightbox.album.photos[lightbox.index] && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-4xl w-full bg-[#090f28] border border-cyan-500/40 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-white">
                {isAr ? lightbox.album.titleAr : lightbox.album.titleEn} ({lightbox.index + 1} /{' '}
                {lightbox.album.photos.length})
              </div>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative bg-black rounded-xl overflow-hidden flex items-center justify-center max-h-[70vh]">
              <img
                src={lightbox.album.photos[lightbox.index].url}
                alt="Gallery Preview"
                className="max-h-[70vh] w-auto object-contain"
              />
              {lightbox.album.photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox((prev) =>
                        prev
                          ? {
                              ...prev,
                              index:
                                (prev.index - 1 + prev.album.photos.length) %
                                prev.album.photos.length,
                            }
                          : null
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox((prev) =>
                        prev ? { ...prev, index: (prev.index + 1) % prev.album.photos.length } : null
                      )
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {(lightbox.album.photos[lightbox.index].captionAr ||
              lightbox.album.photos[lightbox.index].captionEn) && (
              <p className="text-xs text-slate-300 text-center">
                {isAr
                  ? lightbox.album.photos[lightbox.index].captionAr ||
                    lightbox.album.photos[lightbox.index].captionEn
                  : lightbox.album.photos[lightbox.index].captionEn ||
                    lightbox.album.photos[lightbox.index].captionAr}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
