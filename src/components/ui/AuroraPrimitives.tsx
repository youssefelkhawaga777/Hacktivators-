import React from 'react';
import { Download, Loader2, X } from 'lucide-react';

export const AuroraCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  accent?: 'none' | 'cyan' | 'violet' | 'emerald' | 'amber';
}> = ({ children, className = '', accent = 'none' }) => {
  const accentRing =
    accent === 'cyan'
      ? 'border-cyan-500/35'
      : accent === 'violet'
      ? 'border-violet-500/35'
      : accent === 'emerald'
      ? 'border-emerald-500/35'
      : accent === 'amber'
      ? 'border-amber-500/35'
      : '';

  return (
    <div className={`aurora-card rounded-2xl p-5 sm:p-6 transition-colors ${accentRing} ${className}`}>
      {children}
    </div>
  );
};

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  eyebrow?: string;
}> = ({ title, subtitle, icon, action, eyebrow }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--hv-border)]">
    <div className="flex items-start gap-3.5 min-w-0">
      {icon && (
        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan-500/15 via-violet-500/15 to-teal-500/15 border border-[var(--hv-border-accent)] flex items-center justify-center text-[var(--hv-accent-cyan)] shrink-0">
          {icon}
        </div>
      )}
      <div className="min-w-0">
        {eyebrow && (
          <div className="text-[11px] font-bold tracking-wider uppercase text-[var(--hv-accent-cyan)] mb-0.5">
            {eyebrow}
          </div>
        )}
        <h1 className="text-xl sm:text-2xl font-extrabold text-[var(--hv-ink)] tracking-tight leading-snug">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs sm:text-sm text-[var(--hv-ink-muted)] mt-1 leading-relaxed max-w-2xl">
            {subtitle}
          </p>
        )}
      </div>
    </div>
    {action && <div className="flex items-center gap-2 shrink-0 flex-wrap">{action}</div>}
  </div>
);

export const StatusIndicator: React.FC<{
  label: string;
  tone?: 'emerald' | 'cyan' | 'amber' | 'rose' | 'violet' | 'slate';
}> = ({ label, tone = 'slate' }) => {
  const dotClass =
    tone === 'emerald'
      ? 'bg-emerald-500 dark:bg-emerald-400'
      : tone === 'cyan'
      ? 'bg-cyan-500 dark:bg-cyan-400'
      : tone === 'amber'
      ? 'bg-amber-500 dark:bg-amber-400'
      : tone === 'rose'
      ? 'bg-rose-500 dark:bg-rose-400'
      : tone === 'violet'
      ? 'bg-violet-500 dark:bg-violet-400'
      : 'bg-slate-400';

  const textClass =
    tone === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-300'
      : tone === 'cyan'
      ? 'text-cyan-700 dark:text-cyan-300'
      : tone === 'amber'
      ? 'text-amber-700 dark:text-amber-300'
      : tone === 'rose'
      ? 'text-rose-700 dark:text-rose-300'
      : tone === 'violet'
      ? 'text-violet-700 dark:text-violet-300'
      : 'text-[var(--hv-ink-secondary)]';

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap ${textClass}`}>
      <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
      <span>{label}</span>
    </span>
  );
};

export const MetricTile: React.FC<{
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  sublabel?: string;
  tone?: 'cyan' | 'violet' | 'emerald' | 'amber' | 'rose';
}> = ({ label, value, icon, sublabel, tone = 'cyan' }) => {
  const toneBorder =
    tone === 'emerald'
      ? 'border-emerald-500/30'
      : tone === 'violet'
      ? 'border-violet-500/30'
      : tone === 'amber'
      ? 'border-amber-500/30'
      : tone === 'rose'
      ? 'border-rose-500/30'
      : 'border-cyan-500/30';

  return (
    <div className={`aurora-card rounded-2xl p-4 sm:p-5 border ${toneBorder}`}>
      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--hv-ink-muted)] mb-2">
        <span className="truncate">{label}</span>
        {icon && <span className="shrink-0 opacity-85">{icon}</span>}
      </div>
      <div className="text-2xl sm:text-3xl font-black text-[var(--hv-ink)] tabular-nums leading-none">
        {value}
      </div>
      {sublabel && (
        <div className="text-[11px] text-[var(--hv-ink-muted)] mt-2 truncate">{sublabel}</div>
      )}
    </div>
  );
};

export const ModalShell: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidth = 'max-w-lg', children }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className={`aurora-card w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-2xl p-5 sm:p-6 space-y-4`}>
        <div className="flex items-start justify-between gap-3 border-b border-[var(--hv-border)] pb-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-[var(--hv-ink)]">{title}</h3>
            {subtitle && (
              <p className="text-xs text-[var(--hv-ink-muted)] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl aurora-inset hover:border-[var(--hv-border-accent)] text-[var(--hv-ink-secondary)] cursor-pointer transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="aurora-card rounded-2xl p-8 text-center space-y-3">
    {icon && (
      <div className="w-12 h-12 rounded-2xl aurora-inset flex items-center justify-center text-[var(--hv-accent-cyan)] mx-auto">
        {icon}
      </div>
    )}
    <h3 className="text-sm sm:text-base font-bold text-[var(--hv-ink)]">{title}</h3>
    {description && (
      <p className="text-xs text-[var(--hv-ink-muted)] max-w-md mx-auto leading-relaxed">
        {description}
      </p>
    )}
    {action && <div className="pt-2">{action}</div>}
  </div>
);

export const LoadingState: React.FC<{ label?: string }> = ({ label }) => (
  <div className="py-12 flex flex-col items-center justify-center gap-3 text-[var(--hv-ink-muted)]">
    <Loader2 className="w-7 h-7 text-[var(--hv-accent-cyan)] animate-spin" />
    {label && <span className="text-xs font-medium">{label}</span>}
  </div>
);

export const PWAInstallButton: React.FC<{ lang: 'ar' | 'en'; compact?: boolean }> = ({
  lang,
  compact = false,
}) => {
  const [deferredPrompt, setDeferredPrompt] = React.useState<any>(null);
  const [installed, setInstalled] = React.useState(false);

  React.useEffect(() => {
    const isStandalone =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone);
    if (isStandalone) {
      setInstalled(true);
      return;
    }
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed || !deferredPrompt) return null;

  const handleInstall = async () => {
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        setInstalled(true);
      }
      setDeferredPrompt(null);
    } catch {
      // ignore prompt cancellation
    }
  };

  return (
    <button
      type="button"
      onClick={handleInstall}
      className="min-h-[38px] flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-600 dark:text-emerald-300 transition-colors cursor-pointer whitespace-nowrap"
      title={lang === 'ar' ? 'تثبيت التطبيق على الجهاز' : 'Install App on Device'}
    >
      <Download className="w-3.5 h-3.5" />
      {!compact && <span>{lang === 'ar' ? 'تثبيت التطبيق' : 'Install App'}</span>}
    </button>
  );
};
