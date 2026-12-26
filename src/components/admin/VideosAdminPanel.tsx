import React, { useEffect, useState } from 'react';
import { EducationalVideo, Language } from '../../types';
import { platformService } from '../../services/platformService';
import { mediaStorageService } from '../../services/mediaStorageService';
import { extractGoogleDriveFileInfo, getVideoEmbedInfo } from '../../utils/videoUrlUtils';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';

interface VideosAdminPanelProps {
  lang: Language;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type DriveCheckUiState = {
  status: 'idle' | 'checking' | 'accessible' | 'permission_required' | 'not_found' | 'invalid_drive' | 'non_drive';
  message?: string;
};

export const VideosAdminPanel: React.FC<VideosAdminPanelProps> = ({ lang, onNotify }) => {
  const isAr = lang === 'ar';
  const [videos, setVideos] = useState<EducationalVideo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [category, setCategory] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [order, setOrder] = useState('1');
  const [published, setPublished] = useState(true);

  const [driveCheck, setDriveCheck] = useState<DriveCheckUiState>({ status: 'idle' });
  const [allowRestrictedDrive, setAllowRestrictedDrive] = useState(false);
  const [videoUploadPct, setVideoUploadPct] = useState<number | null>(null);

  const load = async () => {
    setIsLoading(true);
    setVideos(await platformService.fetchAdminVideos());
    setIsLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const reset = () => {
    setEditingId(null);
    setTitleAr('');
    setTitleEn('');
    setDescriptionAr('');
    setDescriptionEn('');
    setCategory('');
    setVideoUrl('');
    setThumbnailUrl('');
    setOrder(String(videos.length + 1));
    setPublished(true);
    setDriveCheck({ status: 'idle' });
    setAllowRestrictedDrive(false);
    setVideoUploadPct(null);
  };

  const handleCheckLink = async (rawUrl?: string) => {
    const targetUrl = String(rawUrl ?? videoUrl).trim();
    if (!targetUrl) {
      setDriveCheck({ status: 'idle' });
      return;
    }

    const driveInfo = extractGoogleDriveFileInfo(targetUrl);
    if (!driveInfo.isDrive) {
      const embed = getVideoEmbedInfo(targetUrl);
      setDriveCheck({
        status: embed.provider === 'invalid' ? 'invalid_drive' : 'non_drive',
        message:
          embed.provider === 'invalid'
            ? isAr
              ? 'رابط الفيديو غير صالح.'
              : 'Invalid video URL format.'
            : isAr
            ? 'الرابط صالح وجاهز للعرض.'
            : 'Valid video URL ready to save.',
      });
      return;
    }

    if (driveInfo.isFolder) {
      setDriveCheck({
        status: 'invalid_drive',
        message: isAr
          ? 'هذا رابط مجلد Google Drive. يرجى لصق رابط ملف الفيديو المباشر (drive.google.com/file/d/.../view).'
          : 'Google Drive folder links cannot be embedded. Paste the direct video file share link (drive.google.com/file/d/.../view).',
      });
      return;
    }

    if (!driveInfo.fileId) {
      setDriveCheck({
        status: 'invalid_drive',
        message: isAr
          ? 'رابط Google Drive غير مكتمل أو غير صحيح. تأكد من نسخ رابط مشاركة الملف.'
          : 'Malformed Google Drive file link. Please copy the full share link.',
      });
      return;
    }

    setDriveCheck({ status: 'checking' });
    const check = await platformService.checkGoogleDriveVideo(targetUrl);
    if (!check.valid || check.driveAccessStatus === 'not_found') {
      setDriveCheck({
        status: 'not_found',
        message: isAr
          ? 'ملف Google Drive غير موجود أو غير متاح. تأكد من صحة الرابط.'
          : 'Google Drive video file was not found. Please verify the link.',
      });
      return;
    }
    if (check.driveAccessStatus === 'permission_required') {
      setDriveCheck({
        status: 'permission_required',
        message: isAr
          ? 'ملف Google Drive مقيد الصلاحيات. افتح إعدادات المشاركة في Drive واجعلها "أي شخص لديه الرابط" (Anyone with the link) ليتمكن الطلاب من المشاهدة.'
          : 'This Google Drive video is restricted. Change Google Drive sharing to "Anyone with the link" (Viewer) so students can play it.',
      });
      return;
    }
    setDriveCheck({
      status: 'accessible',
      message: isAr
        ? 'رابط Google Drive صالح ومتاح للمشاهدة من الطلاب.'
        : 'Google Drive video is accessible and ready for students.',
    });
  };

  const handleUploadDirectVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setVideoUploadPct(2);
    try {
      const uploaded = await mediaStorageService.uploadVideoFile(file, {
        onProgress: (pct) => setVideoUploadPct(pct),
      });
      setVideoUrl(uploaded.url);
      setDriveCheck({
        status: 'non_drive',
        message: isAr ? 'تم رفع ملف الفيديو مباشرة بنجاح.' : 'Direct video file uploaded.',
      });
      onNotify(isAr ? 'تم رفع ملف الفيديو بنجاح.' : 'Video file uploaded.');
    } catch (err: any) {
      const msg =
        err?.message === 'STORAGE_BUCKET_UNAVAILABLE'
          ? isAr
            ? 'خدمة تخزين الملفات المباشرة غير مفعلة لهذا المشروع. استخدم رابط Google Drive أو YouTube.'
            : 'Direct video bucket storage is not enabled on this Firebase project. Paste a Google Drive or YouTube share link instead.'
          : err?.message || (isAr ? 'فشل رفع الفيديو.' : 'Video upload failed.');
      onNotify(msg, 'error');
    } finally {
      setVideoUploadPct(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoUrl.trim() || (!titleAr.trim() && !titleEn.trim())) {
      onNotify(isAr ? 'العنوان ورابط الفيديو مطلوبان.' : 'Title and video URL are required.', 'error');
      return;
    }

    const driveInfo = extractGoogleDriveFileInfo(videoUrl.trim());
    if (driveInfo.isDrive && (driveInfo.isFolder || !driveInfo.fileId)) {
      await handleCheckLink(videoUrl.trim());
      onNotify(
        driveInfo.isFolder
          ? isAr
            ? 'روابط مجلدات Google Drive غير مدعومة؛ استخدم رابط ملف الفيديو.'
            : 'Google Drive folder links are not supported; use a direct file link.'
          : isAr
          ? 'رابط ملف Google Drive غير صالح.'
          : 'Invalid Google Drive file link.',
        'error'
      );
      return;
    }

    setIsSaving(true);
    const res = await platformService.saveVideo({
      id: editingId || undefined,
      titleAr: titleAr.trim() || titleEn.trim(),
      titleEn: titleEn.trim() || titleAr.trim(),
      descriptionAr: descriptionAr.trim(),
      descriptionEn: descriptionEn.trim(),
      category: category.trim() || 'General',
      videoUrl: videoUrl.trim(),
      thumbnailUrl: thumbnailUrl.trim() || undefined,
      order: Number(order) || 1,
      published,
      allowRestrictedDrive,
    });
    setIsSaving(false);

    if (!res.success) {
      if (res.errorCode === 'DRIVE_PERMISSION_REQUIRED') {
        setDriveCheck({
          status: 'permission_required',
          message: isAr
            ? 'ملف Google Drive مقيد. قم بتغيير المشاركة إلى "أي شخص لديه الرابط" ثم أعد الحفظ، أو فعّل خيار الحفظ مع التحذير أدناه (يفضّل إخفاؤه كمسودة).'
            : 'Google Drive file is restricted. Update sharing to "Anyone with the link" and retry, or check the override below to save while updating permissions.',
        });
      } else if (res.errorCode === 'DRIVE_FILE_NOT_FOUND') {
        setDriveCheck({
          status: 'not_found',
          message: res.error,
        });
      }
      onNotify(res.error || 'Failed to save video', 'error');
      return;
    }

    reset();
    await load();
    onNotify(isAr ? 'تم حفظ الفيديو التعليمي بنجاح.' : 'Educational video saved.');
  };

  const togglePublish = async (vid: EducationalVideo) => {
    const res = await platformService.saveVideo({
      ...vid,
      published: !vid.published,
      allowRestrictedDrive: true,
    });
    if (res.success) {
      await load();
      onNotify(isAr ? 'تم تحديث حالة النشر.' : 'Publish state updated.');
    } else {
      onNotify(res.error || 'Failed to update publish state.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="bg-[#080d22] border border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <Video className="w-5 h-5 text-cyan-400" />
            <h2 className="text-base sm:text-lg font-bold text-white">
              {editingId ? (isAr ? 'تعديل فيديو' : 'Edit Video') : isAr ? 'إضافة فيديو تعليمي' : 'Add Educational Video'}
            </h2>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={reset}
              className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'عنوان الفيديو (عربي)' : 'Video Title (AR)'} *
            </label>
            <input
              type="text"
              required
              value={titleAr}
              onChange={(e) => setTitleAr(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'عنوان الفيديو (إنجليزي)' : 'Video Title (EN)'} *
            </label>
            <input
              type="text"
              required
              value={titleEn}
              onChange={(e) => setTitleEn(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'الوصف (عربي)' : 'Description (AR)'}
            </label>
            <textarea
              rows={2}
              value={descriptionAr}
              onChange={(e) => setDescriptionAr(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'الوصف (إنجليزي)' : 'Description (EN)'}
            </label>
            <textarea
              rows={2}
              value={descriptionEn}
              onChange={(e) => setDescriptionEn(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div className="sm:col-span-2 space-y-2">
            <label className="block text-xs font-bold text-slate-300">
              {isAr
                ? 'رابط الفيديو (Google Drive / YouTube / Vimeo / رابط مباشر)'
                : 'Video Link (Google Drive / YouTube / Vimeo / Direct MP4)'}{' '}
              *
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                required
                dir="ltr"
                value={videoUrl}
                onChange={(e) => {
                  setVideoUrl(e.target.value);
                  setDriveCheck({ status: 'idle' });
                  setAllowRestrictedDrive(false);
                }}
                placeholder="https://drive.google.com/file/d/.../view  or  https://youtube.com/watch?v=..."
                className="flex-1 min-w-[240px] px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-cyan-300"
              />
              <button
                type="button"
                onClick={() => handleCheckLink()}
                disabled={!videoUrl.trim() || driveCheck.status === 'checking'}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {driveCheck.status === 'checking' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isAr ? 'فحص الرابط' : 'Check Link'}</span>
              </button>
              <label
                className={`px-3.5 py-2 rounded-xl bg-purple-600/80 hover:bg-purple-600 text-white text-xs font-bold flex items-center gap-1.5 ${
                  videoUploadPct !== null ? 'opacity-60 cursor-wait' : 'cursor-pointer'
                }`}
              >
                {videoUploadPct !== null ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{videoUploadPct}%</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isAr ? 'رفع ملف فيديو' : 'Upload File'}</span>
                  </>
                )}
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/*"
                  disabled={videoUploadPct !== null}
                  onChange={handleUploadDirectVideo}
                  className="hidden"
                />
              </label>
            </div>

            {driveCheck.status !== 'idle' && driveCheck.status !== 'checking' && driveCheck.message && (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 border ${
                  driveCheck.status === 'accessible' || driveCheck.status === 'non_drive'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : driveCheck.status === 'permission_required'
                    ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                    : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                }`}
              >
                {driveCheck.status === 'accessible' || driveCheck.status === 'non_drive' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : driveCheck.status === 'permission_required' ? (
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1.5">
                  <p>{driveCheck.message}</p>
                  {driveCheck.status === 'permission_required' && (
                    <label className="flex items-center gap-2 text-[11px] text-amber-100 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowRestrictedDrive}
                        onChange={(e) => setAllowRestrictedDrive(e.target.checked)}
                        className="accent-amber-400"
                      />
                      <span>
                        {isAr
                          ? 'حفظ الرابط مؤقتاً رغم قيود المشاركة في Google Drive (سأحدّث الصلاحيات لاحقاً)'
                          : 'Save anyway while I update Google Drive sharing permissions'}
                      </span>
                    </label>
                  )}
                </div>
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'رابط الصورة المصغرة (اختياري)' : 'Thumbnail URL (Optional)'}
            </label>
            <input
              type="url"
              dir="ltr"
              value={thumbnailUrl}
              onChange={(e) => setThumbnailUrl(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'التصنيف' : 'Category'}
            </label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Web Dev / AI / Python"
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                {isAr ? 'الترتيب' : 'Order'}
              </label>
              <input
                type="number"
                min={1}
                value={order}
                onChange={(e) => setOrder(e.target.value)}
                className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-white"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-200 pb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>{isAr ? 'منشور للطلاب' : 'Published'}</span>
            </label>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSaving || videoUploadPct !== null}
            className="px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : editingId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{editingId ? (isAr ? 'حفظ التعديل' : 'Save Video') : (isAr ? 'إضافة الفيديو' : 'Add Video')}</span>
          </button>
        </div>
      </form>

      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-6 space-y-3">
        <h3 className="text-base font-bold text-white">
          {isAr ? `الفيديوهات المسجلة (${videos.length})` : `Managed Videos (${videos.length})`}
        </h3>
        {isLoading ? (
          <Loader2 className="w-6 h-6 text-cyan-400 animate-spin mx-auto" />
        ) : videos.length === 0 ? (
          <p className="text-xs text-slate-400">{isAr ? 'لا توجد فيديوهات بعد.' : 'No videos yet.'}</p>
        ) : (
          <div className="space-y-2.5">
            {videos.map((v) => {
              const isDrive = extractGoogleDriveFileInfo(v.videoUrl).isDrive;
              return (
                <div
                  key={v.id}
                  className="bg-[#050814] border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white text-sm">{isAr ? v.titleAr : v.titleEn}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300">
                        {v.category}
                      </span>
                      {isDrive && (
                        <span className="px-2 py-0.5 rounded bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[10px] font-bold">
                          Google Drive
                        </span>
                      )}
                      {v.driveAccessStatus === 'permission_required' && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                          {isAr ? 'يحتاج صلاحية مشاركة' : 'Sharing Permission Needed'}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          v.published
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        {v.published ? (isAr ? 'منشور' : 'Published') : (isAr ? 'مخفي' : 'Draft')}
                      </span>
                    </div>
                    <div className="font-mono text-slate-400 truncate max-w-md" dir="ltr">
                      {v.videoUrl}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => togglePublish(v)}
                      className="p-1.5 rounded-lg bg-slate-900 text-cyan-300 border border-slate-800 cursor-pointer"
                      title={v.published ? 'Unpublish' : 'Publish'}
                    >
                      {v.published ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(v.id);
                        setTitleAr(v.titleAr);
                        setTitleEn(v.titleEn);
                        setDescriptionAr(v.descriptionAr);
                        setDescriptionEn(v.descriptionEn);
                        setCategory(v.category);
                        setVideoUrl(v.videoUrl);
                        setThumbnailUrl(v.thumbnailUrl || '');
                        setOrder(String(v.order || 1));
                        setPublished(v.published);
                        setDriveCheck({ status: 'idle' });
                        setAllowRestrictedDrive(false);
                      }}
                      className="p-1.5 rounded-lg bg-slate-900 text-amber-400 border border-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (await platformService.deleteVideo(v.id)) {
                          await load();
                          onNotify(isAr ? 'تم حذف الفيديو.' : 'Video deleted.');
                        }
                      }}
                      className="p-1.5 rounded-lg bg-slate-900 text-rose-400 border border-slate-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
