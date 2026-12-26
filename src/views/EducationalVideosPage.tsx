import React, { useEffect, useMemo, useState } from 'react';
import { EducationalVideo, Language } from '../types';
import { platformService } from '../services/platformService';
import { getVideoEmbedInfo } from '../utils/videoUrlUtils';
import { AlertTriangle, ExternalLink, Film, Loader2, Play, Video, X } from 'lucide-react';
import { motion } from 'motion/react';

interface EducationalVideosPageProps {
  lang: Language;
}

export const EducationalVideosPage: React.FC<EducationalVideosPageProps> = ({ lang }) => {
  const isAr = lang === 'ar';
  const [videos, setVideos] = useState<EducationalVideo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [activeVideo, setActiveVideo] = useState<EducationalVideo | null>(null);
  const [driveStatus, setDriveStatus] = useState<'accessible' | 'permission_required' | 'not_found' | 'unknown' | null>(null);
  const [directPlaybackError, setDirectPlaybackError] = useState(false);

  useEffect(() => {
    setIsLoading(true);
    void platformService.fetchPublicVideos().then((list) => {
      setVideos(list);
      setIsLoading(false);
    });
  }, []);

  useEffect(() => {
    setDirectPlaybackError(false);
    if (!activeVideo) {
      setDriveStatus(null);
      return;
    }
    const embed = getVideoEmbedInfo(activeVideo.videoUrl);
    if (embed.provider !== 'google_drive') {
      setDriveStatus(null);
      return;
    }
    setDriveStatus(activeVideo.driveAccessStatus || null);
    let cancelled = false;
    void platformService.checkGoogleDriveVideo(activeVideo.videoUrl).then((res) => {
      if (!cancelled) {
        setDriveStatus(res.driveAccessStatus);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeVideo]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    videos.forEach((v) => {
      if (v.category?.trim()) set.add(v.category.trim());
    });
    return Array.from(set);
  }, [videos]);

  const filtered = useMemo(() => {
    if (categoryFilter === 'ALL') return videos;
    return videos.filter((v) => v.category?.trim() === categoryFilter);
  }, [videos, categoryFilter]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
      <div className="aurora-card border-cyan-500/30 rounded-2xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-violet-500/20 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
            <Video className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-white">
              {isAr ? 'المكتبة المرئية التعليمية' : 'Educational Video Library'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400">
              {isAr
                ? 'شروحات مسجلة وورش عمل تعليمية من تقديم فريق هاكتيفيتورز.'
                : 'Curated tech tutorials and recorded workshops presented by Hacktivators.'}
            </p>
          </div>
        </div>

        {categories.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                categoryFilter === 'ALL'
                  ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                  : 'bg-[#050814] border-slate-800 text-slate-400'
              }`}
            >
              {isAr ? 'الكل' : 'All'}
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                    : 'bg-[#050814] border-slate-800 text-slate-400'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="py-16 text-center aurora-card rounded-2xl">
          <Loader2 className="w-8 h-8 text-cyan-400 animate-spin mx-auto mb-2" />
          <p className="text-xs text-slate-400">{isAr ? 'جاري تحميل الفيديوهات...' : 'Loading videos...'}</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center aurora-card border-dashed rounded-2xl space-y-2">
          <Film className="w-8 h-8 text-slate-500 mx-auto" />
          <h2 className="text-base font-bold text-white">
            {isAr ? 'لا توجد فيديوهات منشورة حالياً' : 'No Published Videos Yet'}
          </h2>
          <p className="text-xs text-slate-400">
            {isAr ? 'سيتم نشر الدروس التعليمية المصورة قريباً.' : 'Educational videos will appear here once published.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((vid) => (
            <motion.div
              key={vid.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              onClick={() => setActiveVideo(vid)}
              className="aurora-card hover:border-cyan-500/40 rounded-2xl overflow-hidden cursor-pointer group flex flex-col"
            >
              <div className="aspect-video bg-[#040712] relative flex items-center justify-center overflow-hidden">
                {vid.thumbnailUrl ? (
                  <img
                    src={vid.thumbnailUrl}
                    alt={isAr ? vid.titleAr : vid.titleEn}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <Video className="w-10 h-10 text-slate-600" />
                )}
                <div className="absolute inset-0 bg-black/40 group-hover:bg-black/25 flex items-center justify-center transition-colors">
                  <div className="w-12 h-12 rounded-full bg-cyan-500 text-slate-950 flex items-center justify-center shadow-lg">
                    <Play className="w-5 h-5 fill-current ms-0.5" />
                  </div>
                </div>
              </div>
              <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                <div>
                  {vid.category && (
                    <span className="inline-block px-2 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[10px] font-bold mb-1.5">
                      {vid.category}
                    </span>
                  )}
                  <h3 className="text-sm font-bold text-white line-clamp-2">
                    {isAr ? vid.titleAr : vid.titleEn}
                  </h3>
                  {(vid.descriptionAr || vid.descriptionEn) && (
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      {isAr ? vid.descriptionAr : vid.descriptionEn}
                    </p>
                  )}
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {activeVideo && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#090f28] border border-cyan-500/40 rounded-2xl max-w-3xl w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-black text-white">
                  {isAr ? activeVideo.titleAr : activeVideo.titleEn}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isAr ? activeVideo.descriptionAr : activeVideo.descriptionEn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(() => {
              const embedInfo = getVideoEmbedInfo(activeVideo.videoUrl);
              if (embedInfo.provider === 'google_drive' && embedInfo.embedUrl) {
                return (
                  <div className="space-y-3">
                    {(driveStatus === 'permission_required' || driveStatus === 'not_found') && (
                      <div className="rounded-xl px-3.5 py-2.5 bg-amber-500/10 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          {driveStatus === 'not_found'
                            ? isAr
                              ? 'تعذر العثور على ملف الفيديو على Google Drive. يرجى مراجعة المشرف.'
                              : 'This Google Drive video file could not be found. Please contact the admin.'
                            : isAr
                            ? 'قد يتطلب هذا الفيديو تسجيل الدخول بحساب Google مصرح له أو تحديث صلاحيات المشاركة من المشرف ليصبح متاحاً للجميع.'
                            : 'This Google Drive video currently has restricted sharing permissions. Sign into an authorized Google account or ask the admin to enable "Anyone with the link" access.'}
                        </span>
                      </div>
                    )}
                    <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-slate-800">
                      <iframe
                        src={embedInfo.embedUrl}
                        title={activeVideo.titleEn}
                        className="w-full h-full"
                        allow="autoplay; fullscreen"
                        allowFullScreen
                      />
                    </div>
                    <a
                      href={activeVideo.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-300 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{isAr ? 'فتح الفيديو في Google Drive' : 'Open Video in Google Drive'}</span>
                    </a>
                  </div>
                );
              }

              if (embedInfo.embedUrl) {
                return (
                  <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-slate-800">
                    <iframe
                      src={embedInfo.embedUrl}
                      title={activeVideo.titleEn}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                );
              }

              return (
                <div className="space-y-3">
                  {directPlaybackError ? (
                    <div className="rounded-xl px-4 py-6 bg-[#050814] border border-rose-500/30 text-center space-y-2">
                      <AlertTriangle className="w-6 h-6 text-rose-400 mx-auto" />
                      <p className="text-xs text-rose-300">
                        {isAr
                          ? 'تعذر تشغيل الفيديو مباشرة. يمكنك فتح الرابط في نافذة جديدة.'
                          : 'Unable to play this video link inline. Open it externally below.'}
                      </p>
                    </div>
                  ) : (
                    <video
                      src={activeVideo.videoUrl}
                      controls
                      onError={() => setDirectPlaybackError(true)}
                      className="w-full max-h-[60vh] rounded-xl bg-black border border-slate-800"
                    />
                  )}
                  <a
                    href={activeVideo.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-300 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isAr ? 'فتح رابط الفيديو خارجياً' : 'Open Video Link Externally'}</span>
                  </a>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
