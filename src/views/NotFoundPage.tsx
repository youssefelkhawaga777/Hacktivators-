import React from 'react';
import { Language } from '../types';
import { BookOpenCheck, CalendarRange, Compass, HelpCircle, Home, Layers } from 'lucide-react';

interface NotFoundPageProps {
  lang: Language;
  onNavigate: (view: string) => void;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({ lang, onNavigate }) => {
  const isAr = lang === 'ar';

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24 text-center space-y-6">
      <div className="aurora-card border-[var(--hv-border-accent)] rounded-3xl p-8 sm:p-12 space-y-5">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-cyan-500/12 border border-cyan-500/30 flex items-center justify-center text-[var(--hv-accent-cyan)]">
          <Compass className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="text-3xl sm:text-4xl font-black text-[var(--hv-ink)]">
            {isAr ? 'الصفحة غير موجودة (404)' : 'Page Not Found (404)'}
          </h1>
          <p className="text-sm sm:text-base text-[var(--hv-ink-secondary)] max-w-lg mx-auto leading-relaxed">
            {isAr
              ? 'عذراً، الرابط الذي تحاول زيارته غير متاح أو ربما تم نقله. يمكنك العودة إلى الصفحة الرئيسية أو استكشاف الأقسام الرئيسية لمنصة Hacktivators.'
              : 'Sorry, the page you requested does not exist or may have been moved. Return home or jump to one of the main Hacktivators sections below.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('welcome')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 via-teal-500 to-violet-600 text-white text-xs font-bold cursor-pointer hover:brightness-110 transition-all"
          >
            <Home className="w-4 h-4" />
            <span>{isAr ? 'العودة للرئيسية' : 'Back to Home'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('events')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl aurora-inset hover:border-[var(--hv-border-accent)] text-[var(--hv-ink)] text-xs font-bold cursor-pointer"
          >
            <CalendarRange className="w-4 h-4 text-[var(--hv-accent-cyan)]" />
            <span>{isAr ? 'الفعاليات' : 'Events'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('workshops')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl aurora-inset hover:border-[var(--hv-border-accent)] text-[var(--hv-ink)] text-xs font-bold cursor-pointer"
          >
            <Layers className="w-4 h-4 text-[var(--hv-accent-cyan)]" />
            <span>{isAr ? 'الورش' : 'Workshops'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('academy')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl aurora-inset hover:border-[var(--hv-border-accent)] text-[var(--hv-ink)] text-xs font-bold cursor-pointer"
          >
            <BookOpenCheck className="w-4 h-4 text-[var(--hv-accent-violet)]" />
            <span>TEKVORY</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('faq')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl aurora-inset hover:border-[var(--hv-border-accent)] text-[var(--hv-ink)] text-xs font-bold cursor-pointer"
          >
            <HelpCircle className="w-4 h-4 text-[var(--hv-accent-emerald)]" />
            <span>{isAr ? 'الأسئلة الشائعة' : 'FAQ'}</span>
          </button>
        </div>
      </div>
    </section>
  );
};
