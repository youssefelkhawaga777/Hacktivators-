import React, { useEffect, useMemo, useState } from 'react';
import { Language, ScheduleEntry, ScheduleGroup } from '../types';
import { translations } from '../translations';
import { scheduleService } from '../services/scheduleService';
import { getGroupDisplayName, getGroupThemeClasses } from '../utils/groupTheme';
import { formatTimeRange } from '../utils/timeFormat';
import {
  localizeGroupDescription,
  localizeInstructorName,
  localizeScheduleDay,
  localizeScheduleSubject,
  localizeSessionNotes,
} from '../utils/strictLocalization';
import {
  Calendar,
  Clock,
  Coffee,
  BookOpen,
  User,
  FileText,
  Info,
  Layers,
} from 'lucide-react';

interface SchedulePageProps {
  lang: Language;
  onNavigate: (view: string) => void;
}

export const SchedulePage: React.FC<SchedulePageProps> = ({ lang }) => {
  const t = translations[lang];
  const [groups, setGroups] = useState<ScheduleGroup[]>(() => scheduleService.getCachedGroups());
  const [sessions, setSessions] = useState<ScheduleEntry[]>(() => scheduleService.getCachedSessions());
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('ALL');
  const [selectedDayFilter, setSelectedDayFilter] = useState<string>('ALL');
  const [didAutoSelectTechDay, setDidAutoSelectTechDay] = useState(false);

  useEffect(() => {
    const unsubGroups = scheduleService.subscribeToGroups(setGroups);
    const unsubSessions = scheduleService.subscribeToSessions(setSessions);
    return () => {
      unsubGroups();
      unsubSessions();
    };
  }, []);

  const uniqueDays = useMemo(() => {
    const set = new Set<string>();
    sessions.forEach((s) => {
      if (s.day && s.day.trim()) set.add(s.day.trim());
    });
    const isPrimaryDay = (d: string) => d === 'techvibe' || d === 'يوم الشرح التقني';
    const list = Array.from(set);
    list.sort((a, b) => {
      if (isPrimaryDay(a) && !isPrimaryDay(b)) return -1;
      if (isPrimaryDay(b) && !isPrimaryDay(a)) return 1;
      return a.localeCompare(b);
    });
    return list;
  }, [sessions]);

  useEffect(() => {
    if (!didAutoSelectTechDay && uniqueDays.length > 0) {
      const preferred = uniqueDays.find((d) => d === 'techvibe' || d === 'يوم الشرح التقني');
      if (preferred) {
        setSelectedDayFilter(preferred);
        setDidAutoSelectTechDay(true);
      }
    }
  }, [uniqueDays, didAutoSelectTechDay]);

  const visibleGroups = useMemo(() => {
    if (selectedGroupFilter === 'ALL') return groups;
    return groups.filter((g) => g.id === selectedGroupFilter);
  }, [groups, selectedGroupFilter]);

  const getGroupSessions = (groupId: string) => {
    return sessions
      .filter((s) => {
        if (s.groupId.toLowerCase() !== groupId.toLowerCase()) return false;
        if (selectedDayFilter !== 'ALL' && s.day.trim() !== selectedDayFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.day !== b.day) return a.day.localeCompare(b.day);
        if (a.startTime !== b.startTime) return a.startTime.localeCompare(b.startTime);
        return (a.order || 0) - (b.order || 0);
      });
  };

  return (
    <div className="py-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-10">
      {/* Header */}
      <div className="aurora-card rounded-3xl p-6 sm:p-8 text-center max-w-4xl mx-auto space-y-3">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-[var(--hv-accent-cyan)]">
          <Calendar className="w-4 h-4" />
          <span>{t.eventNameOnly} · {t.eventTagline}</span>
        </div>
        <h1 className="text-3xl sm:text-5xl font-black text-[var(--hv-ink)] tracking-tight">
          {t.scheduleTitle}
        </h1>
        <p className="text-sm sm:text-base text-[var(--hv-ink-secondary)] leading-relaxed max-w-2xl mx-auto">
          {t.scheduleSubtitle}
        </p>
      </div>

      {/* Group & Day Filters */}
      <div className="flex flex-col items-center gap-3">
        {/* Group Filter Tabs */}
        <div className="flex flex-wrap items-center justify-center p-1.5 aurora-card rounded-2xl gap-1.5">
          <button
            onClick={() => setSelectedGroupFilter('ALL')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              selectedGroupFilter === 'ALL'
                ? 'bg-cyan-500/20 text-[var(--hv-accent-cyan)] border border-[var(--hv-border-accent)]'
                : 'text-[var(--hv-ink-muted)] hover:text-[var(--hv-ink)] border border-transparent'
            }`}
          >
            {t.filterAllGroups} ({groups.length})
          </button>

          {groups.map((grp) => {
            const theme = getGroupThemeClasses(grp.color, groups);
            const active = selectedGroupFilter === grp.id;
            return (
              <button
                key={grp.id}
                onClick={() => setSelectedGroupFilter(grp.id)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 border ${
                  active
                    ? theme.badge
                    : 'text-[var(--hv-ink-muted)] hover:text-[var(--hv-ink)] border-transparent'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${theme.dot}`} />
                <span>{getGroupDisplayName(grp.id, groups, lang)}</span>
              </button>
            );
          })}
        </div>

        {/* Day Filter Tabs */}
        {uniqueDays.length > 1 && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              onClick={() => setSelectedDayFilter('ALL')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                selectedDayFilter === 'ALL'
                  ? 'aurora-card border-[var(--hv-border-accent)] text-[var(--hv-ink)]'
                  : 'aurora-inset text-[var(--hv-ink-muted)] hover:text-[var(--hv-ink)]'
              }`}
            >
              {t.filterAllDays}
            </button>
            {uniqueDays.map((day) => (
              <button
                key={day}
                onClick={() => setSelectedDayFilter(day)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  selectedDayFilter === day
                    ? 'bg-cyan-500/20 text-[var(--hv-accent-cyan)] border-[var(--hv-border-accent)]'
                    : 'aurora-inset text-[var(--hv-ink-muted)] hover:text-[var(--hv-ink)]'
                }`}
              >
                {localizeScheduleDay(day, lang)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Dynamic Independent Group Schedule Columns / Cards */}
      <div
        className={`grid gap-6 ${
          visibleGroups.length === 1
            ? 'grid-cols-1 max-w-3xl mx-auto'
            : visibleGroups.length === 2
            ? 'grid-cols-1 lg:grid-cols-2'
            : visibleGroups.length === 4
            ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
            : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
        }`}
      >
        {visibleGroups.map((grp) => {
          const theme = getGroupThemeClasses(grp.color, groups);
          const groupSessions = getGroupSessions(grp.id);
          const displayName = getGroupDisplayName(grp.id, groups, lang);
          const displayDesc = localizeGroupDescription(grp.description, grp.id, lang);

          return (
            <div
              key={grp.id}
              className={`aurora-card border ${theme.cardBorder} rounded-2xl overflow-hidden shadow-2xl ${theme.cardGlow} flex flex-col`}
            >
              {/* Group Card Header */}
              <div className="p-5 bg-slate-950/70 border-b border-slate-800/80 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`w-3 h-3 rounded-full shrink-0 ${theme.dot}`} />
                  <div className="min-w-0">
                    <h2 className={`text-base sm:text-lg font-black truncate ${theme.text}`}>
                      {displayName}
                    </h2>
                    {displayDesc && (
                      <p className="text-[11px] text-slate-400 truncate">{displayDesc}</p>
                    )}
                  </div>
                </div>

                <span className={`text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg border shrink-0 ${theme.badge}`}>
                  {groupSessions.length} {lang === 'ar' ? 'حصص' : 'sessions'}
                </span>
              </div>

              {/* Group Sessions List */}
              <div className="p-4 sm:p-5 space-y-3 flex-1">
                {groupSessions.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
                    <Layers className="w-6 h-6 mx-auto mb-2 opacity-50" />
                    <p>
                      {lang === 'ar'
                        ? 'لا توجد حصص مضافة لهذه المجموعة حالياً.'
                        : 'No sessions scheduled for this group yet.'}
                    </p>
                  </div>
                ) : (
                  groupSessions.map((session) => {
                    const IconComponent = session.isBreak ? Coffee : BookOpen;
                    const displaySubject = localizeScheduleSubject(session.subject, lang, session.isBreak);
                    const displayDay = localizeScheduleDay(session.day, lang);
                    const displayInstructor = localizeInstructorName(session.instructor, lang);
                    const displayNotes = localizeSessionNotes(session.notes, lang);

                    return (
                      <div
                        key={session.id}
                        className={`rounded-xl p-3.5 border transition-all ${
                          session.isBreak
                            ? 'bg-cyan-950/25 border-dashed border-cyan-500/35'
                            : 'bg-slate-950/70 border-slate-800/90 hover:border-cyan-500/35'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-cyan-300 bg-cyan-950/60 border border-cyan-800/50 px-2 py-0.5 rounded" dir="ltr">
                            <Clock className="w-3 h-3" />
                            <span>
                              {formatTimeRange(session.startTime, session.endTime, lang)}
                            </span>
                          </span>
                          <span className="text-[11px] text-slate-400 font-medium">
                            {displayDay}
                          </span>
                        </div>

                        <div className="flex items-start gap-2.5">
                          <div
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                              session.isBreak
                                ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'
                                : `${theme.bgSoft} ${theme.cardBorder} ${theme.text}`
                            }`}
                          >
                            <IconComponent className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-bold text-white leading-snug">
                                {displaySubject}
                              </h3>
                              {session.isBreak && (
                                <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                                  {lang === 'ar' ? 'استراحة' : 'BREAK'}
                                </span>
                              )}
                            </div>

                            {displayInstructor && (
                              <div className="flex items-center gap-1.5 text-xs text-slate-300">
                                <User className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="truncate">{displayInstructor}</span>
                              </div>
                            )}

                            {displayNotes && (
                              <div className="flex items-start gap-1.5 text-[11px] text-slate-400 leading-relaxed">
                                <FileText className="w-3 h-3 text-slate-500 shrink-0 mt-0.5" />
                                <span>{displayNotes}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Schedule Note */}
      <div className="aurora-card border border-slate-700/70 rounded-xl p-4 flex items-start gap-3 text-xs text-slate-300">
        <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          {lang === 'ar'
            ? 'يتم تحديث هذا الجدول تلقائياً وفورياً عند إضافة أو تعديل أي مجموعة أو حصة من لوحة تحكم الإدارة.'
            : 'This schedule updates automatically in real time whenever groups or sessions are added or modified from the Admin Dashboard.'}
        </p>
      </div>
    </div>
  );
};
