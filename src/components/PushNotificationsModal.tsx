import React from 'react';
import { Language, PushNotificationPreferences } from '../types';
import { useWebPush } from '../hooks/useWebPush';
import { StatusIndicator } from './ui/AuroraPrimitives';
import {
  AlertCircle,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Loader2,
  Share,
  Smartphone,
  X,
} from 'lucide-react';

interface PushNotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  studentId?: string | null;
}

export const PushNotificationsModal: React.FC<PushNotificationsModalProps> = ({
  isOpen,
  onClose,
  lang,
  studentId,
}) => {
  const isAr = lang === 'ar';
  const {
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
  } = useWebPush(studentId);

  if (!isOpen) return null;

  const prefItems: Array<{
    key: keyof PushNotificationPreferences;
    labelAr: string;
    labelEn: string;
  }> = [
    { key: 'announcements', labelAr: 'الإعلانات العامة والمنصة', labelEn: 'Platform Announcements' },
    { key: 'teamTasks', labelAr: 'مهام الفريق والترقيات', labelEn: 'Team Tasks & Career Alerts' },
    { key: 'tekvoryUpdates', labelAr: 'مجموعات وحصص TEKVORY', labelEn: 'TEKVORY Groups & Sessions' },
    { key: 'eventAlerts', labelAr: 'تنبيهات الفعاليات والمسابقات', labelEn: 'Events & Competitions' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="aurora-card border-[var(--hv-border-accent)] rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--hv-border)] pb-3">
          <div className="flex items-center gap-2.5">
            <BellRing className="w-5 h-5 text-[var(--hv-accent-cyan)]" />
            <h2 className="text-base font-black text-[var(--hv-ink)]">
              {isAr ? 'إشعارات الخلفية الفورية (Web Push)' : 'Real-Time Push Notifications'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="w-8 h-8 rounded-xl aurora-inset flex items-center justify-center text-[var(--hv-ink-muted)] hover:text-[var(--hv-ink)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status Indicator */}
        <div className="p-4 rounded-2xl aurora-inset flex items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-bold text-[var(--hv-ink-secondary)]">
              {isAr ? 'حالة الاشتراك على هذا الجهاز' : 'Device Subscription Status'}
            </div>
            <div className="text-[11px] text-[var(--hv-ink-muted)] font-mono uppercase">
              {platformHint} · permission: {permission}
            </div>
          </div>
          <StatusIndicator
            tone={subscribed ? 'emerald' : permission === 'denied' ? 'rose' : 'amber'}
            label={
              subscribed
                ? isAr
                  ? 'مفعّل بالخلفية'
                  : 'Subscribed'
                : permission === 'denied'
                ? isAr
                  ? 'محظور من المتصفح'
                  : 'Blocked'
                : isAr
                ? 'غير مفعّل'
                : 'Not Enabled'
            }
          />
        </div>

        {/* Honest iOS Safari PWA Requirement */}
        {isIosBrowserNotStandalone && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-amber-700 dark:text-amber-200 text-xs space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>{isAr ? 'ملاحظة مهمة لمستخدمي iPhone / iPad:' : 'Important Note for iPhone / iPad:'}</span>
            </div>
            <p className="leading-relaxed text-[11px]">
              {isAr ? (
                <>
                  في نظام iOS يعمل استقبال إشعارات الخلفية فقط بعد تثبيت المنصة على الشاشة الرئيسية: اضغط زر المشاركة{' '}
                  <Share className="w-3.5 h-3.5 inline text-[var(--hv-accent-cyan)]" /> ثم{' '}
                  <strong>«إضافة إلى الشاشة الرئيسية» (Add to Home Screen)</strong> ثم افتح التطبيق المثبت وفعّل الإشعارات.
                </>
              ) : (
                <>
                  On iOS Safari, background Web Push requires installing this PWA first: tap Share, choose{' '}
                  <strong>Add to Home Screen</strong>, reopen from the Home Screen icon, then enable notifications.
                </>
              )}
            </p>
          </div>
        )}

        {/* Android Note */}
        {platformHint === 'android' && (
          <div className="p-3 rounded-xl aurora-inset text-[var(--hv-ink-secondary)] text-[11px]">
            {isAr
              ? 'على أجهزة Android: تأكد من السماح بإشعارات المتصفح/التطبيق وعدم تقييد نشاط المتصفح في إعدادات البطارية لاستلام التنبيهات حتى مع إغلاق التبويب.'
              : 'On Android: allow browser notifications and avoid strict battery restriction for reliable delivery when closed.'}
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-600 dark:text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              {error === 'PERMISSION_DENIED'
                ? isAr
                  ? 'تم رفض إذن الإشعارات. فعّله من إعدادات المتصفح للموقع.'
                  : 'Notification permission denied. Please enable it in site settings.'
                : error}
            </span>
          </div>
        )}

        {/* Category Preferences */}
        <div className="space-y-2">
          <div className="text-xs font-bold text-[var(--hv-ink-secondary)]">
            {isAr ? 'تخصيص أنواع التنبيهات:' : 'Notification Categories:'}
          </div>
          <div className="space-y-2">
            {prefItems.map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between p-3 rounded-xl aurora-inset text-xs text-[var(--hv-ink)] cursor-pointer hover:border-[var(--hv-border-accent)] transition-colors"
              >
                <span>{isAr ? item.labelAr : item.labelEn}</span>
                <input
                  type="checkbox"
                  checked={preferences[item.key]}
                  onChange={(e) =>
                    void updatePreferences({ ...preferences, [item.key]: e.target.checked })
                  }
                  className="accent-cyan-500 w-4 h-4"
                />
              </label>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          {!supported ? (
            <div className="text-xs text-rose-600 dark:text-rose-300 w-full text-center">
              {isAr ? 'هذا المتصفح لا يدعم Web Push.' : 'Web Push is not supported on this browser.'}
            </div>
          ) : subscribed ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void disablePush()}
              className="w-full py-2.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/35 text-rose-600 dark:text-rose-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellOff className="w-4 h-4" />}
              <span>{isAr ? 'إيقاف إشعارات الخلفية لهذا الجهاز' : 'Disable Push on This Device'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void enablePush()}
              className="w-full hv-btn-primary text-xs disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bell className="w-4 h-4" />}
              <span>{isAr ? 'تفعيل إشعارات الخلفية الآن' : 'Enable Background Push Now'}</span>
            </button>
          )}
          {subscribed && (
            <div className="w-full text-center text-[11px] text-emerald-600 dark:text-emerald-300 flex items-center justify-center gap-1 pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {isAr
                  ? 'الجهاز مسجّل لاستقبال الإشعارات الفورية حتى بعد إغلاق التبويب.'
                  : 'Registered to receive real-time background alerts.'}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
