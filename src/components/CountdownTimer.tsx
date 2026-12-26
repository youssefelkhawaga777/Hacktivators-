import React, { useEffect, useState } from 'react';
import { Language, PlatformStateResponse } from '../types';
import { translations } from '../translations';
import { countdownService, CountdownConfig } from '../services/countdownService';
import { Calendar, Clock, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

interface CountdownTimerProps {
  lang: Language;
  platformState?: PlatformStateResponse | null;
}

export const CountdownTimer: React.FC<CountdownTimerProps> = ({ lang, platformState = null }) => {
  const t = translations[lang];

  const [config, setConfig] = useState<CountdownConfig>(() =>
    countdownService.getCachedCountdown()
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const unsub = countdownService.subscribeToCountdownConfig((next) => {
      setConfig(next);
      setNowMs(Date.now());
    });
    return () => unsub();
  }, []);

  const activeEventStartMs = React.useMemo(() => {
    const startDate = platformState?.activeEvent?.startDate;
    if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return 0;
    const parsed = Date.parse(`${startDate}T00:00:00+02:00`);
    return Number.isFinite(parsed) ? parsed : 0;
  }, [platformState?.activeEvent?.startDate]);

  const effectiveTargetTimestamp =
    config.enabled && config.targetTimestamp && config.targetTimestamp > nowMs
      ? config.targetTimestamp
      : activeEventStartMs > nowMs
      ? activeEventStartMs
      : 0;

  useEffect(() => {
    if (!effectiveTargetTimestamp) {
      return;
    }

    const updateNow = () => {
      setNowMs(Date.now());
    };

    updateNow();
    const interval = setInterval(updateNow, 1000);
    return () => clearInterval(interval);
  }, [effectiveTargetTimestamp]);

  const hasRunningEvent = Boolean(platformState?.hasRunningEvent);
  const runningEventTitle = platformState?.runningEvent
    ? lang === 'ar'
      ? platformState.runningEvent.nameAr || platformState.runningEvent.nameEn
      : platformState.runningEvent.nameEn || platformState.runningEvent.nameAr
    : '';

  const hasScheduledFutureCountdown = Boolean(
    effectiveTargetTimestamp && effectiveTargetTimestamp - nowMs > 0
  );

  // Only show the active event banner if an actual event is created, active, and within configured dates
  if (!hasScheduledFutureCountdown) {
    if (!hasRunningEvent) {
      return null;
    }
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="aurora-inset border border-emerald-500/40 rounded-2xl p-5 text-center relative overflow-hidden"
      >
        <div className="flex items-center justify-center gap-2 text-emerald-600 dark:text-emerald-300 font-bold mb-1.5">
          <Sparkles className="w-4 h-4" />
          <span className="text-xs sm:text-sm tracking-wide">
            {runningEventTitle || (lang === 'ar' ? 'انطلقت الفعالية الآن' : 'Event Started')}
          </span>
        </div>
        <p className="text-sm sm:text-base font-extrabold text-[var(--hv-ink)]">
          {t.eventInProgress}
        </p>
      </motion.div>
    );
  }

  const diff = effectiveTargetTimestamp - nowMs;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((diff % (1000 * 60)) / 1000);

  const targetDateFormatted = new Date(effectiveTargetTimestamp).toLocaleString(
    lang === 'ar' ? 'ar-EG' : 'en-US',
    {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--hv-accent-cyan)]">
        <span className="flex items-center gap-1.5">
          <Clock className="w-4 h-4" />
          <span>{t.countdownLabel}</span>
        </span>
        <span className="flex items-center gap-1.5 text-[11px] text-[var(--hv-ink-muted)]">
          <Calendar className="w-3.5 h-3.5" />
          <span>{targetDateFormatted}</span>
        </span>
      </div>

      <div className="grid grid-cols-4 gap-2 sm:gap-3">
        {[
          { label: t.days, val: days },
          { label: t.hours, val: hours },
          { label: t.minutes, val: minutes },
          { label: t.seconds, val: seconds },
        ].map((unit, idx) => {
          const valStr = String(unit.val).padStart(2, '0');
          return (
            <div
              key={idx}
              className="aurora-inset border border-[var(--hv-border)] hover:border-[var(--hv-border-accent)] rounded-2xl p-3 text-center relative overflow-hidden group transition-colors"
            >
              <div className="h-8 sm:h-10 flex items-center justify-center overflow-hidden">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={valStr}
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.2 }}
                    className="text-xl sm:text-3xl font-black font-mono tabular-nums text-[var(--hv-ink)] group-hover:text-[var(--hv-accent-cyan)] transition-colors"
                  >
                    {valStr}
                  </motion.span>
                </AnimatePresence>
              </div>
              <div className="text-[10px] sm:text-xs font-semibold text-[var(--hv-ink-muted)] mt-1">
                {unit.label}
              </div>
              <div className="absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-500/60 to-transparent opacity-60" />
            </div>
          );
        })}
      </div>
    </div>
  );
};
