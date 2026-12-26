import React, { useCallback, useEffect, useState } from 'react';
import { Language, PlatformUser, UserSessionInfo } from '../types';
import { authService } from '../services/authService';
import { AuroraCard, StatusIndicator } from '../components/ui/AuroraPrimitives';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Laptop,
  Loader2,
  LogOut,
  ShieldCheck,
  Trash2,
  UserCircle2,
  BookOpenCheck,
  Briefcase,
} from 'lucide-react';

interface AccountPortalPageProps {
  lang: Language;
  user: PlatformUser | null;
  onNavigate: (view: string) => void;
  onLogout: () => void;
  extraTabsContent?: {
    teamTab?: React.ReactNode;
    supervisorTab?: React.ReactNode;
  };
}

export const AccountPortalPage: React.FC<AccountPortalPageProps> = ({
  lang,
  user,
  onNavigate,
  onLogout,
  extraTabsContent,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'team' | 'supervisor' | 'devices' | 'security'>(
    'overview'
  );
  const [sessions, setSessions] = useState<UserSessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const loadSessions = useCallback(async () => {
    if (!user) return;
    setLoadingSessions(true);
    const list = await authService.listSessions();
    setSessions(list);
    setLoadingSessions(false);
  }, [user]);

  useEffect(() => {
    if (activeTab === 'devices' || activeTab === 'overview') {
      void loadSessions();
    }
  }, [activeTab, loadSessions]);

  if (!user) {
    return (
      <div className="py-16 px-4 max-w-md mx-auto text-center space-y-4">
        <AuroraCard className="p-8 space-y-4">
          <UserCircle2 className="w-12 h-12 text-cyan-400 mx-auto" />
          <h2 className="text-xl font-black text-white">
            {lang === 'ar' ? 'تسجيل الدخول مطلوب' : 'Sign In Required'}
          </h2>
          <p className="text-xs text-slate-400">
            {lang === 'ar'
              ? 'يرجى تسجيل الدخول بحسابك لعرض لوحة العمل والأجهزة الموثوقة.'
              : 'Sign in with your account to view your workspace and trusted devices.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('admin_login')}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 text-white text-xs font-bold cursor-pointer"
          >
            {lang === 'ar' ? 'الذهاب لتسجيل الدخول' : 'Go to Portal Login'}
          </button>
        </AuroraCard>
      </div>
    );
  }

  const roleLabels: Record<string, { ar: string; en: string }> = {
    super_admin: { ar: 'المسؤول الأعلى', en: 'Super Admin' },
    admin: { ar: 'مسؤول النظام', en: 'Administrator' },
    department_head: { ar: 'رئيس قسم', en: 'Department Head' },
    team_member: { ar: 'عضو فريق', en: 'Team Member' },
    tekvory_supervisor: { ar: 'مشرف TEKVORY', en: 'TEKVORY Supervisor' },
    teacher: { ar: 'معلم / مدرب', en: 'Instructor' },
    student: { ar: 'طالب', en: 'Student' },
  };

  const handleRevokeSession = async (sessionId: string) => {
    const res = await authService.revokeSession(sessionId);
    if (res.success) {
      setNotice({
        type: 'success',
        msg: lang === 'ar' ? 'تم إنهاء الجلسة من هذا الجهاز.' : 'Device session revoked.',
      });
      await loadSessions();
    }
  };

  const handleLogoutAll = async () => {
    const res = await authService.logoutAllDevices();
    if (res.success) {
      onLogout();
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setNotice({
        type: 'error',
        msg: lang === 'ar' ? 'كلمة المرور الجديدة يجب أن لا تقل عن 6 أحرف.' : 'Password must be at least 6 characters.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setNotice({
        type: 'error',
        msg: lang === 'ar' ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.',
      });
      return;
    }
    setPwSaving(true);
    setNotice(null);
    const res = await authService.changeOwnPassword(currentPassword, newPassword);
    setPwSaving(false);
    if (res.success) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice({
        type: 'success',
        msg: lang === 'ar' ? 'تم تحديث كلمة المرور بنجاح.' : 'Password updated successfully.',
      });
    } else {
      setNotice({
        type: 'error',
        msg:
          res.error === 'WRONG_CURRENT_PASSWORD'
            ? lang === 'ar'
              ? 'كلمة المرور الحالية غير صحيحة.'
              : 'Current password is incorrect.'
            : lang === 'ar'
            ? 'تعذر تغيير كلمة المرور.'
            : 'Could not change password.',
      });
    }
  };

  const showTeamWorkspace =
    user.role === 'team_member' ||
    user.role === 'department_head' ||
    user.role === 'admin' ||
    user.role === 'super_admin';
  const showSupervisorWorkspace =
    user.role === 'tekvory_supervisor' ||
    user.role === 'admin' ||
    user.role === 'super_admin';

  return (
    <div className="py-8 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-6">
      {/* Header Card */}
      <AuroraCard className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4" accent="cyan">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusIndicator
              tone="emerald"
              label={lang === 'ar' ? roleLabels[user.role]?.ar || user.role : roleLabels[user.role]?.en || user.role}
            />
            <span className="text-xs font-mono text-[var(--hv-ink-muted)]">@{user.username}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[var(--hv-ink)]">
            {lang === 'ar' ? user.displayNameAr : user.displayNameEn}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(user.role === 'super_admin' || user.role === 'admin') && (
            <button
              type="button"
              onClick={() => onNavigate('admin_dashboard')}
              className="hv-btn-amber text-xs"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{lang === 'ar' ? 'لوحة الإدارة الكاملة' : 'Full Admin Dashboard'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="px-4 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 text-rose-600 dark:text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}</span>
          </button>
        </div>
      </AuroraCard>

      {/* Horizontal Workspace Cards */}
      <div className="flex flex-nowrap overflow-x-auto snap-x gap-2.5 pb-1 no-scrollbar sm:grid sm:grid-cols-3 md:grid-cols-5 sm:overflow-visible">
        {[
          { id: 'overview', labelAr: 'نظرة عامة', labelEn: 'Overview', icon: UserCircle2 },
          ...(showTeamWorkspace && extraTabsContent?.teamTab
            ? [{ id: 'team', labelAr: 'مساحة عمل الفريق', labelEn: 'Team Workspace', icon: Briefcase }]
            : []),
          ...(showSupervisorWorkspace && extraTabsContent?.supervisorTab
            ? [{ id: 'supervisor', labelAr: 'إشراف TEKVORY', labelEn: 'TEKVORY Supervisor', icon: BookOpenCheck }]
            : []),
          { id: 'devices', labelAr: 'الأجهزة الموثوقة (90 يوماً)', labelEn: 'Trusted Devices (90d)', icon: Laptop },
          { id: 'security', labelAr: 'كلمة المرور والأمان', labelEn: 'Password & Security', icon: KeyRound },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              data-active={active ? 'true' : 'false'}
              className="hv-nav-card min-w-[155px] sm:min-w-0 snap-start px-3.5 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Icon className="w-4 h-4 text-[var(--hv-accent-cyan)] shrink-0" />
              <span className="truncate">{lang === 'ar' ? tab.labelAr : tab.labelEn}</span>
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

      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <AuroraCard className="p-5 space-y-2">
            <div className="text-xs text-slate-400">{lang === 'ar' ? 'اسم المستخدم' : 'Username'}</div>
            <div className="text-lg font-mono font-bold text-cyan-300">@{user.username}</div>
          </AuroraCard>
          <AuroraCard className="p-5 space-y-2">
            <div className="text-xs text-slate-400">{lang === 'ar' ? 'الأقسام المرتبطة' : 'Assigned Departments'}</div>
            <div className="text-lg font-mono font-bold text-white tabular-nums">
              {user.departmentIds.length}
            </div>
          </AuroraCard>
          <AuroraCard className="p-5 space-y-2">
            <div className="text-xs text-slate-400">{lang === 'ar' ? 'الأجهزة الموثوقة النشطة' : 'Active Sessions'}</div>
            <div className="text-lg font-mono font-bold text-emerald-300 tabular-nums">
              {sessions.length}
            </div>
          </AuroraCard>
        </div>
      )}

      {activeTab === 'team' && extraTabsContent?.teamTab}
      {activeTab === 'supervisor' && extraTabsContent?.supervisorTab}

      {activeTab === 'devices' && (
        <AuroraCard className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">
                {lang === 'ar' ? 'الأجهزة والجلسات الموثوقة (حتى 90 يوماً)' : 'Active & Trusted Devices (Up to 90 Days)'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {lang === 'ar'
                  ? 'يمكنك إنهاء جلسة أي جهاز فوراً أو تسجيل الخروج من جميع الأجهزة.'
                  : 'Revoke access for any device immediately or sign out from all devices.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogoutAll}
              className="px-4 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-bold cursor-pointer"
            >
              {lang === 'ar' ? 'تسجيل الخروج من كل الأجهزة' : 'Sign Out All Devices'}
            </button>
          </div>

          {loadingSessions ? (
            <div className="py-8 flex items-center justify-center text-cyan-300 gap-2 text-xs">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{lang === 'ar' ? 'جاري تحميل الأجهزة...' : 'Loading devices...'}</span>
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">
              {lang === 'ar' ? 'لا توجد جلسات نشطة مسجلة.' : 'No active sessions found.'}
            </p>
          ) : (
            <div className="space-y-3">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Laptop className="w-4 h-4 text-cyan-400" />
                      <span className="text-sm font-bold text-white">{s.deviceLabel}</span>
                      {s.isCurrent && (
                        <StatusIndicator tone="cyan" label={lang === 'ar' ? 'الجهاز الحالي' : 'Current Device'} />
                      )}
                      {s.isTrustedDevice && (
                        <StatusIndicator tone="emerald" label={lang === 'ar' ? 'موثوق 90 يوماً' : 'Trusted 90d'} />
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      IP: {s.ipMasked} · {lang === 'ar' ? 'ينتهي:' : 'Expires:'}{' '}
                      {s.expiresAt ? new Date(s.expiresAt).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US') : '—'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRevokeSession(s.id)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 text-xs font-bold text-rose-300 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'إلغاء' : 'Revoke'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </AuroraCard>
      )}

      {activeTab === 'security' && (
        <AuroraCard className="p-6 max-w-lg space-y-4">
          <div>
            <h2 className="text-lg font-bold text-white">
              {lang === 'ar' ? 'تغيير كلمة المرور (اختياري)' : 'Change Password (Optional)'}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {lang === 'ar'
                ? 'تغيير كلمة المرور اختياري بالكامل ويمكنك تحديثها في أي وقت.'
                : 'Changing your password is completely optional and available whenever you choose.'}
            </p>
          </div>
          <form onSubmit={handleChangePassword} className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                {lang === 'ar' ? 'كلمة المرور الحالية' : 'Current Password'}
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                {lang === 'ar' ? 'كلمة المرور الجديدة' : 'New Password'}
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={6}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                {lang === 'ar' ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password'}
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={6}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              disabled={pwSaving}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {pwSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{lang === 'ar' ? 'حفظ كلمة المرور' : 'Update Password'}</span>
            </button>
          </form>
        </AuroraCard>
      )}
    </div>
  );
};
