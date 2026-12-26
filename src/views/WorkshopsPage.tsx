import React, { useEffect, useState } from 'react';
import { Language, PlatformStateResponse, ScheduleEntry, ScheduleGroup, SubjectItem } from '../types';
import { translations } from '../translations';
import { subjectService } from '../services/subjectService';
import { scheduleService } from '../services/scheduleService';
import { getGroupDisplayName, getGroupThemeClasses } from '../utils/groupTheme';
import { getSubjectIcon } from '../utils/subjectIcons';
import { formatTimeRange } from '../utils/timeFormat';
import {
  enforceStrictScript,
  localizeInstructorName,
  localizeSubjectDescription,
  localizeSubjectTitle,
} from '../utils/strictLocalization';
import {
  CheckCircle,
  Clock,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  User,
  BookOpen,
  Calendar,
} from 'lucide-react';

interface WorkshopsPageProps {
  lang: Language;
  onNavigate: (view: string) => void;
  platformState?: PlatformStateResponse | null;
}

export const WorkshopsPage: React.FC<WorkshopsPageProps> = ({
  lang,
  onNavigate,
  platformState = null,
}) => {
  const t = translations[lang];
  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;
  const isRecruitmentOpen = Boolean(platformState?.membership?.open);
  const hasOpenEvent = Boolean(platformState && platformState.openEventsCount > 0);
  const showDynamicAppAction = isRecruitmentOpen || hasOpenEvent;
  const ctaLabel = isRecruitmentOpen
    ? lang === 'ar'
      ? 'انضم للفريق'
      : 'Join the Team'
    : lang === 'ar'
    ? 'انضم للفعالية'
    : 'Apply for an Event';

  const [subjects, setSubjects] = useState<SubjectItem[]>(() =>
    subjectService.getCachedSubjects()
  );
  const [groups, setGroups] = useState<ScheduleGroup[]>(() =>
    scheduleService.getCachedGroups()
  );
  const [sessions, setSessions] = useState<ScheduleEntry[]>(() =>
    scheduleService.getCachedSessions()
  );

  useEffect(() => {
    const unsubSubjects = subjectService.subscribeToSubjects((liveSubjects) => {
      setSubjects(liveSubjects);
    });
    const unsubGroups = scheduleService.subscribeToGroups((liveGroups) => {
      setGroups(liveGroups);
    });
    const unsubSessions = scheduleService.subscribeToSessions((liveSessions) => {
      setSessions(liveSessions);
    });

    return () => {
      unsubSubjects();
      unsubGroups();
      unsubSessions();
    };
  }, []);

  const getMatchingSessions = (subj: SubjectItem): ScheduleEntry[] => {
    const candidates = [subj.name, subj.nameEn]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim().toLowerCase());

    if (candidates.length === 0) return [];

    return sessions
      .filter((sess) => {
        if (sess.isBreak) return false;
        const sessName = sess.subject.trim().toLowerCase();
        return candidates.some((c) => sessName === c || sessName.includes(c) || c.includes(sessName));
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.groupId.localeCompare(b.groupId));
  };

  return (
    <div className="py-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-10">
      {/* Header */}
      <div className="aurora-card rounded-3xl p-6 sm:p-8 text-center max-w-4xl mx-auto space-y-3">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-[var(--hv-accent-cyan)]">
          <Sparkles className="w-4 h-4" />
          <span>{t.eventNameOnly} · {t.eventTagline}</span>
        </div>
        <h1 className="text-3xl sm:text-5xl font-black text-[var(--hv-ink)] tracking-tight">
          {t.workshopsTitle}
        </h1>
        <p className="text-sm sm:text-base text-[var(--hv-ink-secondary)] leading-relaxed max-w-2xl mx-auto">
          {t.workshopsSubtitle}
        </p>
        {subjects.length > 0 && (
          <div className="pt-1 text-xs font-mono font-bold text-[var(--hv-accent-emerald)] tabular-nums">
            {lang === 'ar'
              ? `${subjects.length} ورش رئيسية · ${groups.length} مجموعات نشطة`
              : `${subjects.length} Main Workshops · ${groups.length} Active Groups`}
          </div>
        )}
      </div>

      {/* Advanced Workshops Highlight Section */}
      {subjects.length > 0 && (
        <section className="aurora-card border border-purple-500/30 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-white">
                {t.advancedWorkshopsTitle}
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                {platformState?.activeEvent
                  ? lang === 'ar'
                    ? platformState.activeEvent.nameAr || platformState.activeEvent.nameEn
                    : platformState.activeEvent.nameEn || platformState.activeEvent.nameAr
                  : t.eventNameOnly}
                {platformState?.activeEvent?.startDate && (
                  <>
                    {' · '}
                    <span className="font-mono text-cyan-300" dir="ltr">
                      {[platformState.activeEvent.startDate, platformState.activeEvent.endDate]
                        .filter(Boolean)
                        .join(' — ')}
                    </span>
                  </>
                )}
              </p>
            </div>
            <span className="text-xs font-bold text-purple-300 bg-purple-950/50 border border-purple-500/30 px-3 py-1 rounded-full self-start sm:self-auto">
              {t.eventTagline}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {subjects.map((subj) => {
              const theme = getGroupThemeClasses(subj.color);
              const IconComponent = getSubjectIcon(subj.icon);
              const title = localizeSubjectTitle(subj, lang);
              const desc = localizeSubjectDescription(subj, lang);
              return (
                <div
                  key={`adv_banner_${subj.id}`}
                  className={`bg-slate-950/70 border ${theme.cardBorder} rounded-xl p-4 flex items-start gap-3.5`}
                >
                  <div
                    className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${theme.badge}`}
                  >
                    <IconComponent className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-white">{title}</h3>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">{desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Dynamic Subject Cards Grid */}
      {subjects.length === 0 ? (
        <div className="max-w-2xl mx-auto aurora-card border border-dashed border-slate-700/80 rounded-2xl p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-800 text-cyan-400 flex items-center justify-center mx-auto">
            <BookOpen className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-white">
            {lang === 'ar'
              ? 'لا توجد مواد رئيسية مضافة حالياً'
              : 'No Main Subjects Listed Yet'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
            {lang === 'ar'
              ? 'تم مسح قائمة المواد أو لم يتم نشر مواد جديدة بعد. يمكن للإدارة إضافة وتخصيص المواد في أي وقت من لوحة التحكم.'
              : 'No subjects are currently published. Administrators can add, customize, or import subjects anytime from the Admin Dashboard.'}
          </p>
          <div className="pt-2">
            <button
              onClick={() => onNavigate('schedule')}
              className="hv-btn-primary text-xs"
            >
              <Calendar className="w-4 h-4" />
              <span>{t.viewSchedule}</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 ${
            subjects.length === 1
              ? 'max-w-xl mx-auto'
              : subjects.length === 2
              ? 'lg:grid-cols-2 max-w-5xl mx-auto'
              : subjects.length === 4
              ? 'md:grid-cols-2'
              : 'lg:grid-cols-3'
          } gap-8`}
        >
          {subjects.map((subj, idx) => {
            const theme = getGroupThemeClasses(subj.color);
            const IconComponent = getSubjectIcon(subj.icon);
            const displayTitle = localizeSubjectTitle(subj, lang);
            const displayDesc = localizeSubjectDescription(subj, lang);
            const displayInstructor = localizeInstructorName(subj.instructor, lang);
            const displayLab = subj.lab ? enforceStrictScript(subj.lab, lang) : '';
            const cleanSkills = (subj.skills || [])
              .map((s) => enforceStrictScript(s, lang))
              .filter(Boolean);
            const cleanTools = (subj.tools || [])
              .map((tool) => enforceStrictScript(tool, lang))
              .filter(Boolean);
            const matchingSessions = getMatchingSessions(subj);

            return (
              <div
                key={subj.id}
                className={`aurora-card border ${theme.cardBorder} rounded-2xl p-6 sm:p-7 shadow-xl ${theme.cardGlow} flex flex-col justify-between transition-all duration-300 hover:border-cyan-400/50`}
              >
                <div>
                  {/* Header Badge */}
                  <div className="flex items-center justify-between mb-5">
                    <div
                      className={`w-12 h-12 rounded-xl border flex items-center justify-center ${theme.badge}`}
                    >
                      <IconComponent className="w-6 h-6" />
                    </div>
                    <span
                      className={`text-xs font-mono font-bold px-3 py-1 rounded-full border ${theme.badge}`}
                    >
                      {lang === 'ar'
                        ? `المادة #${idx + 1}`
                        : `Subject #${idx + 1}`}
                    </span>
                  </div>

                  {/* Title & Description */}
                  <h3 className="text-xl font-bold text-white mb-2">
                    {displayTitle}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-5">
                    {displayDesc}
                  </p>

                  {/* Assigned Instructor */}
                  {displayInstructor && (
                    <div className="bg-[#050814] border border-slate-800 rounded-xl p-3 mb-3 text-xs text-slate-200 flex items-center gap-2">
                      <User className={`w-4 h-4 shrink-0 ${theme.text}`} />
                      <span className="text-slate-400">
                        {lang === 'ar' ? 'المدرب / المسؤول:' : 'Instructor:'}
                      </span>
                      <span className="font-bold text-white">{displayInstructor}</span>
                    </div>
                  )}

                  {/* Location Lab */}
                  {displayLab && (
                    <div className="bg-[#050814] border border-slate-800 rounded-xl p-3 mb-5 text-xs text-slate-300 flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${theme.dot} shrink-0`} />
                      <span>{displayLab}</span>
                    </div>
                  )}

                  {/* Skills Learned */}
                  {cleanSkills.length > 0 && (
                    <div className="mb-6">
                      <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">
                        {t.skillsLearned}
                      </h4>
                      <ul className="space-y-2 text-xs text-slate-300">
                        {cleanSkills.map((skill, sIdx) => (
                          <li key={sIdx} className="flex items-start gap-2">
                            <CheckCircle
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${theme.text}`}
                            />
                            <span>{skill}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Tools Used */}
                  {cleanTools.length > 0 && (
                    <div className="mb-6">
                      <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                        {lang === 'ar'
                          ? 'البرمجيات والأدوات المستخدمة:'
                          : 'Software & Toolset:'}
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {cleanTools.map((tool, tIdx) => (
                          <span
                            key={tIdx}
                            className="text-[11px] font-mono text-slate-300 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded"
                          >
                            {tool}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Dynamic Schedule Rotation Sessions */}
                  {matchingSessions.length > 0 && (
                    <div className="border-t border-slate-800 pt-4 mb-6">
                      <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-cyan-400" />
                        <span>
                          {lang === 'ar'
                            ? 'المواعيد المجدولة للمجموعات:'
                            : 'Scheduled Group Sessions:'}
                        </span>
                      </h4>
                      <div className="space-y-1.5">
                        {matchingSessions.map((sess) => (
                          <div
                            key={sess.id}
                            className="flex items-center justify-between text-xs bg-[#050814] px-2.5 py-1.5 rounded border border-slate-800/80 font-mono"
                          >
                            <span className="text-slate-300 truncate me-2" dir="ltr">
                              {formatTimeRange(sess.startTime, sess.endTime, lang)}
                            </span>
                            <span className={`font-bold shrink-0 ${theme.text}`}>
                              {getGroupDisplayName(sess.groupId, groups, lang)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Dynamic Action Button */}
                {showDynamicAppAction && (
                  <button
                    onClick={() => onNavigate(isRecruitmentOpen ? 'membership' : 'register')}
                    className="w-full hv-btn-secondary text-xs mt-2"
                  >
                    <span>{ctaLabel}</span>
                    <ArrowIcon className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* All Stages Welcome Banner */}
      <div className="aurora-card border-[var(--hv-border-accent)] rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-6 text-center sm:text-start">
        <div>
          <h3 className="text-lg sm:text-xl font-bold text-[var(--hv-ink)] mb-1">
            {lang === 'ar'
              ? 'الورش مجهزة لكافة المراحل التعليمية الثلاث'
              : 'Curriculum Adapted for All 3 Educational Stages'}
          </h3>
          <p className="text-xs sm:text-sm text-[var(--hv-ink-muted)]">
            {lang === 'ar'
              ? 'مناهج مدرجة تناسب طلاب المرحلة الابتدائية، الإعدادية، والثانوية تحت توجيه وإشراف فريق التنظيم.'
              : 'Differentiated curriculum tailored for Primary, Preparatory, and Secondary students.'}
          </p>
        </div>

        <button
          onClick={() => onNavigate('schedule')}
          className="shrink-0 hv-btn-primary text-xs"
        >
          {t.viewSchedule}
        </button>
      </div>
    </div>
  );
};
