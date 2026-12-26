import { useCallback, useEffect, useState } from 'react';
import { PushNotificationPreferences } from '../types';
import { authFetch } from '../services/authService';
import { loadAcademyPortalSession } from '../services/platformService';

const DEFAULT_PREFS: PushNotificationPreferences = {
  announcements: true,
  teamTasks: true,
  tekvoryUpdates: true,
  eventAlerts: true,
};

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function detectPlatformHint(): 'ios' | 'android' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true
  );
}

export function useWebPush(studentId?: string | null) {
  const supported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  const platformHint = detectPlatformHint();
  const isIosBrowserNotStandalone = platformHint === 'ios' && !isStandaloneMode();

  const [permission, setPermission] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default'
  );
  const [subscribed, setSubscribed] = useState(false);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<PushNotificationPreferences>(() => {
    try {
      const saved = localStorage.getItem('hv_push_prefs_v1');
      if (saved) return { ...DEFAULT_PREFS, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_PREFS;
  });

  const syncCurrentSubscription = useCallback(async () => {
    if (!supported) return;
    try {
      setPermission(Notification.permission);
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      setSubscribed(Boolean(sub));
      setEndpoint(sub ? sub.endpoint : null);
    } catch {
      setSubscribed(false);
    }
  }, [supported]);

  useEffect(() => {
    void syncCurrentSubscription();
  }, [syncCurrentSubscription]);

  const enablePush = useCallback(async (): Promise<boolean> => {
    if (!supported) {
      setError('UNSUPPORTED_BROWSER');
      return false;
    }
    setBusy(true);
    setError(null);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') {
        setError('PERMISSION_DENIED');
        setBusy(false);
        return false;
      }

      const keyRes = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
      const keyData = await keyRes.json().catch(() => ({}));
      if (!keyRes.ok || !keyData.publicKey) {
        setError('VAPID_UNAVAILABLE');
        setBusy(false);
        return false;
      }

      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const keyBytes = urlBase64ToUint8Array(keyData.publicKey);
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes.buffer as ArrayBuffer,
        });
      }

      const academySession = loadAcademyPortalSession();
      const subRes = await authFetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: sub.toJSON(),
          studentId: studentId || null,
          academyCode: academySession?.enrollmentCode || null,
          platformHint,
          preferences,
        }),
      });

      if (!subRes.ok) {
        setError('SUBSCRIBE_FAILED');
        setBusy(false);
        return false;
      }

      setSubscribed(true);
      setEndpoint(sub.endpoint);
      setBusy(false);
      return true;
    } catch (err: any) {
      setError(err?.message || 'PUSH_ERROR');
      setBusy(false);
      return false;
    }
  }, [supported, studentId, platformHint, preferences]);

  const disablePush = useCallback(async () => {
    if (!supported) return;
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await authFetch('/api/push/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => {});
        await sub.unsubscribe().catch(() => {});
      }
      setSubscribed(false);
      setEndpoint(null);
    } finally {
      setBusy(false);
    }
  }, [supported]);

  const updatePreferences = useCallback(
    async (next: PushNotificationPreferences) => {
      setPreferences(next);
      try {
        localStorage.setItem('hv_push_prefs_v1', JSON.stringify(next));
      } catch {
        // ignore
      }
      if (endpoint) {
        await authFetch('/api/push/preferences', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint, preferences: next }),
        }).catch(() => {});
      }
    },
    [endpoint]
  );

  return {
    supported,
    permission,
    subscribed,
    busy,
    error,
    preferences,
    platformHint,
    isIosBrowserNotStandalone,
    enablePush,
    disablePush,
    updatePreferences,
    syncCurrentSubscription,
  };
}
