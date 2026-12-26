import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { auth, ensureStudentAuth, storage } from '../lib/firebase';
import { securityService } from './securityService';

export interface UploadedMediaResult {
  url: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  sourceFingerprint: string;
}

export interface UploadProgressOptions {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export function fileFingerprint(file: File): string {
  return `${file.name}::${file.size}::${file.lastModified}`;
}

let storageBucketUnavailable = false;

async function renderCompressedBlob(
  img: HTMLImageElement,
  maxDim: number,
  quality: number
): Promise<{ blob: Blob; ext: string; mimeType: string }> {
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to initialize image canvas.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  const webpBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/webp', quality)
  );
  if (webpBlob && webpBlob.size > 0) {
    return { blob: webpBlob, ext: 'webp', mimeType: 'image/webp' };
  }

  const jpegBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
  );
  if (jpegBlob && jpegBlob.size > 0) {
    return { blob: jpegBlob, ext: 'jpg', mimeType: 'image/jpeg' };
  }
  throw new Error('Failed to encode compressed image.');
}

async function compressImageAdaptive(
  file: File,
  folder: 'gallery' | 'academy'
): Promise<{ blob: Blob; ext: string; mimeType: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Unable to decode image "${file.name}".`));
      image.src = objectUrl;
    });

    const steps =
      folder === 'academy'
        ? [
            { maxDim: 640, quality: 0.86 },
            { maxDim: 512, quality: 0.78 },
          ]
        : [
            { maxDim: 1600, quality: 0.85 },
            { maxDim: 1280, quality: 0.78 },
            { maxDim: 1024, quality: 0.72 },
            { maxDim: 820, quality: 0.65 },
          ];

    let best = await renderCompressedBlob(img, steps[0].maxDim, steps[0].quality);
    for (let i = 1; i < steps.length && best.blob.size > 540_000; i++) {
      best = await renderCompressedBlob(img, steps[i].maxDim, steps[i].quality);
    }

    if (best.blob.size > 600_000) {
      throw new Error(`Image "${file.name}" remains too large after optimization.`);
    }
    return best;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read compressed image data.'));
    reader.readAsDataURL(blob);
  });
}

async function uploadToFirebaseStorageWithProgress(
  storagePath: string,
  blob: Blob,
  contentType: string,
  options: UploadProgressOptions | undefined,
  progressStart: number,
  progressSpan: number,
  stallTimeoutMs = 10000
): Promise<string> {
  const storageRef = ref(storage, storagePath);
  const task = uploadBytesResumable(storageRef, blob, { contentType });

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    let lastBytes = -1;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (stallTimer) clearTimeout(stallTimer);
      options?.signal?.removeEventListener('abort', onAbort);
    };

    const resetStallTimer = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        task.cancel();
        reject(new Error('STORAGE_UPLOAD_TIMEOUT'));
      }, stallTimeoutMs);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      task.cancel();
      reject(new Error('UPLOAD_ABORTED'));
    };

    if (options?.signal?.aborted) {
      onAbort();
      return;
    }
    options?.signal?.addEventListener('abort', onAbort, { once: true });
    resetStallTimer();

    task.on(
      'state_changed',
      (snapshot) => {
        if (settled) return;
        if (snapshot.bytesTransferred !== lastBytes) {
          lastBytes = snapshot.bytesTransferred;
          resetStallTimer();
        }
        const ratio = snapshot.totalBytes > 0 ? snapshot.bytesTransferred / snapshot.totalBytes : 0;
        const pct = Math.min(96, Math.round(progressStart + ratio * progressSpan));
        options?.onProgress?.(pct);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      },
      async () => {
        if (settled) return;
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          settled = true;
          cleanup();
          options?.onProgress?.(100);
          resolve(url);
        } catch (err) {
          settled = true;
          cleanup();
          reject(err);
        }
      }
    );
  });
}

async function getAdminHeaders(): Promise<Record<string, string>> {
  const token = await securityService.getAdminAuthToken();
  if (!token) {
    throw new Error('Admin session expired. Please sign in again.');
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-admin-token': token,
  };
  try {
    if (auth.currentUser && !auth.currentUser.isAnonymous) {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) headers['Authorization'] = `Bearer ${idToken}`;
    }
  } catch {
    // optional bearer token
  }
  return headers;
}

async function uploadImageViaBackend(
  blob: Blob,
  folder: string,
  fileName: string,
  options?: UploadProgressOptions
): Promise<{ url: string; storagePath: string; mimeType: string; sizeBytes: number; uploadedAt: string }> {
  const dataUrl = await blobToDataUrl(blob);
  const headers = await getAdminHeaders();

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;

    const onAbort = () => {
      if (settled) return;
      settled = true;
      xhr.abort();
      reject(new Error('UPLOAD_ABORTED'));
    };

    if (options?.signal?.aborted) {
      onAbort();
      return;
    }
    options?.signal?.addEventListener('abort', onAbort, { once: true });

    xhr.open('POST', '/api/admin/gallery/upload-photo', true);
    xhr.timeout = 25000;
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const pct = Math.min(95, 18 + Math.round((ev.loaded / ev.total) * 77));
        options?.onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      if (settled) return;
      settled = true;
      options?.signal?.removeEventListener('abort', onAbort);
      let data: any = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300 && data?.url) {
        options?.onProgress?.(100);
        resolve({
          url: String(data.url),
          storagePath: String(data.storagePath || ''),
          mimeType: String(data.mimeType || blob.type || 'image/webp'),
          sizeBytes: Number(data.sizeBytes || blob.size),
          uploadedAt: String(data.uploadedAt || new Date().toISOString()),
        });
      } else {
        reject(new Error(data?.error || `Upload failed (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      if (settled) return;
      settled = true;
      options?.signal?.removeEventListener('abort', onAbort);
      reject(new Error('Network error while uploading photo. Please check your connection.'));
    };

    xhr.ontimeout = () => {
      if (settled) return;
      settled = true;
      options?.signal?.removeEventListener('abort', onAbort);
      reject(new Error('Upload timed out. Please retry this photo.'));
    };

    xhr.send(JSON.stringify({ dataUrl, folder, fileName }));
  });
}

export const mediaStorageService = {
  async uploadImage(
    file: File,
    folder: 'gallery' | 'academy',
    options?: UploadProgressOptions
  ): Promise<UploadedMediaResult> {
    const looksLikeImage =
      file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
    if (!looksLikeImage) {
      throw new Error(`Unsupported file "${file.name}". Please select JPG, PNG, or WebP images.`);
    }
    if (options?.signal?.aborted) {
      throw new Error('UPLOAD_ABORTED');
    }

    options?.onProgress?.(5);
    const { blob, ext, mimeType } = await compressImageAdaptive(file, folder);
    options?.onProgress?.(15);

    const safeName = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
    const storagePath = `${folder}/${safeName}`;
    const fingerprint = fileFingerprint(file);

    if (!storageBucketUnavailable) {
      try {
        await ensureStudentAuth();
        const url = await uploadToFirebaseStorageWithProgress(
          storagePath,
          blob,
          mimeType,
          options,
          15,
          80,
          9000
        );
        return {
          url,
          storagePath,
          fileName: file.name,
          mimeType,
          sizeBytes: blob.size,
          uploadedAt: new Date().toISOString(),
          sourceFingerprint: fingerprint,
        };
      } catch (err: any) {
        if (err?.message === 'UPLOAD_ABORTED') throw err;
        const msg = String(err?.code || err?.message || '');
        if (
          msg.includes('storage/') ||
          msg.includes('STORAGE_UPLOAD_TIMEOUT') ||
          msg.includes('404') ||
          msg.includes('network')
        ) {
          storageBucketUnavailable = true;
        }
      }
    }

    const stored = await uploadImageViaBackend(blob, folder, file.name, options);
    return {
      url: stored.url,
      storagePath: stored.storagePath,
      fileName: file.name,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      uploadedAt: stored.uploadedAt,
      sourceFingerprint: fingerprint,
    };
  },

  async uploadVideoFile(
    file: File,
    options?: UploadProgressOptions
  ): Promise<{ url: string; storagePath: string }> {
    const looksLikeVideo =
      file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogg)$/i.test(file.name);
    if (!looksLikeVideo) {
      throw new Error('Unsupported video file. Please choose MP4, WebM, or MOV.');
    }
    if (storageBucketUnavailable) {
      throw new Error('STORAGE_BUCKET_UNAVAILABLE');
    }
    options?.onProgress?.(5);
    await ensureStudentAuth();
    const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
    const safeName = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
    const storagePath = `videos/${safeName}`;
    try {
      const url = await uploadToFirebaseStorageWithProgress(
        storagePath,
        file,
        file.type || 'video/mp4',
        options,
        5,
        90,
        15000
      );
      return { url, storagePath };
    } catch (err: any) {
      const msg = String(err?.code || err?.message || '');
      if (
        msg.includes('storage/') ||
        msg.includes('STORAGE_UPLOAD_TIMEOUT') ||
        msg.includes('404') ||
        msg.includes('network')
      ) {
        storageBucketUnavailable = true;
        throw new Error('STORAGE_BUCKET_UNAVAILABLE');
      }
      throw err;
    }
  },

  async deleteStorageFile(storagePath?: string): Promise<void> {
    const clean = String(storagePath || '').trim();
    if (!clean) return;
    if (clean.startsWith('firestore_media/')) {
      const mediaId = clean.slice('firestore_media/'.length).trim();
      if (!mediaId) return;
      try {
        const headers = await getAdminHeaders();
        await fetch(`/api/admin/gallery/photo/${encodeURIComponent(mediaId)}`, {
          method: 'DELETE',
          headers,
        });
      } catch {
        // ignore cleanup failure
      }
      return;
    }
    try {
      const storageRef = ref(storage, clean);
      await deleteObject(storageRef);
    } catch {
      // Ignore cleanup errors for missing or permission-restricted storage objects
    }
  },
};
