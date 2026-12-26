import React from 'react';
import { Language, PlatformStateResponse } from '../types';
import { translations } from '../translations';
import { BrandLogo } from './BrandLogo';
import { Calendar, Clock, MapPin } from 'lucide-react';

interface FooterProps {
  lang: Language;
  onOpenAdminLogin: () => void;
  onNavigate?: (view: string) => void;
  platformState?: PlatformStateResponse | null;
}

export const Footer: React.FC<FooterProps> = ({
  lang,
  onOpenAdminLogin,
  onNavigate,
  platformState = null,
}) => {
  const t = translations[lang];
  const isAr = lang === 'ar';
  const activeIdentity = platformState?.activeIdentity;
  const rawBrand = activeIdentity
    ? (isAr ? activeIdentity.nameAr : activeIdentity.nameEn) || t.eventNameOnly
    : t.eventNameOnly;
  const brandDisplay = rawBrand.replace(/TEKVORY\s+Academy/gi, 'TEKVORY');

  const activeEvent = platformState?.activeEvent || null;
  const activeEventLocation = activeEvent
    ? isAr
      ? activeEvent.locationAr || activeEvent.locationEn
      : activeEvent.locationEn || activeEvent.locationAr
    : '';
  const activeEventDates = activeEvent
    ? activeEvent.startDate && activeEvent.endDate
      ? `${activeEvent.startDate} — ${activeEvent.endDate}`
      : activeEvent.startDate || activeEvent.endDate || ''
    : '';

  return (
    <footer className="mt-auto border-t border-[var(--hv-border)] aurora-glass text-[var(--hv-ink-muted)] text-xs relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 relative">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-center border-b border-[var(--hv-border)] pb-8">
          {/* Brand */}
          <div className="space-y-2 text-center md:text-start">
            <div className="flex items-center justify-center md:justify-start gap-2.5">
              <BrandLogo lang={lang} size="xs" />
              <span className="text-base font-black tracking-wide text-[var(--hv-ink)]">
                {brandDisplay}
              </span>
            </div>
            <p className="text-[var(--hv-ink-secondary)] font-semibold text-xs">
              {t.platformTagline}
            </p>
            <p className="text-[var(--hv-ink-muted)] text-[11px] leading-relaxed max-w-sm mx-auto md:mx-0">
              {t.footerMotto}
            </p>
          </div>

          {/* Dynamic Event Quick Meta */}
          <div className="flex flex-col items-center justify-center gap-2 text-[var(--hv-ink-muted)] text-[11px]">
            {activeEvent ? (
              <>
                {activeEventDates && (
                  <div className="flex items-center gap-1.5 text-[var(--hv-ink-secondary)] font-mono" dir="ltr">
                    <Calendar className="w-3.5 h-3.5 text-[var(--hv-accent-cyan)]" />
                    <span>{activeEventDates}</span>
                  </div>
                )}
                {activeEvent.appCloseDate && (
                  <div className="flex items-center gap-1.5 text-[var(--hv-ink-secondary)]">
                    <Clock className="w-3.5 h-3.5 text-[var(--hv-accent-violet)]" />
                    <span>
                      {isAr
                        ? `إغلاق التقديم: ${activeEvent.appCloseDate.replace('T', ' ')}`
                        : `Applications close: ${activeEvent.appCloseDate.replace('T', ' ')}`}
                    </span>
                  </div>
                )}
                {activeEventLocation && (
                  <div className="flex items-center gap-1.5 text-[var(--hv-ink-muted)]">
                    <MapPin className="w-3.5 h-3.5 text-[var(--hv-accent-emerald)]" />
                    <span>{activeEventLocation}</span>
                  </div>
                )}
              </>
            ) : (
              <div className="flex items-center gap-1.5 text-[var(--hv-ink-secondary)]">
                <MapPin className="w-3.5 h-3.5 text-[var(--hv-accent-emerald)]" />
                <span>
                  {isAr
                    ? 'منصة التكنولوجيا والتعليم التطبيقي'
                    : 'Applied Technology & Educational Innovation Platform'}
                </span>
              </div>
            )}

            {onNavigate && (
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1.5">
                <a
                  href="/about"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('about');
                  }}
                  className="text-[var(--hv-ink-secondary)] hover:text-[var(--hv-accent-cyan)] transition-colors cursor-pointer"
                >
                  {isAr ? 'عن المنصة' : 'About'}
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="/programs"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('programs');
                  }}
                  className="text-[var(--hv-ink-secondary)] hover:text-[var(--hv-accent-cyan)] transition-colors cursor-pointer"
                >
                  {isAr ? 'البرامج' : 'Programs'}
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="/faq"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('faq');
                  }}
                  className="text-[var(--hv-ink-secondary)] hover:text-[var(--hv-accent-cyan)] transition-colors cursor-pointer"
                >
                  {isAr ? 'الأسئلة الشائعة' : 'FAQ'}
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="/events"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('events');
                  }}
                  className="text-[var(--hv-ink-secondary)] hover:text-[var(--hv-ink)] transition-colors cursor-pointer"
                >
                  {t.navEvents}
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="/tekvory"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('academy');
                  }}
                  className="text-[var(--hv-ink-secondary)] hover:text-[var(--hv-ink)] transition-colors cursor-pointer font-semibold"
                >
                  TEKVORY
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="/team"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('team');
                  }}
                  className="text-[var(--hv-ink-secondary)] hover:text-[var(--hv-ink)] transition-colors cursor-pointer"
                >
                  {t.navTeam}
                </a>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('certificates')}
                  className="text-[var(--hv-accent-cyan)] hover:underline transition-colors cursor-pointer font-semibold"
                >
                  {t.navEvaluations}
                </button>
              </div>
            )}
          </div>

          {/* Inspirational Note */}
          <div className="text-center md:text-end space-y-2">
            <p className="text-[var(--hv-ink-secondary)] text-xs italic">
              {isAr
                ? '"الإبداع يبدأ بفكرة، والتكنولوجيا تحولها إلى واقع"'
                : '"Creativity begins with an idea; technology transforms it into reality."'}
            </p>
            <p className="text-[var(--hv-ink-muted)] text-[11px]">{t.allRightsReserved}</p>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-[var(--hv-ink-muted)]">
          <span>
            {isAr
              ? 'منصة التكنولوجيا التعليمية والابتكار · HACKTIVATORS'
              : 'Educational Technology & Innovation Platform · HACKTIVATORS'}
          </span>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenAdminLogin}
              className="text-[var(--hv-ink-muted)] hover:text-[var(--hv-accent-cyan)] transition-colors cursor-pointer text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded px-2 py-1"
              title={isAr ? 'بوابة الأعضاء والإدارة' : 'Member & Admin Portal'}
            >
              {t.adminHiddenLink}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
