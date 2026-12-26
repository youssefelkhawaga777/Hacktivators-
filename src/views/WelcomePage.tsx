import React, { useEffect, useState } from 'react';
import { Language, PlatformStateResponse, ScheduleGroup, SubjectItem } from '../types';
import { translations } from '../translations';
import { CountdownTimer } from '../components/CountdownTimer';
import { BrandLogo } from '../components/BrandLogo';
import { subjectService } from '../services/subjectService';
import { scheduleService } from '../services/scheduleService';
import { brandingService, SiteBrandingConfig } from '../services/brandingService';
import { getGroupThemeClasses } from '../utils/groupTheme';
import { getSubjectIcon } from '../utils/subjectIcons';
import {
  enforceStrictScript,
  localizeGroupLetter,
  localizeInstructorName,
  localizeSubjectDescription,
  localizeSubjectTitle,
} from '../utils/strictLocalization';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  BookOpenCheck,
  Calendar,
  Clock,
  Cpu,
  ExternalLink,
  Layers,
  Search,
  Sparkles,
  Terminal,
  Trophy,
  User,
} from 'lucide-react';
import { motion } from 'motion/react';

interface WelcomePageProps {
  lang: Language;
  onNavigate: (view: string) => void;
  onOpenLookup: () => void;
  hasRegisteredStudent: boolean;
  platformState?: PlatformStateResponse | null;
}

export const WelcomePage: React.FC<WelcomePageProps> = ({
  lang,
  onNavigate,
  onOpenLookup,
  platformState = null,
}) => {
  const t = translations[lang];
  const isAr = lang === 'ar';
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;
  const isRecruitmentOpen = Boolean(platformState?.membership?.open);
  const hasOpenEvent = Boolean(platformState && platformState.openEventsCount > 0);
  const showDynamicAppAction = isRecruitmentOpen || hasOpenEvent;
  const primaryButtonLabel = isRecruitmentOpen
    ? isAr
      ? 'انضم للفريق'
      : 'Join the Team'
    : isAr
    ? 'انضم للفعالية'
    : 'Apply for an Event';

  const activeEvent = platformState?.activeEvent || null;
  const activeEventTitle = activeEvent
    ? (isAr ? activeEvent.nameAr || activeEvent.nameEn : activeEvent.nameEn || activeEvent.nameAr)
    : '';
  const activeEventDesc = activeEvent
    ? (isAr
        ? activeEvent.descriptionAr || activeEvent.descriptionEn
        : activeEvent.descriptionEn || activeEvent.descriptionAr)
    : '';
  const activeEventLocation = activeEvent
    ? (isAr
        ? activeEvent.locationAr || activeEvent.locationEn
        : activeEvent.locationEn || activeEvent.locationAr)
    : '';

  const activeIdentity = platformState?.activeIdentity;
  const rawBrand = activeIdentity
    ? (isAr ? activeIdentity.nameAr : activeIdentity.nameEn) || t.eventNameOnly
    : t.eventNameOnly;
  const brandDisplay = rawBrand.replace(/TEKVORY\s+Academy/gi, 'TEKVORY');

  const [subjects, setSubjects] = useState<SubjectItem[]>(() =>
    subjectService.getCachedSubjects()
  );
  const [groups, setGroups] = useState<ScheduleGroup[]>(() =>
    scheduleService.getCachedGroups()
  );
  const [siteBranding, setSiteBranding] = useState<SiteBrandingConfig>(() =>
    brandingService.getCachedBranding()
  );

  useEffect(() => {
    const unsubSubjects = subjectService.subscribeToSubjects(setSubjects);
    const unsubGroups = scheduleService.subscribeToGroups(setGroups);
    const unsubBranding = brandingService.subscribeToSiteBranding(setSiteBranding);
    return () => {
      unsubSubjects();
      unsubGroups();
      unsubBranding();
    };
  }, []);

  const groupLabels =
    groups
      .map((g) => localizeGroupLetter(g.name, lang))
      .filter(Boolean)
      .join(isAr ? '، ' : ', ') || (isAr ? 'أ، ب، ج، د' : 'A, B, C, D');

  return (
    <div className="relative overflow-hidden">
      {/* Controlled Aurora Ambient Highlights (Smooth Non-Grid Atmosphere) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 start-1/4 w-[30rem] h-[22rem] rounded-full bg-violet-500/12 dark:bg-violet-600/18 blur-[120px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-28 end-1/6 w-[28rem] h-[22rem] rounded-full bg-cyan-500/12 dark:bg-cyan-500/16 blur-[120px]"
      />

      {/* Flagship Asymmetric Hero Bento */}
      <section className="relative pt-8 pb-12 sm:pt-10 sm:pb-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Primary Identity & Action Panel */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="lg:col-span-7 aurora-card rounded-3xl p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-7 relative overflow-hidden"
            >
              <div className="space-y-6">
                {/* Identity Eyebrow + Official Logo Lockup */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <BrandLogo
                      lang={lang}
                      size="md"
                      className="ring-1 ring-cyan-500/30 shadow-lg"
                    />
                    <div>
                      <div className="flex items-center gap-2 text-xs font-bold text-[var(--hv-accent-cyan)]">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{t.eventTagline}</span>
                      </div>
                      <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-teal-300 to-violet-400 leading-tight mt-0.5">
                        {brandDisplay}
                      </h1>
                    </div>
                  </div>
                </div>

                {/* Editorial Value Proposition */}
                <p className="text-base sm:text-xl font-medium text-[var(--hv-ink-secondary)] leading-relaxed max-w-2xl">
                  {isAr
                    ? 'منصة تعليمية تكنولوجية متكاملة تجمع بين الورش التطبيقية، الجداول الذكية، إدارة الفعاليات، ومسارات TEKVORY تحت إشراف الفريق المنظم.'
                    : 'An integrated educational technology platform combining hands-on workshops, smart group scheduling, live events, and TEKVORY learning tracks.'}
                </p>

                {/* Live Metadata Cards Row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="aurora-inset rounded-2xl px-4 py-3 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
                      <Cpu className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] text-[var(--hv-ink-muted)] font-semibold">
                        {isAr ? 'المسارات المتاحة' : 'Active Tracks'}
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-[var(--hv-ink)] tabular-nums truncate">
                        {subjects.length > 0
                          ? isAr
                            ? `${subjects.length} ورش · ${groups.length} مجموعات`
                            : `${subjects.length} Workshops · ${groups.length} Groups`
                          : isAr
                          ? 'تحديث ديناميكي'
                          : 'Dynamic Curriculum'}
                      </div>
                    </div>
                  </div>

                  {activeEvent && (activeEvent.startDate || activeEvent.endDate) ? (
                    <div className="aurora-inset rounded-2xl px-4 py-3 flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-cyan-500/12 border border-cyan-500/25 text-cyan-600 dark:text-cyan-300 flex items-center justify-center shrink-0">
                        <Calendar className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] text-[var(--hv-ink-muted)] font-semibold">
                          {isAr ? 'موعد الفعالية' : 'Event Dates'}
                        </div>
                        <div className="text-xs font-bold font-mono text-[var(--hv-ink)] truncate" dir="ltr">
                          {activeEvent.startDate && activeEvent.endDate
                            ? `${activeEvent.startDate} — ${activeEvent.endDate}`
                            : activeEvent.startDate || activeEvent.endDate}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="aurora-inset rounded-2xl px-4 py-3 flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-cyan-500/12 border border-cyan-500/25 text-cyan-600 dark:text-cyan-300 flex items-center justify-center shrink-0">
                        <Layers className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] text-[var(--hv-ink-muted)] font-semibold">
                          {isAr ? 'نظام المجموعات' : 'Group System'}
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-[var(--hv-ink)] truncate">
                          {groupLabels}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeEvent && activeEventLocation ? (
                    <div className="aurora-inset rounded-2xl px-4 py-3 flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-violet-500/12 border border-violet-500/25 text-violet-600 dark:text-violet-300 flex items-center justify-center shrink-0">
                        <Clock className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] text-[var(--hv-ink-muted)] font-semibold">
                          {isAr ? 'المقر / المكان' : 'Location'}
                        </div>
                        <div className="text-xs font-bold text-[var(--hv-ink)] truncate">
                          {activeEventLocation}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="aurora-inset rounded-2xl px-4 py-3 flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-violet-500/12 border border-violet-500/25 text-violet-600 dark:text-violet-300 flex items-center justify-center shrink-0">
                        <BookOpenCheck className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] text-[var(--hv-ink-muted)] font-semibold">
                          TEKVORY
                        </div>
                        <div className="text-xs font-bold text-[var(--hv-ink)] truncate">
                          {platformState?.academy?.active
                            ? isAr
                              ? 'التسجيل متاح الآن'
                              : 'Active Programs'
                            : isAr
                            ? 'المسار الأكاديمي'
                            : 'Learning Tracks'}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Active Event Spotlight (Strictly shown ONLY when an active event exists) */}
                {activeEvent && (
                  <div className="aurora-inset rounded-2xl p-4 sm:p-5 border border-[var(--hv-border-accent)] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm sm:text-base font-black text-[var(--hv-ink)]">
                        {activeEventTitle}
                      </span>
                      {activeEvent.effectiveApplicationsOpen && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-300">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                          <span>{isAr ? 'التقديم متاح الآن' : 'Applications Open'}</span>
                        </span>
                      )}
                    </div>
                    {activeEventDesc && (
                      <p className="text-xs sm:text-sm text-[var(--hv-ink-secondary)] leading-relaxed">
                        {activeEventDesc}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--hv-ink-muted)] pt-1">
                      {(activeEvent.startDate || activeEvent.endDate) && (
                        <span className="font-mono text-[var(--hv-accent-cyan)]" dir="ltr">
                          {isAr ? 'الموعد: ' : 'Dates: '}
                          {[activeEvent.startDate, activeEvent.endDate].filter(Boolean).join(' → ')}
                        </span>
                      )}
                      {activeEvent.appCloseDate && (
                        <span className="font-mono text-[var(--hv-accent-amber)]" dir="ltr">
                          {isAr ? 'آخر موعد للتقديم: ' : 'Closes: '}
                          {activeEvent.appCloseDate.replace('T', ' ')}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Dynamic Countdown Timer */}
                <CountdownTimer lang={lang} platformState={platformState} />
              </div>

              {/* Primary CTA Cluster */}
              <div className="space-y-4 pt-2 border-t border-[var(--hv-border)]">
                <div className="flex flex-wrap items-center gap-3">
                  {showDynamicAppAction && (
                    <button
                      type="button"
                      onClick={() => onNavigate(isRecruitmentOpen ? 'membership' : 'register')}
                      className="hv-btn-primary text-sm sm:text-base"
                    >
                      <span>{primaryButtonLabel}</span>
                      <ArrowIcon className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onNavigate('workshops')}
                    className="hv-btn-secondary text-sm"
                  >
                    <span>{t.viewWorkshops}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('schedule')}
                    className="hv-btn-secondary text-sm"
                  >
                    <span>{t.viewSchedule}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('certificates')}
                    className="hv-btn-amber text-sm"
                  >
                    <Award className="w-4 h-4" />
                    <span>{t.ctaEvaluateTeachers}</span>
                  </button>
                </div>

                {/* Secondary Quick Actions (Lookup + Competition + TEKVORY) */}
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={onOpenLookup}
                    className="inline-flex items-center gap-1.5 font-bold text-[var(--hv-accent-cyan)] hover:underline cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>{t.findMyRegistration}</span>
                  </button>

                  {platformState?.competition.active && platformState.competition.url && (
                    <>
                      <span className="text-[var(--hv-ink-muted)]">·</span>
                      <a
                        href={platformState.competition.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-bold text-[var(--hv-accent-amber)] hover:underline"
                      >
                        <Trophy className="w-3.5 h-3.5" />
                        <span>
                          {(isAr
                            ? platformState.competition.nameAr || platformState.competition.nameEn
                            : platformState.competition.nameEn || platformState.competition.nameAr) ||
                            t.navCompetition}
                        </span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </>
                  )}

                  {platformState?.academy.active && (
                    <>
                      <span className="text-[var(--hv-ink-muted)]">·</span>
                      <button
                        type="button"
                        onClick={() => onNavigate('academy')}
                        className="inline-flex items-center gap-1.5 font-bold text-[var(--hv-accent-violet)] hover:underline cursor-pointer"
                      >
                        <BookOpenCheck className="w-3.5 h-3.5" />
                        <span>{t.navAcademy}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </motion.div>

            {/* Official Visual Showcase Bento Panel */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08 }}
              className="lg:col-span-5 aurora-card rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[var(--hv-accent-cyan)]" />
                  <h2 className="text-sm sm:text-base font-bold text-[var(--hv-ink)]">
                    {isAr ? 'الواجهة البصرية الرسمية' : 'Official Visual Showcase'}
                  </h2>
                </div>
                <span className="text-[11px] font-semibold text-[var(--hv-ink-muted)]">
                  {brandDisplay}
                </span>
              </div>

              <div className="relative flex-1 min-h-[260px] lg:min-h-[340px] rounded-2xl aurora-inset flex items-center justify-center overflow-hidden p-5">
                {siteBranding.homepageImageDataUrl ? (
                  <img
                    src={siteBranding.homepageImageDataUrl}
                    alt={isAr ? 'الصورة الرسمية للفعالية' : 'Official Event Showcase Image'}
                    referrerPolicy="no-referrer"
                    fetchPriority="high"
                    decoding="async"
                    className="max-w-full max-h-[360px] w-auto h-auto object-contain rounded-xl shadow-lg"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-center gap-4">
                    <BrandLogo lang={lang} size="hero" />
                    <div className="space-y-1">
                      <div className="text-xl sm:text-2xl font-black text-[var(--hv-ink)] tracking-wide">
                        {t.eventNameOnly}
                      </div>
                      <p className="text-xs sm:text-sm text-[var(--hv-accent-cyan)] font-semibold">
                        {t.eventTagline}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-1 text-center">
                <div className="aurora-inset rounded-xl py-2.5 px-2">
                  <div className="text-lg font-black text-[var(--hv-ink)] tabular-nums">
                    {subjects.length || 4}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--hv-ink-muted)]">
                    {isAr ? 'ورش عملية' : 'Workshops'}
                  </div>
                </div>
                <div className="aurora-inset rounded-xl py-2.5 px-2">
                  <div className="text-lg font-black text-[var(--hv-accent-cyan)] tabular-nums">
                    {groups.length || 4}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--hv-ink-muted)]">
                    {isAr ? 'مجموعات' : 'Groups'}
                  </div>
                </div>
                <div className="aurora-inset rounded-xl py-2.5 px-2">
                  <div className="text-lg font-black text-[var(--hv-accent-violet)] tabular-nums">
                    3
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--hv-ink-muted)]">
                    {isAr ? 'مراحل دراسية' : 'Stages'}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Dynamic Main Subjects Bento Section */}
      <section className="py-12 sm:py-16 border-t border-[var(--hv-border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <span className="text-xs font-bold text-[var(--hv-accent-cyan)]">
                {t.eventNameOnly} · {t.eventTagline}
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-[var(--hv-ink)] mt-1">
                {isAr ? 'المواد الرئيسية' : 'Main Subjects'}
              </h2>
              <p className="text-sm text-[var(--hv-ink-muted)] mt-1 max-w-2xl">
                {isAr
                  ? 'مسارات Hacktivators الأساسية لتعزيز الأمان الرقمي، الوعي التقني، مهارات العرض، ومعرفة مكونات الكمبيوتر'
                  : 'Core tracks of Hacktivators updated live from the platform database'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('workshops')}
              className="hv-btn-secondary text-xs shrink-0 self-start sm:self-auto"
            >
              <span>{t.viewWorkshops}</span>
              <ArrowIcon className="w-3.5 h-3.5" />
            </button>
          </div>

          {subjects.length === 0 ? (
            <div className="max-w-xl mx-auto py-12 px-6 text-center aurora-card border-dashed rounded-2xl space-y-3">
              <div className="w-12 h-12 rounded-xl aurora-inset text-[var(--hv-accent-cyan)] flex items-center justify-center mx-auto">
                <BookOpen className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-[var(--hv-ink)]">
                {isAr ? 'لا توجد مواد رئيسية مضافة حالياً' : 'No Main Subjects Listed Yet'}
              </h3>
              <p className="text-xs text-[var(--hv-ink-muted)] leading-relaxed">
                {isAr
                  ? 'يتم حالياً تحديث قائمة المواد والورش الدراسية من لوحة تحكم الإدارة. ترقبوا الإعلان قريباً.'
                  : 'Main subjects are currently being updated by the administration. Check back soon or explore the live event schedule.'}
              </p>
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 ${
                subjects.length === 1
                  ? 'max-w-xl mx-auto'
                  : subjects.length === 2
                  ? 'md:grid-cols-2'
                  : subjects.length === 4
                  ? 'md:grid-cols-2 lg:grid-cols-4'
                  : 'md:grid-cols-2 lg:grid-cols-3'
              } gap-5`}
            >
              {subjects.map((subj, idx) => {
                const theme = getGroupThemeClasses(subj.color);
                const IconComp = getSubjectIcon(subj.icon);
                const displayTitle = localizeSubjectTitle(subj, lang);
                const displayDesc = localizeSubjectDescription(subj, lang);
                const displayInstructor = localizeInstructorName(subj.instructor, lang);
                const cleanTools = (subj.tools || [])
                  .map((tool) => enforceStrictScript(tool, lang))
                  .filter(Boolean);

                return (
                  <motion.div
                    key={subj.id}
                    whileHover={{ y: -4 }}
                    transition={{ duration: 0.18 }}
                    className={`aurora-card border ${theme.cardBorder} rounded-2xl p-6 relative overflow-hidden group flex flex-col justify-between`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <div
                          className={`w-12 h-12 rounded-xl ${theme.bgSoft} border ${theme.cardBorder} flex items-center justify-center ${theme.text} group-hover:scale-105 transition-transform`}
                        >
                          <IconComp className="w-6 h-6" />
                        </div>
                        <span className={`text-xs font-mono font-bold tabular-nums ${theme.text}`}>
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                      </div>

                      <h3 className="text-lg font-bold text-[var(--hv-ink)] mb-2">
                        {displayTitle}
                      </h3>
                      <p className="text-xs sm:text-sm text-[var(--hv-ink-secondary)] leading-relaxed mb-4">
                        {displayDesc}
                      </p>
                    </div>

                    {(displayInstructor || cleanTools.length > 0) && (
                      <div className="space-y-2 border-t border-[var(--hv-border)] pt-3">
                        {displayInstructor && (
                          <div className="flex items-center gap-1.5 text-xs text-[var(--hv-ink-secondary)]">
                            <User className={`w-3.5 h-3.5 shrink-0 ${theme.text}`} />
                            <span>{displayInstructor}</span>
                          </div>
                        )}
                        {cleanTools.length > 0 && (
                          <div className="text-[11px] font-mono text-[var(--hv-ink-muted)] truncate">
                            {cleanTools.join(' · ')}
                          </div>
                        )}
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Advanced Workshops Overview */}
      {subjects.length > 0 && (
        <section className="py-12 sm:py-16 border-t border-[var(--hv-border)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="aurora-card rounded-3xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--hv-border)] pb-5">
                <div>
                  <span className="text-xs font-bold text-[var(--hv-accent-violet)]">
                    {t.eventNameOnly}
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-black text-[var(--hv-ink)] mt-0.5">
                    {t.advancedWorkshopsTitle}
                  </h2>
                  <p className="text-sm text-[var(--hv-ink-muted)] mt-1">
                    {isAr
                      ? `${subjects.length || 4} ورش تطبيقية متخصصة تدور بين ${groups.length || 4} مجموعات`
                      : `${subjects.length || 4} specialized hands-on workshops rotating across ${groups.length || 4} groups`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('schedule')}
                  className="hv-btn-secondary text-xs shrink-0 self-start sm:self-auto"
                >
                  <Calendar className="w-4 h-4 text-[var(--hv-accent-cyan)]" />
                  <span>{t.viewSchedule}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {subjects.map((subj, idx) => {
                  const theme = getGroupThemeClasses(subj.color);
                  const IconComp = getSubjectIcon(subj.icon);
                  const displayTitle = localizeSubjectTitle(subj, lang);
                  const displayDesc = localizeSubjectDescription(subj, lang);
                  return (
                    <div
                      key={`adv_${subj.id}`}
                      className={`aurora-inset border ${theme.cardBorder} rounded-2xl p-5 flex items-start gap-4 hover:border-[var(--hv-border-accent)] transition-all`}
                    >
                      <div
                        className={`w-11 h-11 rounded-xl ${theme.bgSoft} border ${theme.cardBorder} flex items-center justify-center ${theme.text} shrink-0`}
                      >
                        <IconComp className="w-5 h-5" />
                      </div>
                      <div className="space-y-1 min-w-0 flex-1">
                        <span className={`text-[11px] font-mono font-bold ${theme.text}`}>
                          {isAr ? `الورشة المتقدمة ${idx + 1}` : `Advanced Workshop ${idx + 1}`}
                        </span>
                        <h3 className="text-base sm:text-lg font-bold text-[var(--hv-ink)]">
                          {displayTitle}
                        </h3>
                        <p className="text-xs sm:text-sm text-[var(--hv-ink-secondary)] leading-relaxed">
                          {displayDesc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Platform Pillars */}
      <section className="py-12 border-t border-[var(--hv-border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="aurora-card rounded-2xl p-6 space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/12 border border-cyan-500/25 text-[var(--hv-accent-cyan)] flex items-center justify-center">
                <Terminal className="w-5 h-5" />
              </div>
              <h4 className="text-base font-bold text-[var(--hv-ink)]">
                {isAr ? 'تطبيق عملي وشرح مبسط' : 'Practical & Interactive'}
              </h4>
              <p className="text-xs text-[var(--hv-ink-muted)] leading-relaxed">
                {isAr
                  ? 'اكتشف أساسيات الأمان الرقمي والذكاء الاصطناعي ومكونات الحاسوب ومهارات العرض'
                  : 'Explore digital safety, AI risks, presentation skills, and PC internals'}
              </p>
            </div>

            <div className="aurora-card rounded-2xl p-6 space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-violet-500/12 border border-violet-500/25 text-[var(--hv-accent-violet)] flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <h4 className="text-base font-bold text-[var(--hv-ink)]">
                {isAr ? 'توزيع متوازن ومدروس' : 'Balanced Groups'}
              </h4>
              <p className="text-xs text-[var(--hv-ink-muted)] leading-relaxed">
                {isAr
                  ? `مجموعات ذكية (${groupLabels}) تضمن حضور جميع الورش بالتناوب`
                  : `Automated balancing across active groups (${groupLabels})`}
              </p>
            </div>

            <div className="aurora-card rounded-2xl p-6 space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-[var(--hv-accent-emerald)] flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <h4 className="text-base font-bold text-[var(--hv-ink)]">{t.eventTagline}</h4>
              <p className="text-xs text-[var(--hv-ink-muted)] leading-relaxed">
                {isAr
                  ? 'تحت إشراف الفريق المنظم والتقني للمساعدة وبناء مهارات المستقبل'
                  : 'Guided by the organizing and technical mentoring team'}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
