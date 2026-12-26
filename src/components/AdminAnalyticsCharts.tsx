import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Language, ScheduleGroup, Student } from '../types';
import { getGroupDisplayName } from '../utils/groupTheme';
import { Activity, BarChart3, TrendingUp } from 'lucide-react';

interface AdminAnalyticsChartsProps {
  students: Student[];
  groups: ScheduleGroup[];
  lang: Language;
}

interface DarkTooltipPayloadItem {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string;
}

const DarkChartTooltip: React.FC<{
  active?: boolean;
  payload?: DarkTooltipPayloadItem[];
  label?: string;
  unitSuffix?: string;
}> = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="bg-[#050814]/95 border border-cyan-500/40 rounded-xl px-3.5 py-2.5 shadow-2xl backdrop-blur-md text-xs">
      <div className="font-mono font-bold text-cyan-300 mb-1.5 border-b border-slate-800 pb-1">
        {label}
      </div>
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-300">
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{ backgroundColor: entry.color || '#06b6d4' }}
              />
              <span>{entry.name}</span>
            </span>
            <span className="font-mono font-bold text-white">
              {entry.value}
              {entry.dataKey === 'participationRate' ? '%' : ''}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const AdminAnalyticsCharts: React.FC<AdminAnalyticsChartsProps> = ({
  students,
  groups,
  lang,
}) => {
  const [trendMode, setTrendMode] = useState<'registrations' | 'checkins'>('registrations');
  const [participationView, setParticipationView] = useState<'groups' | 'stages'>('groups');

  // 1. Registration & Check-In Trends Over Time
  const registrationTrendData = useMemo(() => {
    const byDate = new Map<string, { daily: number; presentCheckins: number }>();

    for (const st of students) {
      const regIso = st.registeredAt ? st.registeredAt.slice(0, 10) : '';
      if (regIso) {
        const cur = byDate.get(regIso) || { daily: 0, presentCheckins: 0 };
        cur.daily += 1;
        byDate.set(regIso, cur);
      }

      if (st.attendanceStatus === 'present' && st.attendanceTimestamp) {
        const attIso = st.attendanceTimestamp.slice(0, 10);
        if (attIso) {
          const cur = byDate.get(attIso) || { daily: 0, presentCheckins: 0 };
          cur.presentCheckins += 1;
          byDate.set(attIso, cur);
        }
      }
    }

    const sortedDates = Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b));
    let cumulative = 0;
    let cumulativeCheckins = 0;

    return sortedDates.map((iso) => {
      const entry = byDate.get(iso)!;
      cumulative += entry.daily;
      cumulativeCheckins += entry.presentCheckins;
      const d = new Date(iso + 'T00:00:00');
      const shortLabel = isNaN(d.getTime())
        ? iso
        : d.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', {
            month: 'short',
            day: 'numeric',
          });

      return {
        date: shortLabel,
        dailyRegistrations: entry.daily,
        cumulativeRegistrations: cumulative,
        dailyCheckins: entry.presentCheckins,
        cumulativeCheckins,
      };
    });
  }, [students, lang]);

  // 2. Workshop / Group & Stage Participation Rates
  const participationByGroupData = useMemo(() => {
    return groups.map((grp) => {
      const groupStudents = students.filter((s) => s.group === grp.id);
      const present = groupStudents.filter((s) => s.attendanceStatus === 'present').length;
      const absent = groupStudents.filter((s) => s.attendanceStatus === 'absent').length;
      const pending = groupStudents.filter((s) => s.attendanceStatus === 'not_checked').length;
      const total = groupStudents.length;
      const participationRate = total > 0 ? Math.round((present / total) * 100) : 0;

      return {
        name: getGroupDisplayName(grp.id, groups, lang),
        present,
        pending,
        absent,
        total,
        participationRate,
      };
    });
  }, [students, groups, lang]);

  const participationByStageData = useMemo(() => {
    const stages: Array<{ key: 'primary' | 'preparatory' | 'secondary'; label: string }> = [
      { key: 'primary', label: lang === 'ar' ? 'ابتدائي' : 'Primary' },
      { key: 'preparatory', label: lang === 'ar' ? 'إعدادي' : 'Preparatory' },
      { key: 'secondary', label: lang === 'ar' ? 'ثانوي' : 'Secondary' },
    ];

    return stages.map((st) => {
      const list = students.filter((s) => s.stage === st.key);
      const present = list.filter((s) => s.attendanceStatus === 'present').length;
      const absent = list.filter((s) => s.attendanceStatus === 'absent').length;
      const pending = list.filter((s) => s.attendanceStatus === 'not_checked').length;
      const total = list.length;
      const participationRate = total > 0 ? Math.round((present / total) * 100) : 0;

      return {
        name: st.label,
        present,
        pending,
        absent,
        total,
        participationRate,
      };
    });
  }, [students, lang]);

  const activeParticipationData =
    participationView === 'groups' ? participationByGroupData : participationByStageData;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Chart 1: Student Registration & Check-In Trends Over Time */}
      <div className="bg-[#080d22]/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {lang === 'ar' ? 'مؤشر التسجيل والحضور عبر الزمن' : 'Registration & Check-In Trends'}
              </h3>
              <p className="text-[11px] text-slate-400">
                {lang === 'ar'
                  ? 'نمو تسجيل الطلاب والنشاط اليومي في قاعدة البيانات'
                  : 'Daily and cumulative student growth over time'}
              </p>
            </div>
          </div>

          <div className="flex items-center p-0.5 bg-[#050814] border border-slate-800 rounded-lg text-[11px]">
            <button
              type="button"
              onClick={() => setTrendMode('registrations')}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                trendMode === 'registrations'
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {lang === 'ar' ? 'التسجيلات' : 'Registrations'}
            </button>
            <button
              type="button"
              onClick={() => setTrendMode('checkins')}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                trendMode === 'checkins'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {lang === 'ar' ? 'الحضور' : 'Check-Ins'}
            </button>
          </div>
        </div>

        <div className="h-64 w-full" dir="ltr">
          {registrationTrendData.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-xs text-slate-500 gap-2">
              <Activity className="w-6 h-6 opacity-40" />
              <span>
                {lang === 'ar'
                  ? 'لا توجد بيانات زمنية كافية للرسم البياني بعد.'
                  : 'No registration timeline data available yet.'}
              </span>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={registrationTrendData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="hvCyanGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="hvPurpleGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#a855f7" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#a855f7" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="hvEmeraldGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="date"
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={{ stroke: '#1e293b' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<DarkChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: '11px', color: '#cbd5e1' }} />
                {trendMode === 'registrations' ? (
                  <>
                    <Area
                      type="monotone"
                      dataKey="cumulativeRegistrations"
                      name={lang === 'ar' ? 'الإجمالي التراكمي' : 'Cumulative'}
                      stroke="#06b6d4"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#hvCyanGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="dailyRegistrations"
                      name={lang === 'ar' ? 'التسجيلات اليومية' : 'Daily New'}
                      stroke="#a855f7"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#hvPurpleGrad)"
                    />
                  </>
                ) : (
                  <>
                    <Area
                      type="monotone"
                      dataKey="cumulativeCheckins"
                      name={lang === 'ar' ? 'إجمالي الحضور' : 'Cumulative Present'}
                      stroke="#10b981"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#hvEmeraldGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="dailyCheckins"
                      name={lang === 'ar' ? 'حضور اليوم' : 'Daily Check-Ins'}
                      stroke="#06b6d4"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#hvCyanGrad)"
                    />
                  </>
                )}
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Chart 2: Workshop / Group Participation Rates */}
      <div className="bg-[#080d22]/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-500/10 border border-purple-500/30 text-purple-400 flex items-center justify-center">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {lang === 'ar' ? 'معدلات المشاركة في الورش والمجموعات' : 'Workshop & Group Participation Rates'}
              </h3>
              <p className="text-[11px] text-slate-400">
                {lang === 'ar'
                  ? 'مقارنة الحضور الفعلي والانتظار ونسبة المشاركة (%)'
                  : 'Present vs pending attendance and participation rate (%)'}
              </p>
            </div>
          </div>

          <div className="flex items-center p-0.5 bg-[#050814] border border-slate-800 rounded-lg text-[11px]">
            <button
              type="button"
              onClick={() => setParticipationView('groups')}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                participationView === 'groups'
                  ? 'bg-purple-500/20 text-purple-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {lang === 'ar' ? 'المجموعات' : 'Groups'}
            </button>
            <button
              type="button"
              onClick={() => setParticipationView('stages')}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                participationView === 'stages'
                  ? 'bg-purple-500/20 text-purple-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {lang === 'ar' ? 'المراحل' : 'Stages'}
            </button>
          </div>
        </div>

        <div className="h-64 w-full" dir="ltr">
          {activeParticipationData.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-xs text-slate-500 gap-2">
              <BarChart3 className="w-6 h-6 opacity-40" />
              <span>
                {lang === 'ar' ? 'لا توجد مجموعات أو طلاب للعرض.' : 'No group participation data yet.'}
              </span>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={activeParticipationData} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="name"
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={{ stroke: '#1e293b' }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  allowDecimals={false}
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 100]}
                  unit="%"
                  stroke="#f59e0b"
                  tick={{ fill: '#fbbf24', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<DarkChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: '11px', color: '#cbd5e1' }} />
                <Bar
                  yAxisId="left"
                  dataKey="present"
                  name={lang === 'ar' ? 'حاضر' : 'Present'}
                  stackId="att"
                  fill="#10b981"
                  radius={[0, 0, 0, 0]}
                  barSize={28}
                />
                <Bar
                  yAxisId="left"
                  dataKey="pending"
                  name={lang === 'ar' ? 'قيد الانتظار' : 'Pending'}
                  stackId="att"
                  fill="#3b82f6"
                  radius={[0, 0, 0, 0]}
                  barSize={28}
                />
                <Bar
                  yAxisId="left"
                  dataKey="absent"
                  name={lang === 'ar' ? 'غائب' : 'Absent'}
                  stackId="att"
                  fill="#f43f5e"
                  radius={[4, 4, 0, 0]}
                  barSize={28}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="participationRate"
                  name={lang === 'ar' ? 'نسبة المشاركة (%)' : 'Rate (%)'}
                  stroke="#f59e0b"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#f59e0b', stroke: '#050814', strokeWidth: 2 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
};
