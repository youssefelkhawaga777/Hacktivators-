import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CareerEvent,
  DepartmentItem,
  Language,
  PlatformUser,
  PointsLedgerEntry,
  PositionItem,
  PromotionRequest,
  TeamTask,
} from '../../types';
import { teamOrgService } from '../../services/teamOrgService';
import { AuroraCard, StatusIndicator } from '../ui/AuroraPrimitives';
import {
  AlertCircle,
  ArrowUpRight,
  Award,
  Briefcase,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  History,
  Loader2,
  Plus,
  Send,
  Star,
} from 'lucide-react';

interface TeamWorkspaceTabProps {
  lang: Language;
  user: PlatformUser;
}

interface RosterMember {
  userId: string;
  teamMemberId: string | null;
  displayNameAr: string;
  displayNameEn: string;
  role: string;
  departmentIds: string[];
}

export const TeamWorkspaceTab: React.FC<TeamWorkspaceTabProps> = ({ lang, user }) => {
  const isDeptHead = user.role === 'department_head';
  const isAdmin = user.role === 'admin' || user.role === 'super_admin';
  const canManageDept = isDeptHead || isAdmin;

  const [subTab, setSubTab] = useState<'tasks' | 'dept_console' | 'career' | 'points'>('tasks');
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<TeamTask[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [positions, setPositions] = useState<PositionItem[]>([]);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [careerEvents, setCareerEvents] = useState<CareerEvent[]>([]);
  const [pointsEntries, setPointsEntries] = useState<PointsLedgerEntry[]>([]);
  const [totalsByMember, setTotalsByMember] = useState<Record<string, number>>({});
  const [promotions, setPromotions] = useState<PromotionRequest[]>([]);

  const [notice, setNotice] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Deliverable inline state per task
  const [deliverableDrafts, setDeliverableDrafts] = useState<
    Record<string, { url: string; note: string }>
  >({});

  // Dept Head / Admin Create Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskDeptId, setTaskDeptId] = useState(user.departmentIds[0] || '');
  const [taskAssigneeId, setTaskAssigneeId] = useState('');
  const [taskPriority, setTaskPriority] = useState<TeamTask['priority']>('medium');
  const [taskDueDate, setTaskDueDate] = useState('');

  // Dept Head Points Nomination form
  const [ptsTargetId, setPtsTargetId] = useState('');
  const [ptsDeptId, setPtsDeptId] = useState(user.departmentIds[0] || '');
  const [ptsDelta, setPtsDelta] = useState(10);
  const [ptsCategory, setPtsCategory] = useState<PointsLedgerEntry['category']>('task');
  const [ptsReason, setPtsReason] = useState('');

  // Dept Head Promotion Request form
  const [promoMemberId, setPromoMemberId] = useState('');
  const [promoDeptId, setPromoDeptId] = useState(user.departmentIds[0] || '');
  const [promoPositionId, setPromoPositionId] = useState('');
  const [promoJustification, setPromoJustification] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const targetCareerId = user.teamMemberId || user.id;
      const [tList, dList, pList, rList, cList, ptsData, promoList] = await Promise.all([
        teamOrgService.fetchTasks(),
        teamOrgService.fetchDepartments(),
        teamOrgService.fetchPositions(),
        teamOrgService.fetchWorkspaceRoster(),
        teamOrgService.fetchCareerTimeline(targetCareerId),
        teamOrgService.fetchPointsLedger(),
        teamOrgService.fetchPromotions(),
      ]);
      setTasks(tList);
      setDepartments(dList);
      setPositions(pList);
      setRoster(rList);
      setCareerEvents(cList);
      setPointsEntries(ptsData.entries);
      setTotalsByMember(ptsData.totalsByMember);
      setPromotions(promoList);

      const drafts: Record<string, { url: string; note: string }> = {};
      for (const t of tList) {
        drafts[t.id] = { url: t.deliverableUrl || '', note: t.deliverableNote || '' };
      }
      setDeliverableDrafts(drafts);

      if (!taskDeptId && (user.departmentIds[0] || dList[0]?.id)) {
        const firstDept = user.departmentIds[0] || dList[0]?.id || '';
        setTaskDeptId(firstDept);
        setPtsDeptId(firstDept);
        setPromoDeptId(firstDept);
      }
    } finally {
      setLoading(false);
    }
  }, [user.id, user.teamMemberId, user.departmentIds, taskDeptId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const myDepartments = useMemo(() => {
    if (isAdmin) return departments;
    return departments.filter((d) => user.departmentIds.includes(d.id));
  }, [departments, isAdmin, user.departmentIds]);

  const myPointsTotal = useMemo(() => {
    const byMember = user.teamMemberId ? totalsByMember[user.teamMemberId] || 0 : 0;
    const byUser = totalsByMember[user.id] || 0;
    return byMember || byUser;
  }, [totalsByMember, user.id, user.teamMemberId]);

  const handleTaskStatusUpdate = async (task: TeamTask, status: TeamTask['status']) => {
    setBusyId(task.id);
    setNotice(null);
    const draft = deliverableDrafts[task.id] || { url: '', note: '' };
    const res = await teamOrgService.updateTask(task.id, {
      status,
      deliverableUrl: draft.url,
      deliverableNote: draft.note,
    });
    setBusyId(null);
    if (res.success) {
      setNotice({
        type: 'success',
        msg: lang === 'ar' ? 'تم تحديث حالة المهمة وتسليمها بنجاح.' : 'Task updated successfully.',
      });
      await loadAll();
    } else {
      setNotice({
        type: 'error',
        msg: res.error || (lang === 'ar' ? 'تعذر تحديث المهمة.' : 'Failed to update task.'),
      });
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim() || !taskDeptId || !taskAssigneeId) return;
    setBusyId('create_task');
    setNotice(null);
    const res = await teamOrgService.createTask({
      title: taskTitle.trim(),
      description: taskDesc.trim(),
      departmentId: taskDeptId,
      assigneeUserId: taskAssigneeId,
      priority: taskPriority,
      dueDate: taskDueDate || null,
    });
    setBusyId(null);
    if (res.success) {
      setTaskTitle('');
      setTaskDesc('');
      setTaskDueDate('');
      setNotice({
        type: 'success',
        msg: lang === 'ar' ? 'تم إسناد المهمة لعضو القسم بنجاح.' : 'Task assigned successfully.',
      });
      await loadAll();
    } else {
      setNotice({
        type: 'error',
        msg: res.error || (lang === 'ar' ? 'تعذر إنشاء المهمة.' : 'Could not create task.'),
      });
    }
  };

  const handleNominatePoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ptsTargetId || !ptsReason.trim()) return;
    setBusyId('nominate_pts');
    setNotice(null);
    const targetMember = roster.find((r) => (r.teamMemberId || r.userId) === ptsTargetId);
    const res = await teamOrgService.issuePoints({
      memberId: ptsTargetId,
      memberName: targetMember
        ? lang === 'ar'
          ? targetMember.displayNameAr
          : targetMember.displayNameEn
        : undefined,
      departmentId: ptsDeptId || user.departmentIds[0] || null,
      delta: Number(ptsDelta),
      category: ptsCategory,
      reason: ptsReason.trim(),
    });
    setBusyId(null);
    if (res.success) {
      setPtsReason('');
      setNotice({
        type: 'success',
        msg: isAdmin
          ? lang === 'ar'
            ? 'تم اعتماد وتسجيل النقاط في السجل.'
            : 'Points recorded and approved.'
          : lang === 'ar'
          ? 'تم إرسال ترشيح النقاط لمراجعة واعتماد المسؤول.'
          : 'Points nomination sent for Administrator approval.',
      });
      await loadAll();
    } else {
      setNotice({
        type: 'error',
        msg: res.error || (lang === 'ar' ? 'تعذر تسجيل النقاط.' : 'Failed to issue points.'),
      });
    }
  };

  const handleSubmitPromotion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoMemberId || !promoPositionId || !promoJustification.trim()) return;
    setBusyId('submit_promo');
    setNotice(null);
    const res = await teamOrgService.submitPromotionRequest({
      memberId: promoMemberId,
      targetDepartmentId: promoDeptId || user.departmentIds[0] || null,
      targetPositionId: promoPositionId,
      justification: promoJustification.trim(),
    });
    setBusyId(null);
    if (res.success) {
      setPromoJustification('');
      setNotice({
        type: 'success',
        msg:
          lang === 'ar'
            ? 'تم رفع طلب الترقية بنجاح (بانتظار موافقة المسؤول الصريحة).'
            : 'Promotion request submitted (requires explicit Administrator approval).',
      });
      await loadAll();
    } else {
      setNotice({
        type: 'error',
        msg: res.error || (lang === 'ar' ? 'تعذر إرسال طلب الترقية.' : 'Failed to submit promotion request.'),
      });
    }
  };

  const taskStatusBadge = (status: TeamTask['status']) => {
    switch (status) {
      case 'completed':
        return <StatusIndicator tone="emerald" label={lang === 'ar' ? 'مكتملة' : 'Completed'} />;
      case 'submitted':
        return <StatusIndicator tone="cyan" label={lang === 'ar' ? 'مُسلّمة للمراجعة' : 'Submitted'} />;
      case 'in_progress':
        return <StatusIndicator tone="amber" label={lang === 'ar' ? 'قيد التنفيذ' : 'In Progress'} />;
      default:
        return <StatusIndicator tone="slate" label={lang === 'ar' ? 'جديدة' : 'To Do'} />;
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <AuroraCard className="p-4 border-cyan-500/20">
          <div className="text-xs text-slate-400">
            {lang === 'ar' ? 'المهام المفتوحة' : 'Active Tasks'}
          </div>
          <div className="text-2xl font-black text-white tabular-nums mt-1">
            {tasks.filter((t) => t.status !== 'completed').length}
          </div>
        </AuroraCard>
        <AuroraCard className="p-4 border-violet-500/20">
          <div className="text-xs text-slate-400">
            {lang === 'ar' ? 'النقاط المعتمدة (استرشادية)' : 'Approved Points (Advisory)'}
          </div>
          <div className="text-2xl font-black text-violet-300 tabular-nums mt-1">{myPointsTotal}</div>
        </AuroraCard>
        <AuroraCard className="p-4 border-emerald-500/20">
          <div className="text-xs text-slate-400">
            {lang === 'ar' ? 'محطات المسار الوظيفي' : 'Career Milestones'}
          </div>
          <div className="text-2xl font-black text-emerald-300 tabular-nums mt-1">
            {careerEvents.length}
          </div>
        </AuroraCard>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'tasks', labelAr: 'مهامي ولوحة التسليم', labelEn: 'My Tasks & Deliverables', icon: ClipboardList },
          ...(canManageDept
            ? [{ id: 'dept_console', labelAr: 'إدارة القسم والترشيحات', labelEn: 'Department Head Console', icon: Briefcase }]
            : []),
          { id: 'career', labelAr: 'مساري الوظيفي', labelEn: 'My Career Timeline', icon: History },
          { id: 'points', labelAr: 'سجل النقاط والترقيات', labelEn: 'Points & Promotions', icon: Award },
        ].map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id as any)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border cursor-pointer transition-all ${
                active
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                  : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{lang === 'ar' ? item.labelAr : item.labelEn}</span>
            </button>
          );
        })}
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.msg}</span>
        </div>
      )}

      {loading ? (
        <AuroraCard className="p-8 flex items-center justify-center gap-2 text-xs text-cyan-300">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{lang === 'ar' ? 'جاري تحميل مساحة العمل...' : 'Loading workspace...'}</span>
        </AuroraCard>
      ) : (
        <>
          {/* Tasks Tab */}
          {subTab === 'tasks' && (
            <AuroraCard className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-white">
                  {lang === 'ar' ? 'المهام المسندة ونطاق القسم' : 'Assigned & Department Tasks'}
                </h3>
                <span className="text-xs text-slate-400 font-mono">{tasks.length}</span>
              </div>

              {tasks.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  {lang === 'ar' ? 'لا توجد مهام مسجلة حالياً في نطاقك.' : 'No tasks found in your scope yet.'}
                </p>
              ) : (
                <div className="space-y-3">
                  {tasks.map((task) => {
                    const dept = deptMap.get(task.departmentId);
                    const draft = deliverableDrafts[task.id] || { url: '', note: '' };
                    const isMine = task.assigneeUserId === user.id;
                    return (
                      <div
                        key={task.id}
                        className="p-4 rounded-2xl bg-slate-950/75 border border-slate-800 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {taskStatusBadge(task.status)}
                              <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-[11px] text-slate-300">
                                {dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : task.departmentId}
                              </span>
                              <span className="text-[11px] font-mono text-amber-300 uppercase">
                                {task.priority}
                              </span>
                            </div>
                            <h4 className="text-sm font-bold text-white">{task.title}</h4>
                            {task.description && (
                              <p className="text-xs text-slate-400">{task.description}</p>
                            )}
                            <div className="text-[11px] text-slate-500">
                              {lang === 'ar' ? 'المكلّف:' : 'Assignee:'}{' '}
                              <span className="text-slate-300">{task.assigneeName}</span>
                              {task.dueDate && ` · ${lang === 'ar' ? 'الموعد:' : 'Due:'} ${task.dueDate}`}
                            </div>
                          </div>
                        </div>

                        {(isMine || canManageDept) && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-slate-800/80">
                            <input
                              type="url"
                              placeholder={
                                lang === 'ar'
                                  ? 'رابط التسليم (Drive / GitHub / Figma...)'
                                  : 'Deliverable URL (Drive / GitHub / Figma...)'
                              }
                              value={draft.url}
                              onChange={(e) =>
                                setDeliverableDrafts((prev) => ({
                                  ...prev,
                                  [task.id]: { ...draft, url: e.target.value },
                                }))
                              }
                              className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
                            />
                            <input
                              type="text"
                              placeholder={lang === 'ar' ? 'ملاحظات التسليم...' : 'Deliverable notes...'}
                              value={draft.note}
                              onChange={(e) =>
                                setDeliverableDrafts((prev) => ({
                                  ...prev,
                                  [task.id]: { ...draft, note: e.target.value },
                                }))
                              }
                              className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
                            />
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          {isMine && task.status === 'todo' && (
                            <button
                              type="button"
                              disabled={busyId === task.id}
                              onClick={() => handleTaskStatusUpdate(task, 'in_progress')}
                              className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-bold cursor-pointer"
                            >
                              {lang === 'ar' ? 'بدء التنفيذ' : 'Start Task'}
                            </button>
                          )}
                          {(isMine || canManageDept) && task.status !== 'completed' && (
                            <button
                              type="button"
                              disabled={busyId === task.id}
                              onClick={() => handleTaskStatusUpdate(task, 'submitted')}
                              className="px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{lang === 'ar' ? 'تسليم المهمة' : 'Submit Deliverable'}</span>
                            </button>
                          )}
                          {canManageDept && task.status !== 'completed' && (
                            <button
                              type="button"
                              disabled={busyId === task.id}
                              onClick={() => handleTaskStatusUpdate(task, 'completed')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{lang === 'ar' ? 'اعتماد الإنجاز' : 'Mark Completed'}</span>
                            </button>
                          )}
                          {task.deliverableUrl && (
                            <a
                              href={task.deliverableUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-cyan-300 flex items-center gap-1"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>{lang === 'ar' ? 'عرض المرفق' : 'View Deliverable'}</span>
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </AuroraCard>
          )}

          {/* Department Head Console */}
          {subTab === 'dept_console' && canManageDept && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Assign Department Task */}
              <AuroraCard className="p-6 space-y-4">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Plus className="w-4 h-4 text-cyan-400" />
                  <span>{lang === 'ar' ? 'إسناد مهمة داخل القسم' : 'Assign Department Task'}</span>
                </h3>
                <form onSubmit={handleCreateTask} className="space-y-3">
                  <select
                    value={taskDeptId}
                    onChange={(e) => setTaskDeptId(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    <option value="">{lang === 'ar' ? 'اختر القسم...' : 'Select department...'}</option>
                    {myDepartments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {lang === 'ar' ? d.nameAr : d.nameEn}
                      </option>
                    ))}
                  </select>
                  <select
                    value={taskAssigneeId}
                    onChange={(e) => setTaskAssigneeId(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    <option value="">{lang === 'ar' ? 'اختر العضو المكلّف...' : 'Select assignee...'}</option>
                    {roster
                      .filter(
                        (r) =>
                          isAdmin ||
                          !taskDeptId ||
                          r.departmentIds.includes(taskDeptId) ||
                          r.userId === user.id
                      )
                      .map((r) => (
                        <option key={r.userId} value={r.userId}>
                          {lang === 'ar' ? r.displayNameAr : r.displayNameEn}
                        </option>
                      ))}
                  </select>
                  <input
                    type="text"
                    placeholder={lang === 'ar' ? 'عنوان المهمة' : 'Task title'}
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <textarea
                    rows={2}
                    placeholder={lang === 'ar' ? 'تفاصيل المهمة المطلوبة...' : 'Task description...'}
                    value={taskDesc}
                    onChange={(e) => setTaskDesc(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={taskPriority}
                      onChange={(e) => setTaskPriority(e.target.value as any)}
                      className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                    >
                      <option value="low">{lang === 'ar' ? 'أولوية منخفضة' : 'Low'}</option>
                      <option value="medium">{lang === 'ar' ? 'أولوية متوسطة' : 'Medium'}</option>
                      <option value="high">{lang === 'ar' ? 'أولوية عالية' : 'High'}</option>
                      <option value="urgent">{lang === 'ar' ? 'عاجل' : 'Urgent'}</option>
                    </select>
                    <input
                      type="date"
                      value={taskDueDate}
                      onChange={(e) => setTaskDueDate(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busyId === 'create_task'}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {lang === 'ar' ? 'إسناد المهمة' : 'Create & Assign Task'}
                  </button>
                </form>
              </AuroraCard>

              {/* Points Nomination + Promotion Request */}
              <div className="space-y-6">
                <AuroraCard className="p-6 space-y-3">
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <Star className="w-4 h-4 text-amber-400" />
                    <span>
                      {lang === 'ar' ? 'ترشيح نقاط أداء لعضو' : 'Nominate Performance Points'}
                    </span>
                  </h3>
                  <form onSubmit={handleNominatePoints} className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={ptsDeptId}
                        onChange={(e) => setPtsDeptId(e.target.value)}
                        required
                        className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                      >
                        <option value="">{lang === 'ar' ? 'القسم...' : 'Department...'}</option>
                        {myDepartments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {lang === 'ar' ? d.nameAr : d.nameEn}
                          </option>
                        ))}
                      </select>
                      <select
                        value={ptsTargetId}
                        onChange={(e) => setPtsTargetId(e.target.value)}
                        required
                        className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                      >
                        <option value="">{lang === 'ar' ? 'العضو...' : 'Member...'}</option>
                        {roster.map((r) => (
                          <option key={r.userId} value={r.teamMemberId || r.userId}>
                            {lang === 'ar' ? r.displayNameAr : r.displayNameEn}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        min={-500}
                        max={500}
                        value={ptsDelta}
                        onChange={(e) => setPtsDelta(Number(e.target.value))}
                        required
                        className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                      />
                      <select
                        value={ptsCategory}
                        onChange={(e) => setPtsCategory(e.target.value as any)}
                        className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                      >
                        <option value="task">{lang === 'ar' ? 'إنجاز مهمة' : 'Task'}</option>
                        <option value="contribution">{lang === 'ar' ? 'مساهمة' : 'Contribution'}</option>
                        <option value="initiative">{lang === 'ar' ? 'مبادرة' : 'Initiative'}</option>
                        <option value="mentorship">{lang === 'ar' ? 'إرشاد' : 'Mentorship'}</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      placeholder={lang === 'ar' ? 'سبب النقاط...' : 'Reason...'}
                      value={ptsReason}
                      onChange={(e) => setPtsReason(e.target.value)}
                      required
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={busyId === 'nominate_pts'}
                      className="w-full py-2 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold cursor-pointer"
                    >
                      {isAdmin
                        ? lang === 'ar'
                          ? 'اعتماد وإضافة النقاط'
                          : 'Award Points'
                        : lang === 'ar'
                        ? 'رفع ترشيح النقاط للمسؤول'
                        : 'Submit for Admin Approval'}
                    </button>
                  </form>
                </AuroraCard>

                <AuroraCard className="p-6 space-y-3">
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                    <span>
                      {lang === 'ar' ? 'رفع طلب ترقية (يتطلب اعتماد المسؤول)' : 'Nominate for Promotion'}
                    </span>
                  </h3>
                  <form onSubmit={handleSubmitPromotion} className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={promoDeptId}
                        onChange={(e) => setPromoDeptId(e.target.value)}
                        required
                        className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                      >
                        <option value="">{lang === 'ar' ? 'القسم...' : 'Department...'}</option>
                        {myDepartments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {lang === 'ar' ? d.nameAr : d.nameEn}
                          </option>
                        ))}
                      </select>
                      <select
                        value={promoMemberId}
                        onChange={(e) => setPromoMemberId(e.target.value)}
                        required
                        className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                      >
                        <option value="">{lang === 'ar' ? 'العضو...' : 'Member...'}</option>
                        {roster
                          .filter((r) => Boolean(r.teamMemberId))
                          .map((r) => (
                            <option key={r.userId} value={r.teamMemberId!}>
                              {lang === 'ar' ? r.displayNameAr : r.displayNameEn}
                            </option>
                          ))}
                      </select>
                    </div>
                    <select
                      value={promoPositionId}
                      onChange={(e) => setPromoPositionId(e.target.value)}
                      required
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                    >
                      <option value="">{lang === 'ar' ? 'المنصب المقترح...' : 'Target position...'}</option>
                      {positions.map((pos) => (
                        <option key={pos.id} value={pos.id}>
                          {lang === 'ar' ? pos.titleAr : pos.titleEn}
                        </option>
                      ))}
                    </select>
                    <textarea
                      rows={2}
                      placeholder={lang === 'ar' ? 'مبررات طلب الترقية...' : 'Justification for promotion...'}
                      value={promoJustification}
                      onChange={(e) => setPromoJustification(e.target.value)}
                      required
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={busyId === 'submit_promo'}
                      className="w-full py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold cursor-pointer"
                    >
                      {lang === 'ar' ? 'إرسال طلب الترقية للإدارة' : 'Submit Promotion Request'}
                    </button>
                  </form>
                </AuroraCard>
              </div>
            </div>
          )}

          {/* Career Timeline */}
          {subTab === 'career' && (
            <AuroraCard className="p-6 space-y-4">
              <h3 className="text-lg font-bold text-white">
                {lang === 'ar' ? 'سجل التدرج الوظيفي والإنجازات (ثابت وغير قابل للتعديل)' : 'Immutable Career Timeline'}
              </h3>
              {careerEvents.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  {lang === 'ar' ? 'لا توجد محطات مسجلة بعد.' : 'No career milestones recorded yet.'}
                </p>
              ) : (
                <div className="space-y-3 border-s-2 border-cyan-500/40 ps-4">
                  {careerEvents.map((ev) => (
                    <div key={ev.id} className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-white">
                          {lang === 'ar' ? ev.titleAr : ev.titleEn}
                        </span>
                        <span className="text-[11px] font-mono text-cyan-300">{ev.effectiveDate}</span>
                      </div>
                      {(ev.detailsAr || ev.detailsEn) && (
                        <p className="text-xs text-slate-400">
                          {lang === 'ar' ? ev.detailsAr || ev.detailsEn : ev.detailsEn || ev.detailsAr}
                        </p>
                      )}
                      <div className="text-[11px] text-slate-500">
                        {lang === 'ar' ? 'بواسطة:' : 'Recorded by:'} {ev.recordedBy}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </AuroraCard>
          )}

          {/* Points & Promotion Requests Status */}
          {subTab === 'points' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <AuroraCard className="p-6 space-y-3">
                <h3 className="text-base font-bold text-white">
                  {lang === 'ar'
                    ? 'سجل النقاط (تقديرية — لا تمنح ترقية تلقائية)'
                    : 'Points Ledger (Advisory Only)'}
                </h3>
                {pointsEntries.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4">
                    {lang === 'ar' ? 'لا توجد سجلات نقاط.' : 'No points records.'}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {pointsEntries.map((entry) => (
                      <div
                        key={entry.id}
                        className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 flex items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="text-xs font-bold text-white">{entry.memberName}</div>
                          <div className="text-[11px] text-slate-400">{entry.reason}</div>
                        </div>
                        <div className="text-end shrink-0 space-y-1">
                          <div
                            className={`text-sm font-black font-mono ${
                              entry.delta >= 0 ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {entry.delta >= 0 ? `+${entry.delta}` : entry.delta}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {entry.status === 'approved'
                              ? lang === 'ar'
                                ? 'معتمدة'
                                : 'Approved'
                              : entry.status === 'rejected'
                              ? lang === 'ar'
                                ? 'مرفوضة'
                                : 'Rejected'
                              : lang === 'ar'
                              ? 'بانتظار الإدارة'
                              : 'Pending Admin'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </AuroraCard>

              <AuroraCard className="p-6 space-y-3">
                <h3 className="text-base font-bold text-white">
                  {lang === 'ar' ? 'طلبات الترقية المرتبطة بنطاقي' : 'Promotion Requests in Scope'}
                </h3>
                {promotions.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4">
                    {lang === 'ar' ? 'لا توجد طلبات ترقية.' : 'No promotion requests.'}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {promotions.map((pr) => (
                      <div
                        key={pr.id}
                        className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">
                            {pr.memberName} →{' '}
                            {lang === 'ar' ? pr.targetPositionTitleAr : pr.targetPositionTitleEn}
                          </span>
                          <StatusIndicator
                            tone={
                              pr.status === 'approved'
                                ? 'emerald'
                                : pr.status === 'rejected'
                                ? 'rose'
                                : 'amber'
                            }
                            label={
                              pr.status === 'approved'
                                ? lang === 'ar'
                                  ? 'مقبولة'
                                  : 'Approved'
                                : pr.status === 'rejected'
                                ? lang === 'ar'
                                  ? 'مرفوضة'
                                  : 'Rejected'
                                : lang === 'ar'
                                ? 'قيد المراجعة'
                                : 'Pending'
                            }
                          />
                        </div>
                        <p className="text-[11px] text-slate-400">{pr.justification}</p>
                        {pr.reviewNote && (
                          <div className="text-[11px] text-cyan-300">
                            {lang === 'ar' ? 'ملاحظة الإدارة:' : 'Admin note:'} {pr.reviewNote}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </AuroraCard>
            </div>
          )}
        </>
      )}
    </div>
  );
};
