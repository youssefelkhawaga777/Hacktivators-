import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GalleryEvent, GalleryPhoto, Language } from '../../types';
import { platformService } from '../../services/platformService';
import { fileFingerprint, mediaStorageService } from '../../services/mediaStorageService';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Edit3,
  Images,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface GalleryAdminPanelProps {
  lang: Language;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface UploadQueueItem {
  id: string;
  file: File;
  fingerprint: string;
  fileName: string;
  sizeBytes: number;
  status: 'pending' | 'uploading' | 'done' | 'error';
  progress: number;
  error?: string;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const GalleryAdminPanel: React.FC<GalleryAdminPanelProps> = ({ lang, onNotify }) => {
  const isAr = lang === 'ar';
  const [albums, setAlbums] = useState<GalleryEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [published, setPublished] = useState(true);
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);

  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const isProcessingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const isUploading = useMemo(
    () => uploadQueue.some((q) => q.status === 'uploading' || q.status === 'pending'),
    [uploadQueue]
  );

  const overallProgress = useMemo(() => {
    if (uploadQueue.length === 0) return 0;
    const sum = uploadQueue.reduce((acc, q) => acc + (q.status === 'done' ? 100 : q.progress), 0);
    return Math.round(sum / uploadQueue.length);
  }, [uploadQueue]);

  const load = async () => {
    setIsLoading(true);
    setAlbums(await platformService.fetchAdminGallery());
    setIsLoading(false);
  };

  useEffect(() => {
    void load();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const reset = () => {
    abortControllerRef.current?.abort();
    isProcessingRef.current = false;
    setEditingId(null);
    setTitleAr('');
    setTitleEn('');
    setDescriptionAr('');
    setDescriptionEn('');
    setEventDate(new Date().toISOString().slice(0, 10));
    setPublished(true);
    setPhotos([]);
    setUploadQueue([]);
  };

  const processUploadItems = async (itemsToRun: UploadQueueItem[]) => {
    if (isProcessingRef.current || itemsToRun.length === 0) return;
    isProcessingRef.current = true;

    let successCount = 0;
    let failCount = 0;

    for (const item of itemsToRun) {
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setUploadQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? { ...q, status: 'uploading', progress: 3, error: undefined } : q
        )
      );

      try {
        const res = await mediaStorageService.uploadImage(item.file, 'gallery', {
          signal: controller.signal,
          onProgress: (pct) => {
            setUploadQueue((prev) =>
              prev.map((q) => (q.id === item.id ? { ...q, progress: pct } : q))
            );
          },
        });

        const newPhoto: GalleryPhoto = {
          id: `ph_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          url: res.url,
          storagePath: res.storagePath,
          fileName: res.fileName,
          mimeType: res.mimeType,
          sizeBytes: res.sizeBytes,
          uploadedAt: res.uploadedAt,
          sourceFingerprint: res.sourceFingerprint,
          captionAr: '',
          captionEn: '',
          order: 0,
        };

        // Append immediately so completed uploads are preserved even if later photos fail
        setPhotos((prev) => {
          const alreadyExists = prev.some(
            (p) => p.sourceFingerprint && p.sourceFingerprint === res.sourceFingerprint
          );
          if (alreadyExists) return prev;
          return [...prev, { ...newPhoto, order: prev.length + 1 }];
        });

        setUploadQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'done', progress: 100 } : q))
        );
        successCount++;
      } catch (err: any) {
        const message =
          err?.message === 'UPLOAD_ABORTED'
            ? isAr
              ? 'تم إلغاء الرفع'
              : 'Upload cancelled'
            : err?.message || (isAr ? 'فشل رفع الصورة' : 'Upload failed');

        setUploadQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'error', error: message } : q))
        );
        failCount++;
      } finally {
        abortControllerRef.current = null;
      }
    }

    isProcessingRef.current = false;

    if (successCount > 0 && failCount === 0) {
      onNotify(
        isAr ? `تم رفع ${successCount} صورة بنجاح.` : `Uploaded ${successCount} photo(s) successfully.`
      );
    } else if (successCount > 0 && failCount > 0) {
      onNotify(
        isAr
          ? `تم رفع ${successCount} صورة وفشل رفع ${failCount}. يمكنك إعادة المحاولة للصور الفاشلة.`
          : `Uploaded ${successCount} photo(s), ${failCount} failed. You can retry failed items.`,
        'error'
      );
    } else if (failCount > 0) {
      onNotify(
        isAr ? `فشل رفع ${failCount} صورة.` : `Failed to upload ${failCount} photo(s).`,
        'error'
      );
    }
  };

  const handleUploadPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const existingFingerprints = new Set<string>([
      ...photos.map((p) => p.sourceFingerprint || '').filter(Boolean),
      ...uploadQueue
        .filter((q) => q.status === 'pending' || q.status === 'uploading' || q.status === 'done')
        .map((q) => q.fingerprint),
    ]);

    const newItems: UploadQueueItem[] = [];
    let skippedDuplicates = 0;

    for (const file of files) {
      const fp = fileFingerprint(file);
      if (existingFingerprints.has(fp)) {
        skippedDuplicates++;
        continue;
      }
      existingFingerprints.add(fp);
      newItems.push({
        id: `uq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        file,
        fingerprint: fp,
        fileName: file.name,
        sizeBytes: file.size,
        status: 'pending',
        progress: 0,
      });
    }

    if (skippedDuplicates > 0) {
      onNotify(
        isAr
          ? `تم تخطي ${skippedDuplicates} صورة مكررة موجودة بالفعل.`
          : `Skipped ${skippedDuplicates} duplicate photo(s).`,
        'error'
      );
    }

    if (newItems.length === 0) return;

    setUploadQueue((prev) => [...prev.filter((q) => q.status !== 'done'), ...newItems]);
    await processUploadItems(newItems);
  };

  const retryQueueItem = async (itemId: string) => {
    if (isProcessingRef.current) return;
    const target = uploadQueue.find((q) => q.id === itemId);
    if (!target) return;
    await processUploadItems([target]);
  };

  const dismissQueueItem = (itemId: string) => {
    setUploadQueue((prev) => prev.filter((q) => q.id !== itemId));
  };

  const movePhoto = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= photos.length) return;
    setPhotos((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return next.map((p, i) => ({ ...p, order: i + 1 }));
    });
  };

  const removePhoto = async (idx: number) => {
    const ph = photos[idx];
    setPhotos((prev) => prev.filter((_, i) => i !== idx).map((p, i) => ({ ...p, order: i + 1 })));
    if (ph?.storagePath) {
      await mediaStorageService.deleteStorageFile(ph.storagePath);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploading) {
      onNotify(
        isAr ? 'يرجى الانتظار حتى يكتمل رفع الصور.' : 'Please wait for pending uploads to finish.',
        'error'
      );
      return;
    }
    if (!titleAr.trim() && !titleEn.trim()) {
      onNotify(isAr ? 'عنوان الألبوم مطلوب.' : 'Album title is required.', 'error');
      return;
    }

    setIsSaving(true);
    const res = await platformService.saveGalleryAlbum({
      id: editingId || undefined,
      titleAr: titleAr.trim() || titleEn.trim(),
      titleEn: titleEn.trim() || titleAr.trim(),
      descriptionAr: descriptionAr.trim(),
      descriptionEn: descriptionEn.trim(),
      eventDate,
      published,
      photos: photos.map((p, idx) => ({ ...p, order: idx + 1 })),
    });
    setIsSaving(false);

    if (!res.success) {
      onNotify(res.error || 'Failed to save gallery album', 'error');
      return;
    }

    reset();
    await load();
    onNotify(isAr ? 'تم حفظ ألبوم الصور بنجاح.' : 'Gallery album saved.');
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="bg-[#080d22] border border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <Images className="w-5 h-5 text-cyan-400" />
            <h2 className="text-base sm:text-lg font-bold text-white">
              {editingId ? (isAr ? 'تعديل ألبوم فعالية' : 'Edit Gallery Album') : isAr ? 'إضافة ألبوم فعالية سابقة' : 'Create Gallery Album'}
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
              {isAr ? 'اسم الفعالية (عربي)' : 'Event Name (AR)'} *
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
              {isAr ? 'اسم الفعالية (إنجليزي)' : 'Event Name (EN)'} *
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
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <input
              type="date"
              dir="ltr"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-white"
            />
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>{isAr ? 'منشور في المعرض' : 'Published'}</span>
            </label>
          </div>

          <label
            className={`px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1.5 ${
              isUploading ? 'opacity-60 cursor-wait' : 'cursor-pointer'
            }`}
          >
            {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>{isAr ? 'رفع صور متعددة' : 'Upload Photos'}</span>
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={isUploading}
              onChange={handleUploadPhotos}
              className="hidden"
            />
          </label>
        </div>

        {uploadQueue.length > 0 && (
          <div className="bg-[#050814] border border-slate-800 rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-200">
                {isUploading
                  ? isAr
                    ? `جاري الرفع (${overallProgress}%)...`
                    : `Uploading (${overallProgress}%)...`
                  : isAr
                  ? 'حالة رفع الصور'
                  : 'Upload Queue'}
              </span>
              {!isUploading && (
                <button
                  type="button"
                  onClick={() => setUploadQueue([])}
                  className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                >
                  {isAr ? 'إخفاء القائمة' : 'Clear'}
                </button>
              )}
            </div>

            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-cyan-500 transition-all duration-200"
                style={{ width: `${overallProgress}%` }}
              />
            </div>

            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {uploadQueue.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-[11px] bg-[#080d22] border border-slate-800 rounded-lg px-2.5 py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {item.status === 'done' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : item.status === 'error' ? (
                        <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      ) : (
                        <Loader2 className="w-3.5 h-3.5 text-cyan-400 animate-spin shrink-0" />
                      )}
                      <span className="truncate text-slate-200 font-medium">{item.fileName}</span>
                      <span className="text-slate-500 font-mono shrink-0">{formatFileSize(item.sizeBytes)}</span>
                    </div>
                    {item.error && <p className="text-rose-400 text-[10px] mt-0.5">{item.error}</p>}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono text-cyan-300 tabular-nums">{item.progress}%</span>
                    {item.status === 'error' && (
                      <>
                        <button
                          type="button"
                          onClick={() => retryQueueItem(item.id)}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 cursor-pointer"
                          title={isAr ? 'إعادة المحاولة' : 'Retry'}
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => dismissQueueItem(item.id)}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 cursor-pointer"
                          title={isAr ? 'إزالة' : 'Dismiss'}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {photos.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 bg-[#050814] border border-slate-800 rounded-xl p-3">
            {photos.map((ph, idx) => (
              <div key={ph.id} className="bg-[#080d22] border border-slate-800 rounded-xl p-2.5 space-y-2">
                <img src={ph.url} alt={ph.fileName || ''} className="w-full h-32 object-cover rounded-lg" />
                {ph.fileName && (
                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 font-mono">
                    <span className="truncate">{ph.fileName}</span>
                    {ph.sizeBytes ? <span className="shrink-0">{formatFileSize(ph.sizeBytes)}</span> : null}
                  </div>
                )}
                <input
                  type="text"
                  value={isAr ? ph.captionAr || '' : ph.captionEn || ''}
                  onChange={(e) =>
                    setPhotos((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? isAr
                            ? { ...item, captionAr: e.target.value }
                            : { ...item, captionEn: e.target.value }
                          : item
                      )
                    )
                  }
                  placeholder={isAr ? 'تعليق اختياري للصورة' : 'Optional photo caption'}
                  className="w-full px-2 py-1 bg-[#050814] border border-slate-700 rounded text-[11px] text-white"
                />
                <div className="flex items-center justify-between">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => movePhoto(idx, -1)}
                      className="p-1 rounded bg-slate-900 text-slate-300 border border-slate-700 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => movePhoto(idx, 1)}
                      className="p-1 rounded bg-slate-900 text-slate-300 border border-slate-700 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => removePhoto(idx)}
                    className="p-1 rounded bg-rose-950 text-rose-300 border border-rose-500/30 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSaving || isUploading}
            className="px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : editingId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{editingId ? (isAr ? 'حفظ الألبوم' : 'Update Album') : (isAr ? 'إنشاء الألبوم' : 'Create Album')}</span>
          </button>
        </div>
      </form>

      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-6 space-y-3">
        <h3 className="text-base font-bold text-white">
          {isAr ? `ألبومات المعرض (${albums.length})` : `Gallery Albums (${albums.length})`}
        </h3>
        {isLoading ? (
          <Loader2 className="w-6 h-6 text-cyan-400 animate-spin mx-auto" />
        ) : albums.length === 0 ? (
          <p className="text-xs text-slate-400">{isAr ? 'لا توجد ألبومات بعد.' : 'No albums yet.'}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {albums.map((alb) => (
              <div
                key={alb.id}
                className="bg-[#050814] border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3"
              >
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-white text-sm">{isAr ? alb.titleAr : alb.titleEn}</div>
                  <div className="font-mono text-slate-400">
                    {alb.eventDate} · {alb.photos?.length || 0} {isAr ? 'صورة' : 'photos'} ·{' '}
                    {alb.published ? (isAr ? 'منشور' : 'Published') : (isAr ? 'مخفي' : 'Hidden')}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(alb.id);
                      setTitleAr(alb.titleAr);
                      setTitleEn(alb.titleEn);
                      setDescriptionAr(alb.descriptionAr);
                      setDescriptionEn(alb.descriptionEn);
                      setEventDate(alb.eventDate || '');
                      setPublished(alb.published);
                      setPhotos(alb.photos || []);
                      setUploadQueue([]);
                    }}
                    className="p-1.5 rounded-lg bg-slate-900 text-amber-400 border border-slate-800 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await platformService.deleteGalleryAlbum(alb.id)) {
                        await load();
                        onNotify(isAr ? 'تم حذف الألبوم.' : 'Album deleted.');
                      }
                    }}
                    className="p-1.5 rounded-lg bg-slate-900 text-rose-400 border border-slate-800 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
