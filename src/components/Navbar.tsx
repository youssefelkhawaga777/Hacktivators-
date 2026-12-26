import React, { useEffect, useRef, useState } from 'react';
import { Language, PlatformStateResponse, ThemeMode } from '../types';
import { translations } from '../translations';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './ui/AuroraPrimitives';
import { uiSounds, UiSoundSettings } from '../services/uiSoundEffects';
import {
  Award,
  Bell,
  BookOpenCheck,
  Calendar,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Home,
  Images,
  Layers,
  Monitor,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Ticket,
  Trophy,
  UserCheck,
  UserCircle2,
  UserPlus,
  Users,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';

interface NavbarProps {
  currentView: string;
  onNavigate: (view: string) => void;
  lang: Language;
  onToggleLang: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  smartBoardMode?: boolean;
  onToggleSmartBoard?: () => void;
  hasRegisteredStudent: boolean;
  isAdminAuthenticated?: boolean;
  staffUser?: { displayName: string; role: string } | null;
  onOpenPortalLogin?: () => void;
  onOpenNotifications?: () => void;
  platformState?: PlatformStateResponse | null;
}

interface NavCardItem {
  id: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  tone: 'cyan' | 'violet' | 'emerald' | 'amber' | 'sky';
  statusText?: string;
  highlight?: boolean;
  externalUrl?: string;
}

const TONE_ICON_BOX: Record<NavCardItem['tone'], string> = {
  cyan: 'bg-cyan-500/12 text-cyan-500 dark:text-cyan-300 border-cyan-500/25',
  violet: 'bg-violet-500/12 text-violet-600 dark:text-violet-300 border-violet-500/25',
  emerald: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border-emerald-500/25',
  amber: 'bg-amber-500/14 text-amber-600 dark:text-amber-300 border-amber-500/30',
  sky: 'bg-sky-500/12 text-sky-600 dark:text-sky-300 border-sky-500/25',
};

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onNavigate,
  lang,
  onToggleLang,
  theme = 'dark',
  onToggleTheme,
  smartBoardMode = false,
  onToggleSmartBoard,
  hasRegisteredStudent,
  isAdminAuthenticated = false,
  staffUser = null,
  onOpenPortalLogin,
  onOpenNotifications,
  platformState = null,
}) => {
  const t = translations[lang];
  const isAr = lang === 'ar';
  const railRef = useRef<HTMLDivElement | null>(null);
  const soundMenuRef = useRef<HTMLDivElement | null>(null);
  const [soundMenuOpen, setSoundMenuOpen] = useState(false);
  const [soundSettings, setSoundSettings] = useState<UiSoundSettings>(() =>
    uiSounds.getSettings()
  );

  useEffect(() => {
    setSoundSettings(uiSounds.getSettings());
    return uiSounds.subscribe(setSoundSettings);
  }, []);

  useEffect(() => {
    if (!soundMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (soundMenuRef.current && !soundMenuRef.current.contains(event.target as Node)) {
        setSoundMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSoundMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [soundMenuOpen]);

  const isSoundActive = soundSettings.enabled && soundSettings.volume > 0;
  const soundVolumePercent = Math.round(soundSettings.volume * 100);

  const activeIdentity = platformState?.activeIdentity;
  const rawBrandDisplay = activeIdentity
    ? (isAr ? activeIdentity.nameAr : activeIdentity.nameEn) || t.eventNameOnly
    : t.eventNameOnly;
  const brandDisplay = rawBrandDisplay.replace(/TEKVORY\s+Academy/gi, 'TEKVORY');
  const hideJoinHeaderText =
    /^\s*join\s+(to\s+)?hacktivators\s*$/i.test(brandDisplay) ||
    /^\s*انضم\s+(إلى|لـ?|ل)\s*هاكتيفيتورز\s*$/i.test(brandDisplay);

  const isRecruitmentOpen = Boolean(platformState?.membership?.open);
  const hasOpenEvent = Boolean(platformState && platformState.openEventsCount > 0);
  const showDynamicAppAction = isRecruitmentOpen || hasOpenEvent;
  const dynamicAppLabel = isRecruitmentOpen
    ? isAr
      ? 'انضم للفريق'
      : 'Join the Team'
    : isAr
    ? 'انضم للفعالية'
    : 'Apply for an Event';

  const hasActiveCompetition =
    Boolean(platformState?.competition?.active) && Boolean(platformState?.competition?.url);

  const competitionLabel =
    (isAr
      ? platformState?.competition?.nameAr || platformState?.competition?.nameEn
      : platformState?.competition?.nameEn || platformState?.competition?.nameAr) ||
    t.navCompetition;

  // Preserve EVERY existing destination without omission or invention
  const navCards: NavCardItem[] = [
    {
      id: 'welcome',
      label: t.navHome,
      icon: Home,
      tone: 'cyan',
    },
    ...(hasOpenEvent && !isRecruitmentOpen
      ? [
          {
            id: 'register',
            label: dynamicAppLabel,
            icon: UserPlus,
            tone: 'emerald' as const,
            statusText: isAr ? 'مفتوح' : 'Open',
            highlight: true,
          },
        ]
      : []),
    {
      id: 'workshops',
      label: t.navWorkshops,
      icon: Layers,
      tone: 'sky',
    },
    {
      id: 'schedule',
      label: t.navSchedule,
      icon: Calendar,
      tone: 'cyan',
    },
    {
      id: 'dashboard',
      label: t.navDashboard,
      icon: Ticket,
      tone: 'violet',
    },
    {
      id: 'certificates',
      label: t.navCertificates,
      icon: Award,
      tone: 'amber',
    },
    {
      id: 'events',
      label: t.navEvents,
      icon: CalendarRange,
      tone: 'emerald',
      statusText:
        platformState && platformState.openEventsCount > 0
          ? isAr
            ? `${platformState.openEventsCount} متاح`
            : `${platformState.openEventsCount} Open`
          : undefined,
      highlight: Boolean(platformState && platformState.openEventsCount > 0),
    },
    {
      id: 'membership',
      label: t.navMembership,
      icon: Sparkles,
      tone: 'emerald',
      statusText: isRecruitmentOpen ? (isAr ? 'مفتوح' : 'Open') : undefined,
      highlight: isRecruitmentOpen,
    },
    {
      id: 'team',
      label: t.navTeam,
      icon: Users,
      tone: 'violet',
    },
    {
      id: 'videos',
      label: t.navVideos,
      icon: Video,
      tone: 'sky',
    },
    {
      id: 'gallery',
      label: t.navGallery,
      icon: Images,
      tone: 'sky',
    },
    {
      id: 'academy',
      label: 'TEKVORY',
      icon: BookOpenCheck,
      tone: 'violet',
      statusText: platformState?.academy?.active ? (isAr ? 'نشط' : 'Live') : undefined,
      highlight: Boolean(platformState?.academy?.active),
    },
    ...(hasActiveCompetition && platformState?.competition?.url
      ? [
          {
            id: 'competition_external',
            label: competitionLabel,
            icon: Trophy,
            tone: 'amber' as const,
            statusText: isAr ? 'مباشر' : 'Live',
            highlight: true,
            externalUrl: platformState.competition.url,
          },
        ]
      : []),
    ...(isAdminAuthenticated
      ? [
          {
            id: 'admin_dashboard',
            label: t.navAdmin,
            icon: ShieldCheck,
            tone: 'amber' as const,
          },
        ]
      : []),
  ];

  const scrollMobileRail = (dir: 'prev' | 'next') => {
    if (!railRef.current) return;
    const step = 220;
    const sign = isAr ? (dir === 'next' ? -1 : 1) : dir === 'next' ? 1 : -1;
    railRef.current.scrollBy({ left: sign * step, behavior: 'smooth' });
  };

  return (
    <div className="w-full relative z-40">
      {/* Compact Sticky Top Utility & Brand Bar (Zero Native Menu / Zero Hamburger Drawer) */}
      <header className="sticky top-0 z-40 aurora-glass border-b border-[var(--hv-border)] overflow-x-clip">
        <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-1.5 sm:gap-2.5 min-w-0">
          {/* Brand Logo & Background Music Mute Control */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0 shrink-0 sm:shrink">
            <button
              type="button"
              onClick={() => onNavigate('welcome')}
              aria-label={isAr ? 'العودة للرئيسية' : 'Go to Home'}
              className="flex items-center gap-2 sm:gap-2.5 text-start group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-xl p-0.5 sm:p-1 min-w-0 shrink-0"
            >
              <BrandLogo
                lang={lang}
                size="sm"
                className="!w-9 !h-9 sm:!w-10 sm:!h-10 group-hover:border-cyan-400 transition-colors shrink-0 shadow-md shadow-cyan-500/10"
              />
              {!hideJoinHeaderText && (
                <div className="hidden sm:flex flex-col min-w-0 max-w-[180px] lg:max-w-none">
                  <span className="text-lg lg:text-xl font-black tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-teal-300 to-violet-400 truncate">
                    {brandDisplay}
                  </span>
                  {activeIdentity && activeIdentity.mode !== 'normal' && (
                    <span className="text-[10px] font-bold text-[var(--hv-accent-cyan)] truncate -mt-0.5">
                      Hacktivators
                    </span>
                  )}
                </div>
              )}
            </button>

            <div ref={soundMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setSoundMenuOpen((prev) => !prev)}
                data-testid="ui-sfx-button"
                aria-expanded={soundMenuOpen}
                aria-haspopup="dialog"
                aria-label={
                  isAr
                    ? isSoundActive
                      ? 'إعدادات مؤثرات الصوت (مفعّلة)'
                      : 'إعدادات مؤثرات الصوت (مكتومة)'
                    : isSoundActive
                    ? 'Sound effects settings (On)'
                    : 'Sound effects settings (Off)'
                }
                title={
                  isAr ? 'إعدادات مؤثرات الصوت' : 'Sound effects settings'
                }
                className={`min-h-[34px] min-w-[34px] sm:min-h-[38px] sm:min-w-[38px] p-1.5 sm:p-2 rounded-xl border transition-all cursor-pointer flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  isSoundActive
                    ? 'aurora-inset border-cyan-500/35 text-[var(--hv-accent-cyan)] hover:border-cyan-400'
                    : 'aurora-inset border-[var(--hv-border)] text-[var(--hv-ink-muted)] hover:border-[var(--hv-border-accent)]'
                }`}
              >
                {isSoundActive ? (
                  <Volume2 className="w-4 h-4 shrink-0" />
                ) : (
                  <VolumeX className="w-4 h-4 shrink-0" />
                )}
              </button>

              {soundMenuOpen && (
                <div
                  role="dialog"
                  aria-label={isAr ? 'إعدادات مؤثرات الصوت' : 'UI Sound Effects'}
                  data-testid="ui-sfx-popover"
                  className="fixed sm:absolute top-[68px] sm:top-[calc(100%+8px)] start-2 sm:start-0 z-50 w-60 max-w-[calc(100vw-1rem)] rounded-2xl aurora-card border border-[var(--hv-border-accent)] shadow-2xl p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--hv-ink)]">
                      {isAr ? 'مؤثرات الصوت' : 'Sound Effects'}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={soundSettings.enabled}
                      data-testid="ui-sfx-toggle"
                      data-sfx="toggle"
                      onClick={() => uiSounds.toggleEnabled()}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer whitespace-nowrap ${
                        soundSettings.enabled
                          ? 'bg-cyan-500/20 border-cyan-500/45 text-[var(--hv-accent-cyan)]'
                          : 'aurora-inset border-[var(--hv-border)] text-[var(--hv-ink-muted)]'
                      }`}
                    >
                      {soundSettings.enabled
                        ? isAr
                          ? 'مفعّل'
                          : 'ON'
                        : isAr
                        ? 'مكتوم'
                        : 'OFF'}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--hv-ink-secondary)]">
                      <label htmlFor="hv-ui-sfx-volume">
                        {isAr ? 'مستوى الصوت' : 'Volume'}
                      </label>
                      <span data-testid="ui-sfx-volume-label">{soundVolumePercent}%</span>
                    </div>
                    <input
                      id="hv-ui-sfx-volume"
                      data-testid="ui-sfx-volume"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={soundVolumePercent}
                      disabled={!soundSettings.enabled}
                      onChange={(e) => uiSounds.setVolume(Number(e.target.value) / 100)}
                      onPointerUp={() => uiSounds.play('click', { bypassUserCheck: true })}
                      onKeyUp={(e) => {
                        if (e.key.startsWith('Arrow')) {
                          uiSounds.play('click', { bypassUserCheck: true });
                        }
                      }}
                      className="w-full h-1.5 accent-cyan-400 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Compact Utilities & Portal Access */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0 min-w-0">
            <PWAInstallButton lang={lang} compact />

            {onOpenNotifications && (
              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label={isAr ? 'الإشعارات والتنبيهات' : 'Notifications & Alerts'}
                title={isAr ? 'إعدادات الإشعارات الفورية' : 'Push Notification Settings'}
                className="min-h-[34px] min-w-[34px] sm:min-h-[38px] sm:min-w-[38px] p-1.5 sm:p-2 aurora-inset hover:border-[var(--hv-border-accent)] rounded-xl transition-all cursor-pointer flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <Bell className="w-4 h-4 text-[var(--hv-accent-cyan)]" />
              </button>
            )}

            {onToggleSmartBoard && (
              <button
                type="button"
                onClick={onToggleSmartBoard}
                data-sfx="toggle"
                aria-pressed={smartBoardMode}
                title={
                  isAr
                    ? 'وضع السبورة الذكية (تكبير وتباين عالٍ)'
                    : 'Smart Board Mode (High-legibility touch mode)'
                }
                className={`min-h-[34px] min-w-[34px] sm:min-h-[38px] flex items-center justify-center gap-1.5 p-1.5 sm:px-2.5 sm:py-1.5 text-xs font-semibold rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                  smartBoardMode
                    ? 'bg-violet-500/20 border-violet-500/50 text-violet-600 dark:text-violet-200'
                    : 'aurora-inset text-[var(--hv-ink-secondary)] hover:border-[var(--hv-border-accent)]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5 text-[var(--hv-accent-violet)]" />
                <span className="hidden xl:inline whitespace-nowrap">
                  {isAr ? 'سبورة' : 'Board'}
                </span>
              </button>
            )}

            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                data-testid="theme-toggle-btn"
                data-sfx="toggle"
                aria-label={theme === 'dark' ? t.switchToLightMode : t.switchToDarkMode}
                aria-pressed={theme === 'light'}
                title={theme === 'dark' ? t.switchToLightMode : t.switchToDarkMode}
                className="min-h-[34px] min-w-[34px] sm:min-h-[38px] flex items-center justify-center gap-1.5 p-1.5 sm:px-2.5 sm:py-1.5 text-xs font-semibold aurora-inset hover:border-[var(--hv-border-accent)] text-[var(--hv-ink-secondary)] rounded-xl transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden xl:inline whitespace-nowrap">{t.lightModeLabel}</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-sky-600" />
                    <span className="hidden xl:inline whitespace-nowrap">{t.darkModeLabel}</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleLang}
              data-sfx="toggle"
              className="min-h-[34px] sm:min-h-[38px] flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold aurora-inset hover:border-[var(--hv-border-accent)] text-[var(--hv-ink-secondary)] rounded-xl transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              title={isAr ? 'تغيير لغة الموقع' : 'Switch website language'}
            >
              <Globe className="w-3.5 h-3.5 text-[var(--hv-accent-cyan)]" />
              <span className="whitespace-nowrap">{isAr ? 'EN' : 'AR'}</span>
            </button>

            {staffUser ? (
              <button
                type="button"
                onClick={() => onNavigate('account_portal')}
                className={`min-h-[34px] sm:min-h-[38px] flex items-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-bold rounded-xl border transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                  currentView === 'account_portal'
                    ? 'bg-violet-500/20 border-violet-500/50 text-violet-600 dark:text-violet-200'
                    : 'bg-violet-500/12 hover:bg-violet-500/20 border-violet-500/35 text-violet-700 dark:text-violet-200'
                }`}
              >
                <UserCircle2 className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline max-w-[110px] truncate">{staffUser.displayName}</span>
              </button>
            ) : (
              onOpenPortalLogin && (
                <button
                  type="button"
                  onClick={onOpenPortalLogin}
                  aria-label={isAr ? 'بوابة الأعضاء والإدارة' : 'Member & Admin Portal'}
                  title={isAr ? 'بوابة الأعضاء والإدارة' : 'Member & Admin Portal'}
                  className="min-h-[34px] min-w-[34px] sm:min-h-[38px] flex items-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-bold rounded-xl aurora-inset hover:border-[var(--hv-border-accent)] text-[var(--hv-ink)] transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <UserCircle2 className="w-4 h-4 text-[var(--hv-accent-cyan)] shrink-0" />
                  <span className="hidden sm:inline">{isAr ? 'البوابة' : 'Portal'}</span>
                </button>
              )
            )}

            {(hasRegisteredStudent || showDynamicAppAction) && (
              <button
                type="button"
                onClick={() =>
                  onNavigate(
                    hasRegisteredStudent ? 'dashboard' : isRecruitmentOpen ? 'membership' : 'register'
                  )
                }
                className="hidden lg:inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-cyan-500 via-teal-500 to-violet-600 hover:brightness-110 rounded-xl shadow-md shadow-cyan-500/20 active:scale-95 transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {hasRegisteredStudent ? (
                  <>
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>{t.navDashboard}</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{dynamicAppLabel}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Horizontal Navigation Cards Shelf (Directly below Header across full width) */}
      <nav
        aria-label={isAr ? 'بطاقات التنقل الرئيسية للمنصة' : 'Platform Horizontal Navigation Cards'}
        className="w-full border-b border-[var(--hv-border)] bg-[var(--hv-glass)] backdrop-blur-md"
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-3">
          {/* Mobile Scroll Helper Header (only shown < 640px for instant horizontal rail awareness) */}
          <div className="flex sm:hidden items-center justify-between gap-2 mb-2 px-0.5">
            <span className="text-[11px] font-bold text-[var(--hv-ink-muted)]">
              {isAr ? 'أقسام المنصة' : 'Explore Sections'}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollMobileRail('prev')}
                aria-label={isAr ? 'تمرير البطاقات لليمين' : 'Scroll navigation left'}
                className="w-7 h-7 rounded-lg aurora-inset flex items-center justify-center text-[var(--hv-ink-secondary)] cursor-pointer"
              >
                {isAr ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => scrollMobileRail('next')}
                aria-label={isAr ? 'تمرير البطاقات لليسار' : 'Scroll navigation right'}
                className="w-7 h-7 rounded-lg aurora-inset flex items-center justify-center text-[var(--hv-ink-secondary)] cursor-pointer"
              >
                {isAr ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div
            ref={railRef}
            className="flex flex-nowrap overflow-x-auto snap-x snap-mandatory gap-2.5 pb-1 sm:pb-0 no-scrollbar sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 sm:overflow-visible"
          >
            {navCards.map((card) => {
              const Icon = card.icon;
              const isActive = currentView === card.id;

              const cardContent = (
                <>
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${TONE_ICON_BOX[card.tone]}`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>

                    {card.statusText ? (
                      <span
                        className={`text-[10px] font-bold shrink-0 ${
                          card.highlight
                            ? 'text-emerald-600 dark:text-emerald-300'
                            : 'text-[var(--hv-ink-muted)]'
                        }`}
                      >
                        {card.statusText}
                      </span>
                    ) : card.externalUrl ? (
                      <ExternalLink className="w-3.5 h-3.5 text-[var(--hv-accent-amber)] shrink-0" />
                    ) : isActive ? (
                      <span className="w-2 h-2 rounded-full bg-[var(--hv-accent-cyan)] shrink-0" />
                    ) : null}
                  </div>

                  <span className="text-xs font-bold leading-snug text-start line-clamp-1 w-full">
                    {card.label}
                  </span>
                </>
              );

              if (card.externalUrl) {
                return (
                  <a
                    key={card.id}
                    href={card.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-active="false"
                    className="group hv-nav-card min-w-[148px] sm:min-w-0 snap-start rounded-2xl px-3.5 py-2.5 flex flex-col justify-between gap-2 min-h-[68px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    {cardContent}
                  </a>
                );
              }

              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onNavigate(card.id)}
                  data-active={isActive ? 'true' : 'false'}
                  aria-current={isActive ? 'page' : undefined}
                  className="group hv-nav-card min-w-[148px] sm:min-w-0 snap-start rounded-2xl px-3.5 py-2.5 flex flex-col justify-between gap-2 min-h-[68px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  {cardContent}
                </button>
              );
            })}
          </div>
        </div>
      </nav>
    </div>
  );
};
