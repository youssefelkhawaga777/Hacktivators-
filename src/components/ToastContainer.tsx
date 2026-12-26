import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ArrowLeft, ArrowRight, BellRing, Clock, Megaphone, X } from 'lucide-react';
import { AppToastNotification, Language } from '../types';
import { translations } from '../translations';
import { uiSounds } from '../services/uiSoundEffects';

interface ToastCardProps {
  toast: AppToastNotification;
  lang: Language;
  onDismiss: (id: string, dedupeKey?: string) => void;
  onNavigate?: (view: string) => void;
}

const ToastCard: React.FC<ToastCardProps> = ({ toast, lang, onDismiss, onNavigate }) => {
  const t = translations[lang];
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!toast.autoDismissMs || paused) return;
    const timer = setTimeout(() => {
      onDismiss(toast.id, toast.dedupeKey);
    }, toast.autoDismissMs);
    return () => clearTimeout(timer);
  }, [toast.id, toast.dedupeKey, toast.autoDismissMs, paused, onDismiss]);

  const isUrgent = toast.priority === 'urgent';
  const isImportant = toast.priority === 'important';
  const isReminder = toast.kind === 'reminder';

  const borderAccent = isUrgent
    ? 'border-rose-500/45'
    : isImportant
    ? 'border-amber-500/45'
    : 'border-[var(--hv-border-accent)]';

  const iconContainerClass = isUrgent
    ? 'bg-rose-500/15 border-rose-500/35 text-rose-600 dark:text-rose-300'
    : isImportant
    ? 'bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-300'
    : 'bg-cyan-500/15 border-cyan-500/35 text-[var(--hv-accent-cyan)]';

  const actionColorClass = isUrgent
    ? 'text-rose-600 dark:text-rose-300 hover:underline'
    : isImportant
    ? 'text-amber-600 dark:text-amber-300 hover:underline'
    : 'text-[var(--hv-accent-cyan)] hover:underline';

  const Icon = isUrgent
    ? AlertTriangle
    : isReminder
    ? Clock
    : toast.priority === 'important'
    ? BellRing
    : Megaphone;

  const DirectionArrow = lang === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <motion.div
      layout
      role={isUrgent ? 'alert' : 'status'}
      aria-live={isUrgent ? 'assertive' : 'polite'}
      initial={{ opacity: 0, y: 18, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 12, scale: 0.96 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`pointer-events-auto w-full rounded-2xl aurora-card border ${borderAccent} shadow-2xl p-4 transition-colors`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${iconContainerClass}`}
        >
          <Icon className="w-5 h-5" />
        </div>

        <div className="flex-1 min-w-0">
          {toast.meta && (
            <div className="text-[11px] font-semibold text-[var(--hv-ink-muted)] truncate mb-0.5">
              {toast.meta}
            </div>
          )}
          <h4 className="text-sm font-bold text-[var(--hv-ink)] leading-snug break-words">
            {toast.title}
          </h4>
          {toast.message && (
            <p className="mt-1 text-xs text-[var(--hv-ink-secondary)] leading-relaxed break-words">
              {toast.message}
            </p>
          )}

          {toast.actionView && onNavigate && (
            <div className="mt-2.5 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onNavigate(toast.actionView!);
                  onDismiss(toast.id, toast.dedupeKey);
                }}
                className={`inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${actionColorClass}`}
              >
                <span>{toast.actionLabel || t.toastViewSchedule}</span>
                <DirectionArrow className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onDismiss(toast.id, toast.dedupeKey)}
          aria-label={t.toastCloseLabel}
          title={t.toastDismiss}
          className="w-9 h-9 -m-1 rounded-xl text-[var(--hv-ink-muted)] hover:text-[var(--hv-ink)] aurora-inset flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </motion.div>
  );
};

interface ToastContainerProps {
  toasts: AppToastNotification[];
  lang: Language;
  onDismiss: (id: string, dedupeKey?: string) => void;
  onNavigate?: (view: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  lang,
  onDismiss,
  onNavigate,
}) => {
  const seenIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let hasNew = false;
    const currentIds = new Set<string>();
    for (const toast of toasts) {
      currentIds.add(toast.id);
      if (!seenIdsRef.current.has(toast.id)) {
        hasNew = true;
      }
    }
    seenIdsRef.current = currentIds;
    if (hasNew && toasts.length > 0) {
      uiSounds.play('notification');
    }
  }, [toasts]);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-label={translations[lang].toastRecentBellLabel}
      className="fixed bottom-4 end-4 sm:bottom-6 sm:end-6 z-50 flex flex-col gap-3 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
    >
      <AnimatePresence initial={false} mode="popLayout">
        {toasts.map((toast) => (
          <ToastCard
            key={toast.id}
            toast={toast}
            lang={lang}
            onDismiss={onDismiss}
            onNavigate={onNavigate}
          />
        ))}
      </AnimatePresence>
    </div>
  );
};
