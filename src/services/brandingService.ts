import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { securityService } from './securityService';
import type { SiteBrandingConfig } from '../types';

export type { SiteBrandingConfig };

const SITE_BRANDING_DOC = doc(db, 'adminSettings', 'siteBranding');
const LOCAL_BRANDING_KEY = 'hacktivators_site_branding_v2';

const ACCEPTED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
const MAX_INPUT_BYTES = 10 * 1024 * 1024;
const TARGET_MAX_DIMENSION = 1400;
const TARGET_MAX_DATA_URL_LENGTH = 720000;

function readCachedBranding(): SiteBrandingConfig {
  if (typeof window === 'undefined') {
    return { homepageImageDataUrl: null };
  }
  try {
    const raw = localStorage.getItem(LOCAL_BRANDING_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SiteBrandingConfig;
      return {
        homepageImageDataUrl: parsed.homepageImageDataUrl || null,
        homepageImageMime: parsed.homepageImageMime ?? null,
        updatedAt: parsed.updatedAt,
      };
    }
  } catch {
    // ignore storage parse error
  }
  return { homepageImageDataUrl: null };
}

function saveCachedBranding(config: SiteBrandingConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_BRANDING_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

async function compressImageFileToDataUrl(file: File): Promise<{ dataUrl: string; mime: string }> {
  if (!ACCEPTED_MIME_TYPES.includes(file.type)) {
    throw new Error('INVALID_IMAGE_TYPE');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('IMAGE_TOO_LARGE');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('READ_FAILED'));
      }
    };
    reader.onerror = () => reject(new Error('READ_FAILED'));
    reader.readAsDataURL(file);
  });

  if (rawDataUrl.length <= TARGET_MAX_DATA_URL_LENGTH) {
    return { dataUrl: rawDataUrl, mime: file.type };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
    image.src = rawDataUrl;
  });

  const canvas = document.createElement('canvas');
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (width > TARGET_MAX_DIMENSION || height > TARGET_MAX_DIMENSION) {
    const scale = Math.min(TARGET_MAX_DIMENSION / width, TARGET_MAX_DIMENSION / height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: rawDataUrl, mime: file.type };
  }

  ctx.drawImage(img, 0, 0, width, height);

  const outputMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
  let quality = 0.88;
  let result = canvas.toDataURL(outputMime, quality);

  while (result.length > TARGET_MAX_DATA_URL_LENGTH && quality > 0.45) {
    quality -= 0.1;
    result = canvas.toDataURL(outputMime, quality);
  }

  if (result.length > TARGET_MAX_DATA_URL_LENGTH) {
    const scale = 0.7;
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    result = canvas.toDataURL(outputMime, 0.78);
  }

  return { dataUrl: result, mime: outputMime };
}

async function getAdminRequestHeaders(): Promise<Record<string, string>> {
  const adminToken = await securityService.getAdminAuthToken();
  if (!adminToken) {
    throw new Error('UNAUTHORIZED_ADMIN');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-admin-token': adminToken,
  };

  try {
    if (auth.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) {
        headers['Authorization'] = `Bearer ${idToken}`;
      }
    }
  } catch {
    // optional bearer token
  }

  return headers;
}

class BrandingService {
  private cache: SiteBrandingConfig = readCachedBranding();

  public getCachedBranding(): SiteBrandingConfig {
    return this.cache;
  }

  public subscribeToSiteBranding(
    callback: (config: SiteBrandingConfig) => void
  ): () => void {
    return onSnapshot(
      SITE_BRANDING_DOC,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          const next: SiteBrandingConfig = {
            homepageImageDataUrl:
              typeof d.homepageImageDataUrl === 'string' && d.homepageImageDataUrl.length > 0
                ? d.homepageImageDataUrl
                : null,
            homepageImageMime: d.homepageImageMime ?? null,
            updatedAt: d.updatedAt,
          };
          this.cache = next;
          saveCachedBranding(next);
          callback(next);
        } else {
          const empty: SiteBrandingConfig = {
            homepageImageDataUrl: null,
          };
          this.cache = empty;
          saveCachedBranding(empty);
          callback(empty);
        }
      },
      () => {
        callback(this.cache);
      }
    );
  }

  public async prepareImagePreview(
    file: File
  ): Promise<{ success: boolean; dataUrl?: string; mime?: string; error?: string }> {
    try {
      const { dataUrl, mime } = await compressImageFileToDataUrl(file);
      return { success: true, dataUrl, mime };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'IMAGE_PROCESS_FAILED',
      };
    }
  }

  public async publishHomepageImage(
    dataUrl: string,
    mime: string
  ): Promise<{ success: boolean; dataUrl?: string; error?: string }> {
    try {
      const headers = await getAdminRequestHeaders();
      const response = await fetch('/api/admin/homepage-image', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          homepageImageDataUrl: dataUrl,
          homepageImageMime: mime,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        config?: SiteBrandingConfig;
        error?: string;
      };

      if (!response.ok || !payload.success) {
        return {
          success: false,
          error: response.status === 401 ? 'UNAUTHORIZED_ADMIN' : payload.error || 'UPLOAD_FAILED',
        };
      }

      const next: SiteBrandingConfig = {
        ...this.cache,
        ...(payload.config || { homepageImageDataUrl: dataUrl, homepageImageMime: mime }),
        updatedAt: payload.config?.updatedAt || new Date().toISOString(),
      };
      this.cache = next;
      saveCachedBranding(next);
      return { success: true, dataUrl: next.homepageImageDataUrl || dataUrl };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'UPLOAD_FAILED',
      };
    }
  }

  public async uploadHomepageImage(
    file: File
  ): Promise<{ success: boolean; dataUrl?: string; error?: string }> {
    const prepared = await this.prepareImagePreview(file);
    if (!prepared.success || !prepared.dataUrl || !prepared.mime) {
      return { success: false, error: prepared.error || 'UPLOAD_FAILED' };
    }
    return this.publishHomepageImage(prepared.dataUrl, prepared.mime);
  }

  public async removeHomepageImage(): Promise<{ success: boolean; error?: string }> {
    try {
      const headers = await getAdminRequestHeaders();
      const response = await fetch('/api/admin/homepage-image', {
        method: 'DELETE',
        headers,
      });

      const payload = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        config?: SiteBrandingConfig;
        error?: string;
      };

      if (!response.ok || !payload.success) {
        return {
          success: false,
          error: response.status === 401 ? 'UNAUTHORIZED_ADMIN' : payload.error || 'REMOVE_FAILED',
        };
      }

      const next: SiteBrandingConfig = {
        ...this.cache,
        ...(payload.config || { homepageImageDataUrl: null, homepageImageMime: null }),
        updatedAt: payload.config?.updatedAt || new Date().toISOString(),
      };
      this.cache = next;
      saveCachedBranding(next);
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'REMOVE_FAILED',
      };
    }
  }
}

export const brandingService = new BrandingService();
