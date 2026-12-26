import React, { useEffect, useState } from 'react';
import {
  CriteriaAverages,
  EvaluationAnalyticsResponse,
  Language,
  ScheduleGroup,
} from '../types';
import { translations } from '../translations';
import { feedbackService } from '../services/feedbackService';
import { getGroupDisplayName } from '../utils/groupTheme';
import {
  formatStudentIdForDisplay,
  localizeInstructorName,
  localizeScheduleSubject,
} from '../utils/strictLocalization';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import {
  Award,
  BarChart3,
  CheckCircle2,
  Loader2,
  MessageSquare,
  RefreshCw,
  Star,
  UserCheck,
  Users,
} from 'lucide-react';

interface EvaluationAnalyticsDashboardProps {
  scope: 'admin' | 'teacher';
  lang: Language;
  groups?: ScheduleGroup[];
}

export const EvaluationAnalyticsDashboard: React.FC<EvaluationAnalyticsDashboardProps> = ({
  scope,
  lang,
  groups = [],
}) => {
  const t = translations[lang];
  const [data, setData] = useState<EvaluationAnalyticsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [instructorFilter, setInstructorFilter] = useState<string>('ALL');

  const loadAnalytics = async () => {
    setIsLoading(true);
    setError(null);
    const res = await feedbackService.fetchEvaluationAnalytics({
      scope,
      group: groupFilter,
      instructorId: instructorFilter,
    });
    setIsLoading(false);
    if (!res.success || !res.data) {
      setError(res.error || 'Failed to load analytics');
      return;
    }
    setData(res.data);
  };

  useEffect(() => {
    void loadAnalytics();
  }, [scope, groupFilter, instructorFilter]);

  const criteriaLabels: Array<[keyof CriteriaAverages, string]> = [
    ['clarity', t.evalCriterionClarity],
    ['subjectKnowledge', t.evalCriterionKnowledge],
    ['communication', t.evalCriterionCommunication],
    ['organization', t.evalCriterionOrganization],
    ['questionHandling', t.evalCriterionQuestions],
    ['overallExperience', t.evalCriterionOverall],
  ];

  if (isLoading && !data) {
    return (
      <div className="py-14 text-center space-y-3 bg-[#080d22] border border-slate-800 rounded-2xl">
        <Loader2 className="w-7 h-7 text-cyan-400 animate-spin mx-auto" />
        <p className="text-xs text-slate-400">
          {lang === 'ar' ? 'جاري تحميل تحليلات التقييم...' : 'Loading live evaluation analytics...'}
        </p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 bg-rose-950/40 border border-rose-500/40 rounded-2xl text-xs text-rose-200 flex items-center justify-between">
        <span>{error || (lang === 'ar' ? 'تعذر تحميل التحليلات.' : 'Analytics unavailable.')}</span>
        <button
          type="button"
          onClick={loadAnalytics}
          className="px-3 py-1.5 rounded-lg bg-rose-700 text-white font-bold cursor-pointer"
        >
          {lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
        </button>
      </div>
    );
  }

  const criteriaChartData = criteriaLabels.map(([key, label]) => ({
    name: label,
    avg: Number((data.criteriaAverages?.[key] || 0).toFixed(2)),
  }));

  const distColors = ['#f43f5e', '#f97316', '#f59e0b', '#06b6d4', '#10b981'];
  const distChartData = ([1, 2, 3, 4, 5] as const).map((star, idx) => ({
    name: `${star}★`,
    count: data.ratingDistribution?.[star] || 0,
    color: distColors[idx],
  }));

  const overallOutOf10 = Math.round((data.summary.overallAverageRating || 0) * 2 * 100) / 100;

  return (
    <div className="space-y-6">
      {/* Header + Filters */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">{t.analyticsTitle}</h2>
            <p className="text-xs text-slate-400">{t.analyticsSubtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {scope === 'admin' && groups.length > 0 && (
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            >
              <option value="ALL">{t.allGroups}</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {getGroupDisplayName(g.id, groups, lang)}
                </option>
              ))}
            </select>
          )}

          {scope === 'admin' && data.byInstructor.length > 1 && (
            <select
              value={instructorFilter}
              onChange={(e) => setInstructorFilter(e.target.value)}
              className="px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            >
              <option value="ALL">
                {lang === 'ar' ? 'جميع المدربين' : 'All Instructors'}
              </option>
              {data.byInstructor.map((inst) => (
                <option key={inst.instructorKey} value={inst.instructorId || inst.instructorKey}>
                  {localizeInstructorName(inst.name, lang)}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={loadAnalytics}
            disabled={isLoading}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
            <span>{lang === 'ar' ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#080d22] border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mb-1">
            <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
            <span>{lang === 'ar' ? 'إجمالي التقييمات' : 'Total Reviews'}</span>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-white">
            {data.summary.totalSubmissions}
          </div>
        </div>

        <div className="bg-[#080d22] border border-amber-500/30 rounded-xl p-4">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mb-1">
            <Star className="w-3.5 h-3.5 text-amber-400" />
            <span>{lang === 'ar' ? 'متوسط التقييم العام' : 'Overall Rating'}</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black font-mono tabular-nums text-amber-300">
              {(data.summary.overallAverageRating || 0).toFixed(2)}★
            </span>
            <span className="text-xs font-mono font-bold text-emerald-300">
              ({overallOutOf10.toFixed(1)}/10)
            </span>
          </div>
        </div>

        <div className="bg-[#080d22] border border-emerald-500/30 rounded-xl p-4">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mb-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>{lang === 'ar' ? 'نسبة الإكمال' : 'Completion Rate'}</span>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-emerald-300">
            {data.summary.completionRatePercent}%
          </div>
        </div>

        <div className="bg-[#080d22] border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mb-1">
            <UserCheck className="w-3.5 h-3.5 text-purple-400" />
            <span>{lang === 'ar' ? 'الحضور مقابل غير المسجلين' : 'Attended vs Unattended'}</span>
          </div>
          <div className="text-lg font-black font-mono tabular-nums text-white">
            {data.summary.attendedSubmissions}{' '}
            <span className="text-xs font-normal text-slate-400">/ {data.summary.unattendedSubmissions}</span>
          </div>
        </div>
      </div>

      {/* Teachers vs Young Instructors Comparison */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Users className="w-4 h-4 text-cyan-400" />
          <span>{t.analyticsTeachersVsYoungTitle}</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-[#050814] border border-cyan-500/30 rounded-xl p-4 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-cyan-300">{t.roleTeacherLabel}</div>
              <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                {data.summary.teachersCount} {lang === 'ar' ? 'مدرب' : 'instructors'} ·{' '}
                {data.summary.teachersReviewsCount} {lang === 'ar' ? 'تقييم' : 'reviews'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-2xl font-black font-mono text-white">
                {(data.summary.teachersAvgRating || 0).toFixed(2)}★
              </div>
              <div className="text-[11px] font-mono text-cyan-300">
                {(data.summary.teachersAvgRating * 2).toFixed(1)} / 10
              </div>
            </div>
          </div>

          <div className="bg-[#050814] border border-purple-500/30 rounded-xl p-4 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-purple-300">{t.roleYoungInstructorLabel}</div>
              <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                {data.summary.youngInstructorsCount} {lang === 'ar' ? 'مدرب' : 'instructors'} ·{' '}
                {data.summary.youngInstructorsReviewsCount} {lang === 'ar' ? 'تقييم' : 'reviews'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-2xl font-black font-mono text-white">
                {(data.summary.youngInstructorsAvgRating || 0).toFixed(2)}★
              </div>
              <div className="text-[11px] font-mono text-purple-300">
                {(data.summary.youngInstructorsAvgRating * 2).toFixed(1)} / 10
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Grid: 6-Criteria Averages + Star Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white">{t.analyticsCriteriaBreakdownTitle}</h3>
          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={criteriaChartData} layout="vertical" margin={{ left: 10, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis type="number" domain={[0, 5]} stroke="#94a3b8" fontSize={11} />
                <YAxis type="category" dataKey="name" width={150} stroke="#94a3b8" fontSize={10} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#050814',
                    border: '1px solid #334155',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#fff',
                  }}
                />
                <Bar dataKey="avg" fill="#06b6d4" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white">{t.analyticsRatingDistTitle}</h3>
          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#050814',
                    border: '1px solid #334155',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#fff',
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {distChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Per-Instructor Table */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-400" />
          <span>{t.analyticsByInstructorTitle}</span>
        </h3>
        {data.byInstructor.length === 0 ? (
          <p className="text-xs text-slate-400">{t.studentEvalEmpty}</p>
        ) : (
          <div className="overflow-x-auto border border-slate-800 rounded-xl">
            <table className="w-full text-xs text-left rtl:text-right">
              <thead className="bg-[#050814] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">{t.feedbackInstructorLabel}</th>
                  <th className="px-4 py-2.5">{lang === 'ar' ? 'الصفة' : 'Role'}</th>
                  <th className="px-4 py-2.5">{lang === 'ar' ? 'الورش' : 'Workshops'}</th>
                  <th className="px-4 py-2.5">{lang === 'ar' ? 'عدد التقييمات' : 'Reviews'}</th>
                  <th className="px-4 py-2.5">{lang === 'ar' ? 'المتوسط' : 'Avg ★'}</th>
                  <th className="px-4 py-2.5">{t.studentEvalOverallOutOf10}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {data.byInstructor.map((inst) => (
                  <tr key={inst.instructorKey} className="hover:bg-slate-900/40">
                    <td className="px-4 py-2.5 font-bold text-white">
                      {localizeInstructorName(inst.name, lang)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          inst.role === 'young_instructor'
                            ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                            : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                        }`}
                      >
                        {inst.role === 'young_instructor' ? t.roleYoungInstructorLabel : t.roleTeacherLabel}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">
                      {inst.workshops.map((w) => localizeScheduleSubject(w, lang)).join(' · ')}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-200">{inst.totalReviews}</td>
                    <td className="px-4 py-2.5 font-mono font-bold text-amber-300">
                      {inst.averageRating.toFixed(2)}★
                    </td>
                    <td className="px-4 py-2.5 font-mono font-bold text-emerald-300">
                      {(inst.averageRating * 2).toFixed(1)} / 10
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Workshop Evaluation Coverage Table */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-white">{t.analyticsByWorkshopTitle}</h3>
        <div className="overflow-x-auto border border-slate-800 rounded-xl">
          <table className="w-full text-xs text-left rtl:text-right">
            <thead className="bg-[#050814] text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-2.5">{lang === 'ar' ? 'الورشة' : 'Workshop'}</th>
                <th className="px-4 py-2.5">{t.colGroup}</th>
                <th className="px-4 py-2.5">{t.feedbackInstructorLabel}</th>
                <th className="px-4 py-2.5">{lang === 'ar' ? 'المكتملة / الإجمالي' : 'Submitted / Total'}</th>
                <th className="px-4 py-2.5">{lang === 'ar' ? 'المتوسط' : 'Avg ★'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {data.byWorkshop.map((w) => (
                <tr key={w.configId} className="hover:bg-slate-900/40">
                  <td className="px-4 py-2.5 font-bold text-white">
                    {localizeScheduleSubject(w.workshopName, lang)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-cyan-300">
                    {groups.length > 0 ? getGroupDisplayName(w.groupId, groups, lang) : w.groupId}
                  </td>
                  <td className="px-4 py-2.5 text-slate-300">
                    {localizeInstructorName(w.instructor, lang)}
                  </td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-200">
                    {w.submittedCount} / {w.totalStudentsInGroup}
                  </td>
                  <td className="px-4 py-2.5 font-mono font-bold text-amber-300">
                    {w.submittedCount > 0 ? `${w.averageRating.toFixed(2)}★` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Custom Question Averages (when custom questions were submitted) */}
      {(() => {
        const customMap = new Map<string, { labelAr: string; labelEn: string; sum: number; count: number }>();
        const coreIds = new Set(['clarity', 'subjectKnowledge', 'communication', 'organization', 'questionHandling', 'overallExperience']);
        for (const sub of data.submissions) {
          for (const qa of sub.questionAnswers || []) {
            if (coreIds.has(qa.id) || !qa.rating) continue;
            const prev = customMap.get(qa.id) || { labelAr: qa.labelAr, labelEn: qa.labelEn, sum: 0, count: 0 };
            prev.sum += Number(qa.rating) || 0;
            prev.count += 1;
            customMap.set(qa.id, prev);
          }
        }
        const customRows = Array.from(customMap.entries());
        if (customRows.length === 0) return null;
        return (
          <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              {lang === 'ar' ? 'متوسط الأسئلة الإضافية المخصصة' : 'Custom Evaluation Questions Breakdown'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {customRows.map(([qId, info]) => (
                <div key={qId} className="bg-[#050814] border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-300 font-semibold">{lang === 'ar' ? info.labelAr : info.labelEn}</span>
                  <span className="font-mono font-bold text-amber-300 shrink-0">
                    {(info.sum / info.count).toFixed(2)}★ ({info.count})
                  </span>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Submitted Comments & Submissions */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-white">{t.analyticsCommentsTitle}</h3>
        {data.submissions.length === 0 ? (
          <p className="text-xs text-slate-400">{t.studentEvalEmpty}</p>
        ) : (
          <div className="space-y-2.5 max-h-96 overflow-y-auto">
            {data.submissions.map((sub) => (
              <div
                key={sub.id}
                className="bg-[#050814] border border-slate-800 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-white">{sub.studentName}</span>
                    <span className="font-mono text-cyan-400 text-[11px]">
                      {formatStudentIdForDisplay(sub.studentId, lang)}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-200 font-semibold">
                      {localizeScheduleSubject(sub.workshopName, lang)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    {sub.comment?.trim() ? sub.comment : t.studentEvalNoComment}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono font-bold text-xs">
                    {((sub.averageRating || 0) * 2).toFixed(1)} / 10
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
