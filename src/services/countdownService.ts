import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { securityService } from './securityService';

const COUNTDOWN_DOC = doc(db, 'adminSettings', 'countdownConfig');
const LOCAL_COUNTDOWN_KEY = 'hacktivators_countdown_config_v1';

export interface CountdownConfig {
  enabled: boolean;
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  targetTimestamp: number;
  timezoneOffsetMinutes?: number;
  updatedAt: string;
}

function getDefaultDraftValues(): CountdownConfig {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  return {
    enabled: false,
    year: future.getFullYear(),
    month: future.getMonth() + 1,
    day: future.getDate(),
    hour: 9,
    minute: 0,
    targetTimestamp: 0,
    timezoneOffsetMinutes: -future.getTimezoneOffset(),
    updatedAt: '',
  };
}

function readCachedCountdown(): CountdownConfig {
  if (typeof window === 'undefined') {
    return getDefaultDraftValues();
  }
  try {
    const raw = localStorage.getItem(LOCAL_COUNTDOWN_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CountdownConfig;
      if (typeof parsed.enabled === 'boolean' && typeof parsed.targetTimestamp === 'number') {
        return parsed;
      }
    }
  } catch {
    // ignore storage parse error
  }
  return getDefaultDraftValues();
}

function saveCachedCountdown(config: CountdownConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_COUNTDOWN_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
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

class CountdownService {
  private cache: CountdownConfig = readCachedCountdown();

  public getCachedCountdown(): CountdownConfig {
    return this.cache;
  }

  public subscribeToCountdownConfig(
    callback: (config: CountdownConfig) => void
  ): () => void {
    return onSnapshot(
      COUNTDOWN_DOC,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          const next: CountdownConfig = {
            enabled: Boolean(d.enabled),
            year: Number(d.year) || new Date().getFullYear(),
            month: Number(d.month) || 1,
            day: Number(d.day) || 1,
            hour: Number(d.hour) || 0,
            minute: Number(d.minute) || 0,
            targetTimestamp: Number(d.targetTimestamp) || 0,
            timezoneOffsetMinutes:
              typeof d.timezoneOffsetMinutes === 'number' ? d.timezoneOffsetMinutes : undefined,
            updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : '',
          };
          this.cache = next;
          saveCachedCountdown(next);
          callback(next);
        } else {
          const empty = getDefaultDraftValues();
          this.cache = empty;
          saveCachedCountdown(empty);
          callback(empty);
        }
      },
      () => {
        callback(this.cache);
      }
    );
  }

  /**
   * Computes exact target epoch ms from wall-clock Year/Month/Day/Hour/Minute
   * and saves/activates via the backend-authorized admin API.
   * Can be edited and re-saved without restriction.
   */
  public async saveCountdownConfig(params: {
    enabled: boolean;
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
  }): Promise<{ success: boolean; config?: CountdownConfig; error?: string }> {
    try {
      const targetDate = new Date(
        params.year,
        params.month - 1,
        params.day,
        params.hour,
        params.minute,
        0,
        0
      );

      if (
        Number.isNaN(targetDate.getTime()) ||
        targetDate.getFullYear() !== params.year ||
        targetDate.getMonth() !== params.month - 1 ||
        targetDate.getDate() !== params.day
      ) {
        return { success: false, error: 'INVALID_DATE' };
      }

      const targetTimestamp = targetDate.getTime();
      const timezoneOffsetMinutes = -targetDate.getTimezoneOffset();
      const headers = await getAdminRequestHeaders();

      const response = await fetch('/api/admin/countdown', {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          enabled: params.enabled,
          year: params.year,
          month: params.month,
          day: params.day,
          hour: params.hour,
          minute: params.minute,
          targetTimestamp,
          timezoneOffsetMinutes,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        config?: CountdownConfig;
        error?: string;
      };

      if (!response.ok || !payload.success || !payload.config) {
        return {
          success: false,
          error: response.status === 401 ? 'UNAUTHORIZED_ADMIN' : payload.error || 'SAVE_FAILED',
        };
      }

      this.cache = payload.config;
      saveCachedCountdown(payload.config);
      return { success: true, config: payload.config };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'SAVE_FAILED',
      };
    }
  }
}

export const countdownService = new CountdownService();
