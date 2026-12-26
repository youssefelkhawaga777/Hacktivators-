import React, { useCallback, useEffect, useState } from 'react';
import {
  AuditLogEntry,
  CareerEvent,
  DepartmentItem,
  Language,
  MemberAssignment,
  PlatformUser,
  PlatformUserRole,
  PointsLedgerEntry,
  PositionItem,
  PromotionRequest,
  TeamMemberProfileExtended,
  TeamTask,
  UserSessionInfo,
} from '../../types';
import { platformService } from '../../services/platformService';
import { authService } from '../../services/authService';
import { teamOrgService } from '../../services/teamOrgService';
import { AuroraCard, StatusIndicator } from '../ui/AuroraPrimitives';
import {
  Award,
  Briefcase,
  Building2,
  CheckCircle2,
  Copy,
  Crown,
  Edit3,
  History,
  KeyRound,
  Laptop,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

interface TeamMembersAdminPanelProps {
  lang: Language;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const TeamMembersAdminPanel: React.FC<TeamMembersAdminPanelProps> = ({ lang, onNotify }) => {
  const isAr = lang === 'ar';
  const [subTab, setSubTab] = useState<'directory' | 'org' | 'tasks' | 'points_promo' | 'audit'>('directory');

  const [members, setMembers] = useState<TeamMemberProfileExtended[]>([]);
  const [users, setUsers] = useState<PlatformUser[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [positions, setPositions] = useState<PositionItem[]>([]);
  const [tasks, setTasks] = useState<TeamTask[]>([]);
  const [pointsEntries, setPointsEntries] = useState<PointsLedgerEntry[]>([]);
  const [pointsTotals, setPointsTotals] = useState<Record<string, number>>({});
  const [promotions, setPromotions] = useState<PromotionRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Member Directory Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [roleAr, setRoleAr] = useState('');
  const [roleEn, setRoleEn] = useState('');
  const [isLeader, setIsLeader] = useState(false);
  const [isDepartmentHead, setIsDepartmentHead] = useState(false);
  const [departmentAr, setDepartmentAr] = useState('');
  const [departmentEn, setDepartmentEn] = useState('');
  const [order, setOrder] = useState('1');

  // Extended Profile Modal
  const [profileMember, setProfileMember] = useState<TeamMemberProfileExtended | null>(null);
  const [profAvatar, setProfAvatar] = useState('');
  const [profBioAr, setProfBioAr] = useState('');
  const [profBioEn, setProfBioEn] = useState('');
  const [profSkills, setProfSkills] = useState('');
  const [profAchievements, setProfAchievements] = useState('');
  const [profStatus, setProfStatus] = useState<'active' | 'inactive' | 'alumni'>('active');
  const [profAssignments, setProfAssignments] = useState<MemberAssignment[]>([]);

  // Account Creation / One-Time Password Modal
  const [accountModalMember, setAccountModalMember] = useState<TeamMemberProfileExtended | null>(null);
  const [accRole, setAccRole] = useState<PlatformUserRole>('team_member');
  const [accCustomUsername, setAccCustomUsername] = useState('');
  const [accEmail, setAccEmail] = useState('');
  const [accPhone, setAccPhone] = useState('');
  const [accDeptIds, setAccDeptIds] = useState<string[]>([]);
  const [issuedCredential, setIssuedCredential] = useState<{
    username: string;
    password: string;
  } | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);

  // User Sessions Inspector Modal
  const [sessionsUser, setSessionsUser] = useState<PlatformUser | null>(null);
  const [userSessionsList, setUserSessionsList] = useState<UserSessionInfo[]>([]);

  // Department & Position forms
  const [deptNameAr, setDeptNameAr] = useState('');
  const [deptNameEn, setDeptNameEn] = useState('');
  const [deptDescAr, setDeptDescAr] = useState('');
  const [posTitleAr, setPosTitleAr] = useState('');
  const [posTitleEn, setPosTitleEn] = useState('');
  const [posLevel, setPosLevel] = useState('1');
  const [posIsLeadership, setPosIsLeadership] = useState(false);

  // Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskDeptId, setTaskDeptId] = useState('');
  const [taskAssigneeId, setTaskAssigneeId] = useState('');
  const [taskPriority, setTaskPriority] = useState<TeamTask['priority']>('medium');
  const [taskDueDate, setTaskDueDate] = useState('');

  // Points & Promotion forms
  const [ptsMemberId, setPtsMemberId] = useState('');
  const [ptsDelta, setPtsDelta] = useState('10');
  const [ptsReason, setPtsReason] = useState('');
  const [promoMemberId, setPromoMemberId] = useState('');
  const [promoDeptId, setPromoDeptId] = useState('');
  const [promoPosId, setPromoPosId] = useState('');
  const [promoJustification, setPromoJustification] = useState('');

  // Career & Audit state
  const [careerMemberId, setCareerMemberId] = useState('');
  const [careerEvents, setCareerEvents] = useState<CareerEvent[]>([]);
  const [milestoneTitleAr, setMilestoneTitleAr] = useState('');
  const [milestoneTitleEn, setMilestoneTitleEn] = useState('');
  const [auditFilter, setAuditFilter] = useState('');

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    const [memList, usrList, deptList, posList, taskList, ptsRes, promoList, logsList] = await Promise.all([
      platformService.fetchTeamMembers(),
      authService.fetchAdminUsers(),
      teamOrgService.fetchDepartments(),
      teamOrgService.fetchPositions(),
      teamOrgService.fetchTasks(),
      teamOrgService.fetchPointsLedger(),
      teamOrgService.fetchPromotions(),
      teamOrgService.fetchAuditLogs(120),
    ]);
    setMembers(memList as TeamMemberProfileExtended[]);
    setUsers(usrList);
    setDepartments(deptList);
    setPositions(posList);
    setTasks(taskList);
    setPointsEntries(ptsRes.entries);
    setPointsTotals(ptsRes.totalsByMember);
    setPromotions(promoList);
    setAuditLogs(logsList);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!careerMemberId) {
      setCareerEvents([]);
      return;
    }
    void teamOrgService.fetchCareerTimeline(careerMemberId).then(setCareerEvents);
  }, [careerMemberId]);

  const resetMemberForm = () => {
    setEditingId(null);
    setNameAr('');
    setNameEn('');
    setRoleAr('');
    setRoleEn('');
    setIsLeader(false);
    setIsDepartmentHead(false);
    setDepartmentAr('');
    setDepartmentEn('');
    setOrder(String(members.length + 1));
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!nameAr.trim() && !nameEn.trim()) || (!roleAr.trim() && !roleEn.trim())) {
      onNotify(isAr ? 'الاسم والدور مطلوبان.' : 'Member name and role are required.', 'error');
      return;
    }
    setIsSaving(true);
    const res = await platformService.saveTeamMember({
      id: editingId || undefined,
      nameAr: nameAr.trim() || nameEn.trim(),
      nameEn: nameEn.trim() || nameAr.trim(),
      roleAr: roleAr.trim() || roleEn.trim(),
      roleEn: roleEn.trim() || roleAr.trim(),
      isLeader,
      isDepartmentHead,
      departmentAr: isDepartmentHead ? departmentAr.trim() : '',
      departmentEn: isDepartmentHead ? departmentEn.trim() : '',
      order: Number(order) || 1,
    });
    setIsSaving(false);
    if (!res.success) {
      onNotify(res.error || 'Failed to save member', 'error');
      return;
    }
    resetMemberForm();
    await loadAll();
    onNotify(isAr ? 'تم حفظ بيانات عضو الفريق بنجاح.' : 'Team member saved.');
  };

  const openProfileEditor = (m: TeamMemberProfileExtended) => {
    setProfileMember(m);
    setProfAvatar(m.avatarUrl || '');
    setProfBioAr(m.bioAr || '');
    setProfBioEn(m.bioEn || '');
    setProfSkills((m.skills || []).join(', '));
    setProfAchievements((m.achievements || []).join(', '));
    setProfStatus(m.status || 'active');
    setProfAssignments(Array.isArray(m.assignments) ? m.assignments : []);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileMember) return;
    setIsSaving(true);
    const res = await teamOrgService.updateMemberExtendedProfile(profileMember.id, {
      avatarUrl: profAvatar.trim() || null,
      bioAr: profBioAr.trim(),
      bioEn: profBioEn.trim(),
      skills: profSkills.split(',').map((s) => s.trim()).filter(Boolean),
      achievements: profAchievements.split(',').map((s) => s.trim()).filter(Boolean),
      status: profStatus,
      assignments: profAssignments,
    });
    setIsSaving(false);
    if (!res.success) {
      onNotify(res.error || 'Failed to save profile', 'error');
      return;
    }
    setProfileMember(null);
    await loadAll();
    onNotify(isAr ? 'تم حفظ الملف الموسّع والتعيينات.' : 'Extended profile saved.');
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountModalMember) return;
    setIsSaving(true);
    const res = await authService.createAdminUser({
      displayNameAr: accountModalMember.nameAr || accountModalMember.nameEn,
      displayNameEn: accountModalMember.nameEn || accountModalMember.nameAr,
      username: accCustomUsername.trim() || undefined,
      email: accEmail.trim() || undefined,
      phone: accPhone.trim() || undefined,
      role: accRole,
      departmentIds: accDeptIds,
      teamMemberId: accountModalMember.id,
    });
    setIsSaving(false);
    if (!res.success || !res.user || !res.temporaryPassword) {
      onNotify(res.error || 'Failed to create account', 'error');
      return;
    }
    setIssuedCredential({
      username: res.user.username,
      password: res.temporaryPassword,
    });
    setAccountModalMember(null);
    await loadAll();
    onNotify(isAr ? 'تم إنشاء الحساب وكلمة المرور بنجاح.' : 'Account and 8-char password created.');
  };

  const handleResetUserPassword = async (u: PlatformUser) => {
    const res = await authService.resetAdminUserPassword(u.id);
    if (!res.success || !res.temporaryPassword) {
      onNotify(res.error || 'Reset failed', 'error');
      return;
    }
    setIssuedCredential({
      username: u.username,
      password: res.temporaryPassword,
    });
    onNotify(isAr ? 'تم إصدار كلمة مرور جديدة من 8 أحرف.' : 'Issued new 8-character password.');
  };

  const handleToggleUserStatus = async (u: PlatformUser) => {
    const next = u.status === 'active' ? 'disabled' : 'active';
    const res = await authService.updateAdminUser(u.id, { status: next });
    if (res.success) {
      await loadAll();
      onNotify(
        next === 'disabled'
          ? isAr
            ? 'تم تعطيل الحساب وإنهاء جلساته.'
            : 'Account disabled and sessions revoked.'
          : isAr
          ? 'تم إعادة تفعيل الحساب.'
          : 'Account re-enabled.'
      );
    }
  };

  const openSessionsInspector = async (u: PlatformUser) => {
    setSessionsUser(u);
    setUserSessionsList(await authService.fetchUserSessions(u.id));
  };

  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptNameAr.trim() && !deptNameEn.trim()) return;
    setIsSaving(true);
    const res = await teamOrgService.saveDepartment({
      nameAr: deptNameAr.trim() || deptNameEn.trim(),
      nameEn: deptNameEn.trim() || deptNameAr.trim(),
      descriptionAr: deptDescAr.trim(),
      order: departments.length + 1,
    });
    setIsSaving(false);
    if (res.success) {
      setDeptNameAr('');
      setDeptNameEn('');
      setDeptDescAr('');
      await loadAll();
      onNotify(isAr ? 'تمت إضافة القسم.' : 'Department saved.');
    }
  };

  const handleAddPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!posTitleAr.trim() && !posTitleEn.trim()) return;
    setIsSaving(true);
    const res = await teamOrgService.savePosition({
      titleAr: posTitleAr.trim() || posTitleEn.trim(),
      titleEn: posTitleEn.trim() || posTitleAr.trim(),
      levelOrder: Number(posLevel) || 1,
      isLeadership: posIsLeadership,
    });
    setIsSaving(false);
    if (res.success) {
      setPosTitleAr('');
      setPosTitleEn('');
      setPosLevel('1');
      setPosIsLeadership(false);
      await loadAll();
      onNotify(isAr ? 'تم حفظ المنصب.' : 'Position saved.');
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim() || !taskDeptId || !taskAssigneeId) return;
    setIsSaving(true);
    const res = await teamOrgService.createTask({
      title: taskTitle.trim(),
      description: taskDesc.trim(),
      departmentId: taskDeptId,
      assigneeUserId: taskAssigneeId,
      priority: taskPriority,
      dueDate: taskDueDate || null,
    });
    setIsSaving(false);
    if (res.success) {
      setTaskTitle('');
      setTaskDesc('');
      setTaskDueDate('');
      await loadAll();
      onNotify(isAr ? 'تم تعيين المهمة بنجاح.' : 'Task assigned.');
    } else {
      onNotify(res.error || 'Task creation failed', 'error');
    }
  };

  const handleIssuePoints = async (e: React.FormEvent) => {
    e.preventDefault();
    const deltaNum = Number(ptsDelta);
    if (!ptsMemberId || !Number.isFinite(deltaNum) || deltaNum === 0 || !ptsReason.trim()) return;
    setIsSaving(true);
    const res = await teamOrgService.issuePoints({
      memberId: ptsMemberId,
      delta: deltaNum,
      reason: ptsReason.trim(),
    });
    setIsSaving(false);
    if (res.success) {
      setPtsReason('');
      await loadAll();
      onNotify(isAr ? 'تم تسجيل النقاط في السجل.' : 'Points recorded in ledger.');
    } else {
      onNotify(res.error || 'Points error', 'error');
    }
  };

  const handleSubmitPromotion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoMemberId || !promoPosId || !promoJustification.trim()) return;
    setIsSaving(true);
    const res = await teamOrgService.submitPromotionRequest({
      memberId: promoMemberId,
      targetDepartmentId: promoDeptId || null,
      targetPositionId: promoPosId,
      justification: promoJustification.trim(),
    });
    setIsSaving(false);
    if (res.success) {
      setPromoJustification('');
      await loadAll();
      onNotify(isAr ? 'تم إرسال طلب الترقية للاعتماد اليدوي.' : 'Promotion request submitted.');
    } else {
      onNotify(res.error || 'Failed', 'error');
    }
  };

  const filteredAuditLogs = auditLogs.filter((l) => {
    if (!auditFilter.trim()) return true;
    const q = auditFilter.trim().toLowerCase();
    return (
      l.action.toLowerCase().includes(q) ||
      l.actorName.toLowerCase().includes(q) ||
      l.summary.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'directory', labelAr: 'الأعضاء والحسابات', labelEn: 'Members & Accounts', icon: Users },
            { id: 'org', labelAr: 'الأقسام والمناصب', labelEn: 'Departments & Positions', icon: Building2 },
            { id: 'tasks', labelAr: 'المهام القسمية', labelEn: 'Department Tasks', icon: ListChecks },
            { id: 'points_promo', labelAr: 'النقاط والترقيات', labelEn: 'Points & Promotions', icon: TrendingUp },
            { id: 'audit', labelAr: 'المسار الوظيفي وسجل المراجعة', labelEn: 'Career & Audit Log', icon: History },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id as any)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-all ${
                  active
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{isAr ? tab.labelAr : tab.labelEn}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      {/* One-time generated 8-char password banner */}
      {issuedCredential && (
        <AuroraCard className="p-5 border-emerald-500/50 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
              <KeyRound className="w-4 h-4" />
              <span>
                {isAr
                  ? 'بيانات الدخول الصادرة (كلمة مرور عشوائية من 8 أحرف — بدون تغيير إجباري)'
                  : 'Issued Credentials (8-Char Alphanumeric Password — No Forced Change)'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIssuedCredential(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono" dir="ltr">
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-slate-400 mb-0.5">Username:</div>
              <div className="text-cyan-300 font-bold text-sm">{issuedCredential.username}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-slate-400 mb-0.5">Password (8 chars):</div>
              <div className="text-emerald-300 font-bold text-sm tracking-wider">
                {issuedCredential.password}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(
                `Username: ${issuedCredential.username}\nPassword: ${issuedCredential.password}`
              );
              setCopiedCred(true);
              setTimeout(() => setCopiedCred(false), 2000);
            }}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{copiedCred ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ البيانات' : 'Copy Credentials'}</span>
          </button>
        </AuroraCard>
      )}

      {/* TAB 1: MEMBERS & ACCOUNTS */}
      {subTab === 'directory' && (
        <div className="space-y-6">
          <form onSubmit={handleSaveMember} className="aurora-card border border-slate-700/80 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <Users className="w-5 h-5 text-cyan-400" />
                <h2 className="text-base sm:text-lg font-bold text-white">
                  {editingId
                    ? isAr
                      ? 'تعديل بيانات عضو الفريق'
                      : 'Edit Team Member'
                    : isAr
                    ? 'إضافة عضو فريق جديد'
                    : 'Add Team Member'}
                </h2>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetMemberForm}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  {isAr ? 'الاسم بالعربية' : 'Name (Arabic)'} *
                </label>
                <input
                  type="text"
                  required
                  value={nameAr}
                  onChange={(e) => setNameAr(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  {isAr ? 'الاسم بالإنجليزية' : 'Name (English)'} *
                </label>
                <input
                  type="text"
                  required
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  {isAr ? 'الدور / المهمة (عربي)' : 'Role / Task (AR)'} *
                </label>
                <input
                  type="text"
                  required
                  value={roleAr}
                  onChange={(e) => setRoleAr(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  {isAr ? 'الدور / المهمة (إنجليزي)' : 'Role / Task (EN)'} *
                </label>
                <input
                  type="text"
                  required
                  value={roleEn}
                  onChange={(e) => setRoleEn(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  {isAr ? 'هل هو قائد الفريق؟' : 'Is Team Leader?'}
                </label>
                <select
                  value={isLeader ? 'yes' : 'no'}
                  onChange={(e) => setIsLeader(e.target.value === 'yes')}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
                >
                  <option value="no">{isAr ? 'لا' : 'No'}</option>
                  <option value="yes">{isAr ? 'نعم' : 'Yes'}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  {isAr ? 'هل هو رئيس قسم؟' : 'Is Department Head?'}
                </label>
                <select
                  value={isDepartmentHead ? 'yes' : 'no'}
                  onChange={(e) => setIsDepartmentHead(e.target.value === 'yes')}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
                >
                  <option value="no">{isAr ? 'لا' : 'No'}</option>
                  <option value="yes">{isAr ? 'نعم' : 'Yes'}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  {isAr ? 'ترتيب العرض' : 'Display Order'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={order}
                  onChange={(e) => setOrder(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs font-mono text-white"
                />
              </div>
            </div>

            {isDepartmentHead && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-cyan-950/20 border border-cyan-500/30">
                <div>
                  <label className="block text-xs font-bold text-cyan-300 mb-1">
                    {isAr ? 'اسم القسم (عربي) *' : 'Department Name (AR) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={departmentAr}
                    onChange={(e) => setDepartmentAr(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-cyan-300 mb-1">
                    {isAr ? 'اسم القسم (إنجليزي) *' : 'Department Name (EN) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={departmentEn}
                    onChange={(e) => setDepartmentEn(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : editingId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>{editingId ? (isAr ? 'حفظ التعديل' : 'Save Changes') : isAr ? 'إضافة العضو' : 'Add Member'}</span>
              </button>
            </div>
          </form>

          {/* Directory + Linked User Accounts */}
          <div className="aurora-card border border-slate-700/80 rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-white">
              {isAr ? `أعضاء الفريق المسجلون (${members.length})` : `Team Directory (${members.length})`}
            </h3>
            {isLoading ? (
              <Loader2 className="w-6 h-6 text-cyan-400 animate-spin mx-auto" />
            ) : members.length === 0 ? (
              <p className="text-xs text-slate-400">{isAr ? 'لم تتم إضافة أعضاء بعد.' : 'No members added yet.'}</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {members.map((m) => {
                  const linkedUser = users.find((u) => u.id === m.userId || u.teamMemberId === m.id);
                  const pts = pointsTotals[m.id] || 0;
                  return (
                    <div
                      key={m.id}
                      className="bg-slate-950/75 border border-slate-800 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 text-xs">
                          <div className="flex items-center gap-2 font-bold text-white text-sm">
                            <span>{isAr ? m.nameAr : m.nameEn}</span>
                            {m.isLeader && <Crown className="w-3.5 h-3.5 text-amber-400" />}
                          </div>
                          <div className="text-slate-300">{isAr ? m.roleAr : m.roleEn}</div>
                          {linkedUser ? (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <span className="font-mono text-cyan-300 text-[11px]">@{linkedUser.username}</span>
                              <StatusIndicator
                                tone={linkedUser.status === 'active' ? 'emerald' : 'rose'}
                                label={linkedUser.role}
                              />
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-500">
                              {isAr ? 'بدون حساب دخول بعد' : 'No login account yet'}
                            </span>
                          )}
                          <div className="text-[11px] font-mono text-amber-300">
                            {isAr ? `النقاط المعتمدة: ${pts}` : `Approved Points: ${pts}`}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openProfileEditor(m)}
                            title={isAr ? 'الملف والتعيينات' : 'Profile & Assignments'}
                            className="p-1.5 rounded-lg bg-slate-900 text-cyan-300 border border-slate-700 cursor-pointer"
                          >
                            <Briefcase className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(m.id);
                              setNameAr(m.nameAr);
                              setNameEn(m.nameEn);
                              setRoleAr(m.roleAr);
                              setRoleEn(m.roleEn);
                              setIsLeader(m.isLeader);
                              setIsDepartmentHead(m.isDepartmentHead);
                              setDepartmentAr(m.departmentAr || '');
                              setDepartmentEn(m.departmentEn || '');
                              setOrder(String(m.order || 1));
                            }}
                            className="p-1.5 rounded-lg bg-slate-900 text-amber-400 border border-slate-700 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (await platformService.deleteTeamMember(m.id)) {
                                await loadAll();
                                onNotify(isAr ? 'تم حذف العضو.' : 'Member removed.');
                              }
                            }}
                            className="p-1.5 rounded-lg bg-slate-900 text-rose-400 border border-slate-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800/80">
                        {!linkedUser ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAccountModalMember(m);
                              setAccRole(m.isDepartmentHead ? 'department_head' : 'team_member');
                              setAccCustomUsername('');
                              setAccEmail('');
                              setAccPhone('');
                              setAccDeptIds([]);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>{isAr ? 'إنشاء حساب + كلمة مرور (8 أحرف)' : 'Create Account (8-char Pass)'}</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleResetUserPassword(linkedUser)}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>{isAr ? 'إصدار كلمة مرور جديدة' : 'Reset 8-char Pass'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void openSessionsInspector(linkedUser)}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Laptop className="w-3 h-3 text-cyan-400" />
                              <span>{isAr ? 'الأجهزة' : 'Devices'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleUserStatus(linkedUser)}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-bold text-slate-300 cursor-pointer"
                            >
                              {linkedUser.status === 'active'
                                ? isAr
                                  ? 'تعطيل'
                                  : 'Disable'
                                : isAr
                                ? 'تفعيل'
                                : 'Enable'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DEPARTMENTS & POSITIONS */}
      {subTab === 'org' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <AuroraCard className="p-6 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-cyan-400" />
              <span>{isAr ? 'إدارة الأقسام' : 'Departments'}</span>
            </h3>
            <form onSubmit={handleAddDepartment} className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  placeholder={isAr ? 'اسم القسم (عربي)' : 'Name (AR)'}
                  value={deptNameAr}
                  onChange={(e) => setDeptNameAr(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  placeholder={isAr ? 'اسم القسم (إنجليزي)' : 'Name (EN)'}
                  value={deptNameEn}
                  onChange={(e) => setDeptNameEn(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <input
                type="text"
                placeholder={isAr ? 'وصف القسم' : 'Department description'}
                value={deptDescAr}
                onChange={(e) => setDeptDescAr(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 rounded-xl bg-cyan-600 text-white text-xs font-bold cursor-pointer"
              >
                {isAr ? 'إضافة قسم' : 'Add Department'}
              </button>
            </form>
            <div className="space-y-2 pt-2">
              {departments.map((d) => (
                <div
                  key={d.id}
                  className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-white">{isAr ? d.nameAr : d.nameEn}</div>
                    {d.descriptionAr && <div className="text-slate-400">{d.descriptionAr}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await teamOrgService.deleteDepartment(d.id)) await loadAll();
                    }}
                    className="p-1.5 text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </AuroraCard>

          <AuroraCard className="p-6 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-400" />
              <span>{isAr ? 'المناصب والمسارات الوظيفية' : 'Positions & Roles'}</span>
            </h3>
            <form onSubmit={handleAddPosition} className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  placeholder={isAr ? 'المسمى الوظيفي (عربي)' : 'Title (AR)'}
                  value={posTitleAr}
                  onChange={(e) => setPosTitleAr(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  placeholder={isAr ? 'المسمى الوظيفي (إنجليزي)' : 'Title (EN)'}
                  value={posTitleEn}
                  onChange={(e) => setPosTitleEn(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={1}
                  value={posLevel}
                  onChange={(e) => setPosLevel(e.target.value)}
                  className="w-24 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white font-mono"
                />
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={posIsLeadership}
                    onChange={(e) => setPosIsLeadership(e.target.checked)}
                  />
                  <span>{isAr ? 'منصب قيادي' : 'Leadership Role'}</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer"
              >
                {isAr ? 'إضافة منصب' : 'Add Position'}
              </button>
            </form>
            <div className="space-y-2 pt-2">
              {positions.map((p) => (
                <div
                  key={p.id}
                  className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-white">
                      L{p.levelOrder} · {isAr ? p.titleAr : p.titleEn}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await teamOrgService.deletePosition(p.id)) await loadAll();
                    }}
                    className="p-1.5 text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </AuroraCard>
        </div>
      )}

      {/* TAB 3: TASKS BOARD */}
      {subTab === 'tasks' && (
        <div className="space-y-6">
          <AuroraCard className="p-6 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-cyan-400" />
              <span>{isAr ? 'إسناد مهمة جديدة' : 'Assign Department Task'}</span>
            </h3>
            <form onSubmit={handleCreateTask} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder={isAr ? 'عنوان المهمة' : 'Task title'}
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
              <select
                required
                value={taskDeptId}
                onChange={(e) => setTaskDeptId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              >
                <option value="">{isAr ? 'اختر القسم...' : 'Select department...'}</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {isAr ? d.nameAr : d.nameEn}
                  </option>
                ))}
              </select>
              <select
                required
                value={taskAssigneeId}
                onChange={(e) => setTaskAssigneeId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              >
                <option value="">{isAr ? 'اختر العضو (بحساب دخول)...' : 'Select assignee account...'}</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {isAr ? u.displayNameAr : u.displayNameEn} (@{u.username})
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as any)}
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="low">{isAr ? 'أولوية منخفضة' : 'Low'}</option>
                  <option value="medium">{isAr ? 'متوسطة' : 'Medium'}</option>
                  <option value="high">{isAr ? 'عالية' : 'High'}</option>
                  <option value="urgent">{isAr ? 'عاجلة' : 'Urgent'}</option>
                </select>
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={(e) => setTaskDueDate(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <textarea
                rows={2}
                placeholder={isAr ? 'تفاصيل المهمة...' : 'Task description...'}
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
                className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl bg-cyan-600 text-white text-xs font-bold cursor-pointer"
                >
                  {isAr ? 'إسناد المهمة' : 'Assign Task'}
                </button>
              </div>
            </form>
          </AuroraCard>

          <AuroraCard className="p-6 space-y-3">
            <h3 className="text-base font-bold text-white">
              {isAr ? `جميع المهام (${tasks.length})` : `All Tasks (${tasks.length})`}
            </h3>
            <div className="space-y-2.5">
              {tasks.map((t) => (
                <div
                  key={t.id}
                  className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="font-bold text-white text-sm">{t.title}</div>
                    <div className="text-slate-400">
                      {t.assigneeName} · {t.priority.toUpperCase()} · {t.dueDate || '—'}
                    </div>
                    {t.deliverableUrl && (
                      <a
                        href={t.deliverableUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-cyan-400 underline block"
                      >
                        {t.deliverableUrl}
                      </a>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={t.status}
                      onChange={async (e) => {
                        await teamOrgService.updateTask(t.id, { status: e.target.value as any });
                        await loadAll();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    >
                      <option value="todo">To Do</option>
                      <option value="in_progress">In Progress</option>
                      <option value="submitted">Submitted</option>
                      <option value="completed">Completed</option>
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        if (await teamOrgService.deleteTask(t.id)) await loadAll();
                      }}
                      className="p-1.5 text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </AuroraCard>
        </div>
      )}

      {/* TAB 4: POINTS LEDGER & NON-AUTOMATIC PROMOTION APPROVALS */}
      {subTab === 'points_promo' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <AuroraCard className="p-6 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>{isAr ? 'سجل النقاط (إرشادي فقط — لا يرقّي تلقائياً)' : 'Points Ledger (Advisory Only)'}</span>
            </h3>
            <form onSubmit={handleIssuePoints} className="space-y-2.5">
              <div className="grid grid-cols-3 gap-2">
                <select
                  required
                  value={ptsMemberId}
                  onChange={(e) => setPtsMemberId(e.target.value)}
                  className="col-span-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="">{isAr ? 'اختر العضو...' : 'Select member...'}</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {isAr ? m.nameAr : m.nameEn}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  required
                  value={ptsDelta}
                  onChange={(e) => setPtsDelta(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white font-mono"
                />
              </div>
              <input
                type="text"
                required
                placeholder={isAr ? 'سبب منح أو خصم النقاط' : 'Reason for points adjustment'}
                value={ptsReason}
                onChange={(e) => setPtsReason(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer"
              >
                {isAr ? 'تسجيل النقاط' : 'Record Points'}
              </button>
            </form>

            <div className="space-y-2 max-h-96 overflow-y-auto pt-2">
              {pointsEntries.map((p) => (
                <div
                  key={p.id}
                  className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-white">
                      {p.memberName} ·{' '}
                      <span className={p.delta >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {p.delta >= 0 ? `+${p.delta}` : p.delta}
                      </span>
                    </div>
                    <div className="text-slate-400">{p.reason}</div>
                  </div>
                  {p.status === 'pending_admin' ? (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await teamOrgService.reviewPointsEntry(p.id, 'approve');
                          await loadAll();
                        }}
                        className="px-2 py-1 rounded bg-emerald-600 text-white font-bold cursor-pointer"
                      >
                        {isAr ? 'اعتماد' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await teamOrgService.reviewPointsEntry(p.id, 'reject');
                          await loadAll();
                        }}
                        className="px-2 py-1 rounded bg-rose-700 text-white font-bold cursor-pointer"
                      >
                        {isAr ? 'رفض' : 'Reject'}
                      </button>
                    </div>
                  ) : (
                    <StatusIndicator tone={p.status === 'approved' ? 'emerald' : 'rose'} label={p.status} />
                  )}
                </div>
              ))}
            </div>
          </AuroraCard>

          <AuroraCard className="p-6 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-cyan-400" />
              <span>{isAr ? 'الترقيات (تتطلب موافقة صريحة من الإدارة)' : 'Promotions (Explicit Admin Approval Only)'}</span>
            </h3>
            <form onSubmit={handleSubmitPromotion} className="space-y-2.5">
              <select
                required
                value={promoMemberId}
                onChange={(e) => setPromoMemberId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              >
                <option value="">{isAr ? 'اختر العضو للترقية...' : 'Select member...'}</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {isAr ? m.nameAr : m.nameEn} ({pointsTotals[m.id] || 0} pts)
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={promoDeptId}
                  onChange={(e) => setPromoDeptId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="">{isAr ? 'القسم المستهدف (اختياري)' : 'Target Department'}</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {isAr ? d.nameAr : d.nameEn}
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={promoPosId}
                  onChange={(e) => setPromoPosId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="">{isAr ? 'المنصب المستهدف...' : 'Target Position...'}</option>
                  {positions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {isAr ? p.titleAr : p.titleEn}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                required
                placeholder={isAr ? 'مبرر الترقية...' : 'Promotion justification...'}
                value={promoJustification}
                onChange={(e) => setPromoJustification(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 rounded-xl bg-cyan-600 text-white text-xs font-bold cursor-pointer"
              >
                {isAr ? 'إنشاء طلب ترقية' : 'Submit Promotion Request'}
              </button>
            </form>

            <div className="space-y-2.5 max-h-96 overflow-y-auto pt-2">
              {promotions.map((pr) => (
                <div
                  key={pr.id}
                  className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-white">
                      {pr.memberName} → {isAr ? pr.targetPositionTitleAr : pr.targetPositionTitleEn}
                    </div>
                    <span className="text-[11px] font-mono text-amber-300">
                      {pr.advisoryPointsAtRequest} pts
                    </span>
                  </div>
                  <p className="text-slate-400">{pr.justification}</p>
                  {pr.status === 'pending' ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await teamOrgService.reviewPromotion(pr.id, 'approve');
                          if (r.success) {
                            await loadAll();
                            onNotify(isAr ? 'تم اعتماد الترقية وتحديث المسار الوظيفي.' : 'Promotion approved.');
                          }
                        }}
                        className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isAr ? 'اعتماد الترقية' : 'Approve Promotion'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await teamOrgService.reviewPromotion(pr.id, 'reject');
                          if (r.success) {
                            await loadAll();
                            onNotify(isAr ? 'تم رفض الطلب.' : 'Promotion rejected.');
                          }
                        }}
                        className="px-3 py-1 rounded-lg bg-rose-700 text-white font-bold cursor-pointer"
                      >
                        {isAr ? 'رفض' : 'Reject'}
                      </button>
                    </div>
                  ) : (
                    <StatusIndicator tone={pr.status === 'approved' ? 'emerald' : 'rose'} label={pr.status} />
                  )}
                </div>
              ))}
            </div>
          </AuroraCard>
        </div>
      )}

      {/* TAB 5: CAREER TIMELINE & AUDIT LOG */}
      {subTab === 'audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <AuroraCard className="p-6 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <History className="w-4 h-4 text-cyan-400" />
              <span>{isAr ? 'المسار الوظيفي الدائم للعضو' : 'Immutable Member Career Timeline'}</span>
            </h3>
            <select
              value={careerMemberId}
              onChange={(e) => setCareerMemberId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            >
              <option value="">{isAr ? 'اختر عضواً لعرض تاريخه الوظيفي...' : 'Select a member...'}</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {isAr ? m.nameAr : m.nameEn}
                </option>
              ))}
            </select>

            {careerMemberId && (
              <>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder={isAr ? 'إنجاز أو محطة جديدة (عربي)' : 'New milestone (AR)'}
                    value={milestoneTitleAr}
                    onChange={(e) => setMilestoneTitleAr(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <input
                    type="text"
                    placeholder={isAr ? 'إنجليزي' : 'EN'}
                    value={milestoneTitleEn}
                    onChange={(e) => setMilestoneTitleEn(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!milestoneTitleAr.trim() && !milestoneTitleEn.trim()) return;
                      await teamOrgService.addCareerMilestone({
                        memberId: careerMemberId,
                        titleAr: milestoneTitleAr.trim() || milestoneTitleEn.trim(),
                        titleEn: milestoneTitleEn.trim() || milestoneTitleAr.trim(),
                      });
                      setMilestoneTitleAr('');
                      setMilestoneTitleEn('');
                      setCareerEvents(await teamOrgService.fetchCareerTimeline(careerMemberId));
                    }}
                    className="px-3 py-2 rounded-xl bg-cyan-600 text-white text-xs font-bold cursor-pointer"
                  >
                    {isAr ? 'إضافة' : 'Add'}
                  </button>
                </div>

                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {careerEvents.map((ev) => (
                    <div key={ev.id} className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 text-xs space-y-1">
                      <div className="font-bold text-white">{isAr ? ev.titleAr : ev.titleEn}</div>
                      <div className="text-slate-400 font-mono text-[11px]">
                        {ev.effectiveDate} · {ev.eventType} · {ev.recordedBy}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </AuroraCard>

          <AuroraCard className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                <span>{isAr ? 'سجل التدقيق الأمني والعمليات' : 'System Audit Logs'}</span>
              </h3>
              <input
                type="text"
                placeholder={isAr ? 'تصفية السجل...' : 'Filter logs...'}
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {filteredAuditLogs.map((log) => (
                <div key={log.id} className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-cyan-300">{log.action}</span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {new Date(log.createdAt).toLocaleString(isAr ? 'ar-EG' : 'en-US')}
                    </span>
                  </div>
                  <div className="text-slate-200">{log.summary}</div>
                  <div className="text-[11px] text-slate-400">
                    {log.actorName} ({log.actorRole})
                  </div>
                </div>
              ))}
            </div>
          </AuroraCard>
        </div>
      )}

      {/* Modal: Create Login Account */}
      {accountModalMember && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <AuroraCard className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {isAr ? 'إنشاء حساب عضو' : 'Create Member Account'}
              </h3>
              <button
                type="button"
                onClick={() => setAccountModalMember(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateAccount} className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-300">
                {isAr ? accountModalMember.nameAr : accountModalMember.nameEn}
              </div>
              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  {isAr ? 'اسم المستخدم (اختياري — التلقائي firstname.lastname)' : 'Username (auto firstname.lastname)'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  placeholder="firstname.lastname"
                  value={accCustomUsername}
                  onChange={(e) => setAccCustomUsername(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-300 mb-1">{isAr ? 'الصلاحية' : 'Role'}</label>
                <select
                  value={accRole}
                  onChange={(e) => setAccRole(e.target.value as PlatformUserRole)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                >
                  <option value="team_member">Team Member</option>
                  <option value="department_head">Department Head</option>
                  <option value="tekvory_supervisor">TEKVORY Supervisor</option>
                  <option value="admin">Administrator</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>
              {departments.length > 0 && (
                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    {isAr ? 'الأقسام المصرّح بها' : 'Authorized Departments'}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {departments.map((d) => {
                      const checked = accDeptIds.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() =>
                            setAccDeptIds((prev) =>
                              checked ? prev.filter((id) => id !== d.id) : [...prev, d.id]
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                            checked
                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                              : 'bg-slate-950 border-slate-800 text-slate-400'
                          }`}
                        >
                          {isAr ? d.nameAr : d.nameEn}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="email"
                  placeholder="Email (optional)"
                  value={accEmail}
                  onChange={(e) => setAccEmail(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
                <input
                  type="tel"
                  placeholder="Phone (optional)"
                  value={accPhone}
                  onChange={(e) => setAccPhone(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 text-white font-bold cursor-pointer"
              >
                {isAr ? 'إصدار الحساب وكلمة المرور (8 أحرف)' : 'Create Account (8-Char Password)'}
              </button>
            </form>
          </AuroraCard>
        </div>
      )}

      {/* Modal: Extended Member Profile & Multi-Assignments */}
      {profileMember && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <AuroraCard className="w-full max-w-lg p-6 space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {isAr ? 'تخصيص الملف الشخصي والمناصب' : 'Member Profile & Assignments'}
              </h3>
              <button
                type="button"
                onClick={() => setProfileMember(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProfile} className="space-y-3 text-xs">
              <input
                type="url"
                placeholder={isAr ? 'رابط الصورة الشخصية (URL)' : 'Avatar URL (optional)'}
                value={profAvatar}
                onChange={(e) => setProfAvatar(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              />
              <textarea
                rows={2}
                placeholder={isAr ? 'نبذة مختصرة بالعربية' : 'Bio (AR)'}
                value={profBioAr}
                onChange={(e) => setProfBioAr(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              />
              <input
                type="text"
                placeholder={isAr ? 'المهارات (مفصولة بفاصلة ,)' : 'Skills (comma separated)'}
                value={profSkills}
                onChange={(e) => setProfSkills(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              />
              <input
                type="text"
                placeholder={isAr ? 'الإنجازات (مفصولة بفاصلة ,)' : 'Achievements (comma separated)'}
                value={profAchievements}
                onChange={(e) => setProfAchievements(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              />
              <select
                value={profStatus}
                onChange={(e) => setProfStatus(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              >
                <option value="active">{isAr ? 'نشط (يظهر في الدليل)' : 'Active'}</option>
                <option value="alumni">{isAr ? 'خريج / سابق' : 'Alumni'}</option>
                <option value="inactive">{isAr ? 'غير نشط (مخفي)' : 'Inactive'}</option>
              </select>

              {/* Multi-Assignment Builder */}
              <div className="space-y-2 border-t border-slate-800 pt-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-300">
                    {isAr ? 'التعيينات المتعددة بالأقسام' : 'Simultaneous Assignments'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setProfAssignments((prev) => [
                        ...prev,
                        {
                          id: `asgn_${Date.now()}`,
                          departmentId: departments[0]?.id || '',
                          departmentNameAr: departments[0]?.nameAr || '',
                          departmentNameEn: departments[0]?.nameEn || '',
                          positionId: positions[0]?.id || '',
                          positionTitleAr: positions[0]?.titleAr || '',
                          positionTitleEn: positions[0]?.titleEn || '',
                          isPrimary: prev.length === 0,
                          assignedAt: new Date().toISOString(),
                        },
                      ])
                    }
                    className="px-2.5 py-1 rounded bg-cyan-600/30 text-cyan-200 font-bold cursor-pointer"
                  >
                    + {isAr ? 'تعيين' : 'Assign'}
                  </button>
                </div>
                {profAssignments.map((a, idx) => (
                  <div key={a.id} className="grid grid-cols-2 gap-1.5 p-2 rounded-lg bg-slate-950 border border-slate-800">
                    <select
                      value={a.departmentId}
                      onChange={(e) => {
                        const d = departments.find((x) => x.id === e.target.value);
                        setProfAssignments((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  departmentId: e.target.value,
                                  departmentNameAr: d?.nameAr || '',
                                  departmentNameEn: d?.nameEn || '',
                                }
                              : item
                          )
                        );
                      }}
                      className="px-2 py-1 rounded bg-slate-900 text-white"
                    >
                      <option value="">Dept...</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {isAr ? d.nameAr : d.nameEn}
                        </option>
                      ))}
                    </select>
                    <select
                      value={a.positionId}
                      onChange={(e) => {
                        const p = positions.find((x) => x.id === e.target.value);
                        setProfAssignments((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  positionId: e.target.value,
                                  positionTitleAr: p?.titleAr || '',
                                  positionTitleEn: p?.titleEn || '',
                                }
                              : item
                          )
                        );
                      }}
                      className="px-2 py-1 rounded bg-slate-900 text-white"
                    >
                      <option value="">Position...</option>
                      {positions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {isAr ? p.titleAr : p.titleEn}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-2.5 rounded-xl bg-cyan-600 text-white font-bold cursor-pointer"
              >
                {isAr ? 'حفظ التغييرات' : 'Save Profile'}
              </button>
            </form>
          </AuroraCard>
        </div>
      )}

      {/* Modal: User Active & Trusted Devices Inspector */}
      {sessionsUser && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <AuroraCard className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                @{sessionsUser.username} · {isAr ? 'الأجهزة النشطة' : 'Active Devices'}
              </h3>
              <button
                type="button"
                onClick={() => setSessionsUser(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
              {userSessionsList.length === 0 ? (
                <p className="text-slate-400">{isAr ? 'لا توجد جلسات نشطة.' : 'No active sessions.'}</p>
              ) : (
                userSessionsList.map((s) => (
                  <div key={s.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                    <div className="font-bold text-white">{s.deviceLabel}</div>
                    <div className="text-slate-400 font-mono text-[11px]">
                      {s.isTrustedDevice ? 'Trusted 90d' : 'Standard'} · {s.ipMasked}
                    </div>
                  </div>
                ))
              )}
            </div>
            {userSessionsList.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await authService.revokeAllUserSessions(sessionsUser.id);
                  setUserSessionsList([]);
                  onNotify(isAr ? 'تم إنهاء جميع الجلسات لهذا العضو.' : 'All sessions revoked.');
                }}
                className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                {isAr ? 'تسجيل خروج إجباري من كل الأجهزة' : 'Force Sign Out All Devices'}
              </button>
            )}
          </AuroraCard>
        </div>
      )}
    </div>
  );
};
