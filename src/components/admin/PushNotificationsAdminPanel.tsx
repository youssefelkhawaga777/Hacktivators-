import React, { useCallback, useEffect, useState } from 'react';
import {
  AcademyGroup,
  DepartmentItem,
  Language,
  PlatformEvent,
  PlatformUser,
  PushAudienceType,
  PushCampaignRecord,
} from '../../types';
import { authFetch } from '../../services/authService';
import { teamOrgService } from '../../services/teamOrgService';
import { tekvoryService } from '../../services/tekvoryService';
import { platformService } from '../../services/platformService';
import { StatusIndicator } from '../ui/AuroraPrimitives';
import {
  BellRing,
  CheckCircle2,
  Loader2,
  Radio,
  RefreshCw,
  Send,
  Users,
} from 'lucide-react';

interface PushNotificationsAdminPanelProps {
  lang: Language;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const PushNotificationsAdminPanel: React.FC<PushNotificationsAdminPanelProps> = ({
  lang,
  onNotify,
}) => {
  const isAr = lang === 'ar';
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<PushCampaignRecord[]>([]);
  const [activeSubscribers, setActiveSubscribers] = useState(0);
  const [byPlatform, setByPlatform] = useState({ ios: 0, android: 0, desktop: 0 });

  // Reference lists for targeting dropdowns
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [users, setUsers] = useState<PlatformUser[]>([]);
  const [tekvoryGroups, setTekvoryGroups] = useState<AcademyGroup[]>([]);
  const [events, setEvents] = useState<PlatformEvent[]>([]);

  // Broadcast form
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [bodyAr, setBodyAr] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [audienceType, setAudienceType] = useState<PushAudienceType>('all');
  const [audienceTargetId, setAudienceTargetId] = useState('');
  const [targetView, setTargetView] = useState('welcome');
  const [sending, setSending] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [campRes, deptList, tekData, evtList, usersRes] = await Promise.all([
        authFetch('/api/admin/push/campaigns', { cache: 'no-store' }),
        teamOrgService.fetchDepartments(),
        tekvoryService.fetchAdminOverview(),
        platformService.fetchAdminEvents(),
        authFetch('/api/admin/users', { cache: 'no-store' }),
      ]);
      if (campRes.ok) {
        const d = await campRes.json();
        setCampaigns(Array.isArray(d.campaigns) ? d.campaigns : []);
        setActiveSubscribers(Number(d.activeSubscribersCount || 0));
        setByPlatform(d.byPlatform || { ios: 0, android: 0, desktop: 0 });
      }
      setDepartments(deptList);
      setTekvoryGroups(tekData?.groups || []);
      setEvents(Array.isArray(evtList?.events) ? evtList.events : []);
      if (usersRes.ok) {
        const uData = await usersRes.json().catch(() => ({}));
        setUsers(Array.isArray(uData.users) ? uData.users : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleAr.trim() || !bodyAr.trim()) return;
    setSending(true);
    const res = await authFetch('/api/admin/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleAr: titleAr.trim(),
        titleEn: titleEn.trim() || titleAr.trim(),
        bodyAr: bodyAr.trim(),
        bodyEn: bodyEn.trim() || bodyAr.trim(),
        audienceType,
        audienceTargetId: audienceTargetId || null,
        targetView,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSending(false);
    if (!res.ok || !data.success) {
      onNotify(data.error || 'Failed to send push notification.', 'error');
      return;
    }
    setTitleAr('');
    setTitleEn('');
    setBodyAr('');
    setBodyEn('');
    await loadAll();
    const c = data.campaign as PushCampaignRecord;
    onNotify(
      isAr
        ? `تم إرسال الإشعار: نجح ${c.sentCount} · فشل ${c.failedCount} · أُزيل منتهي الصلاحية ${c.prunedCount}`
        : `Broadcast sent: delivered=${c.sentCount}, failed=${c.failedCount}, pruned=${c.prunedCount}`
    );
  };

  return (
    <div className="space-y-6">
      {/* Subscriber Breakdown */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-slate-900/75 border border-cyan-500/30">
          <div className="text-xs text-slate-400">{isAr ? 'الأجهزة المشتركة النشطة' : 'Active Subscribers'}</div>
          <div className="text-2xl font-black text-cyan-300 tabular-nums mt-1">{activeSubscribers}</div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800">
          <div className="text-xs text-slate-400">Desktop</div>
          <div className="text-2xl font-black text-white tabular-nums mt-1">{byPlatform.desktop}</div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800">
          <div className="text-xs text-slate-400">Android</div>
          <div className="text-2xl font-black text-emerald-300 tabular-nums mt-1">{byPlatform.android}</div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800">
          <div className="text-xs text-slate-400">iOS PWA</div>
          <div className="text-2xl font-black text-purple-300 tabular-nums mt-1">{byPlatform.ios}</div>
        </div>
      </div>

      {/* Broadcast Composer */}
      <form
        onSubmit={handleSend}
        className="bg-slate-900/75 border border-cyan-500/30 rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Radio className="w-5 h-5 text-cyan-400" />
            <h3 className="text-base font-bold text-white">
              {isAr ? 'إرسال إشعار فوري للخلفية (Web Push Broadcast)' : 'Send Real Background Web Push'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-300 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            type="text"
            required
            placeholder={isAr ? 'عنوان الإشعار (عربي) *' : 'Title (AR) *'}
            value={titleAr}
            onChange={(e) => setTitleAr(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <input
            type="text"
            placeholder={isAr ? 'عنوان الإشعار (إنجليزي)' : 'Title (EN)'}
            value={titleEn}
            onChange={(e) => setTitleEn(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <textarea
            rows={2}
            required
            placeholder={isAr ? 'نص الإشعار (عربي) *' : 'Message Body (AR) *'}
            value={bodyAr}
            onChange={(e) => setBodyAr(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <textarea
            rows={2}
            placeholder={isAr ? 'نص الإشعار (إنجليزي)' : 'Message Body (EN)'}
            value={bodyEn}
            onChange={(e) => setBodyEn(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">
              {isAr ? 'الجمهور المستهدف' : 'Target Audience'}
            </label>
            <select
              value={audienceType}
              onChange={(e) => {
                setAudienceType(e.target.value as PushAudienceType);
                setAudienceTargetId('');
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            >
              <option value="all">{isAr ? 'جميع المشتركين' : 'All Subscribers'}</option>
              <option value="team_members">{isAr ? 'فريق العمل بالكامل' : 'All Team Staff'}</option>
              <option value="department">{isAr ? 'قسم محدد' : 'Specific Department'}</option>
              <option value="individual_member">{isAr ? 'عضو محدد' : 'Individual Member'}</option>
              <option value="students">{isAr ? 'الطلاب المسجلون' : 'Registered Students'}</option>
              <option value="tekvory_group">{isAr ? 'مجموعة TEKVORY محددة' : 'TEKVORY Group'}</option>
              <option value="event_applicants">{isAr ? 'المتقدمون للفعاليات' : 'Event Applicants'}</option>
              <option value="role">{isAr ? 'دور صلاحية محدد' : 'Specific Role'}</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">
              {isAr ? 'تحديد النطاق الفرعي' : 'Audience Sub-Target'}
            </label>
            {audienceType === 'department' ? (
              <select
                value={audienceTargetId}
                onChange={(e) => setAudienceTargetId(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              >
                <option value="">{isAr ? 'اختر القسم...' : 'Select Department...'}</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {isAr ? d.nameAr : d.nameEn}
                  </option>
                ))}
              </select>
            ) : audienceType === 'individual_member' ? (
              <select
                value={audienceTargetId}
                onChange={(e) => setAudienceTargetId(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              >
                <option value="">{isAr ? 'اختر العضو...' : 'Select Member...'}</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {isAr ? u.displayNameAr : u.displayNameEn} (@{u.username})
                  </option>
                ))}
              </select>
            ) : audienceType === 'tekvory_group' ? (
              <select
                value={audienceTargetId}
                onChange={(e) => setAudienceTargetId(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              >
                <option value="">{isAr ? 'اختر مجموعة TEKVORY...' : 'Select Group...'}</option>
                {tekvoryGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {isAr ? g.nameAr : g.nameEn}
                  </option>
                ))}
              </select>
            ) : audienceType === 'event_applicants' ? (
              <select
                value={audienceTargetId}
                onChange={(e) => setAudienceTargetId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              >
                <option value="">{isAr ? 'كل تنبيهات الفعاليات' : 'All Event Alerts'}</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {isAr ? ev.nameAr : ev.nameEn}
                  </option>
                ))}
              </select>
            ) : audienceType === 'role' ? (
              <select
                value={audienceTargetId}
                onChange={(e) => setAudienceTargetId(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              >
                <option value="">{isAr ? 'اختر الدور...' : 'Select Role...'}</option>
                <option value="department_head">department_head</option>
                <option value="team_member">team_member</option>
                <option value="tekvory_supervisor">tekvory_supervisor</option>
                <option value="admin">admin</option>
              </select>
            ) : (
              <div className="px-3 py-2 rounded-xl bg-slate-950/50 border border-slate-800 text-xs text-slate-500">
                {isAr ? 'عام للجمهور المختار' : 'General broadcast'}
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">
              {isAr ? 'الوجهة عند الضغط' : 'Click Destination'}
            </label>
            <select
              value={targetView}
              onChange={(e) => setTargetView(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            >
              <option value="welcome">{isAr ? 'الرئيسية' : 'Home'}</option>
              <option value="academy">TEKVORY</option>
              <option value="account_portal">{isAr ? 'بوابة الفريق' : 'Account Portal'}</option>
              <option value="events">{isAr ? 'الفعاليات' : 'Events'}</option>
              <option value="dashboard">{isAr ? 'بوابة الطالب' : 'Student Dashboard'}</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={sending}
          className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span>{isAr ? 'إرسال الإشعار الآن' : 'Dispatch Web Push Now'}</span>
        </button>
      </form>

      {/* Delivery Campaign History */}
      <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <BellRing className="w-5 h-5 text-emerald-400" />
          <h3 className="text-base font-bold text-white">
            {isAr ? `سجل حملات الإرسال الفوري (${campaigns.length})` : `Push Delivery Logs (${campaigns.length})`}
          </h3>
        </div>

        {loading ? (
          <div className="py-6 flex justify-center">
            <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" />
          </div>
        ) : campaigns.length === 0 ? (
          <p className="text-xs text-slate-400">
            {isAr ? 'لم يتم إرسال إشعارات خلفية بعد.' : 'No push campaigns dispatched yet.'}
          </p>
        ) : (
          <div className="space-y-2.5 max-h-96 overflow-y-auto">
            {campaigns.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="font-bold text-white text-sm">{isAr ? c.titleAr : c.titleEn}</div>
                  <div className="text-slate-400">{isAr ? c.bodyAr : c.bodyEn}</div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {c.audienceType}
                    {c.audienceTargetId ? ` (${c.audienceTargetId})` : ''} · {c.createdByName} ·{' '}
                    {new Date(c.createdAt).toLocaleString(isAr ? 'ar-EG' : 'en-US')}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <StatusIndicator tone="emerald" label={`${isAr ? 'نجح:' : 'Sent:'} ${c.sentCount}`} />
                  {c.failedCount > 0 && (
                    <StatusIndicator tone="rose" label={`${isAr ? 'فشل:' : 'Failed:'} ${c.failedCount}`} />
                  )}
                  {c.prunedCount > 0 && (
                    <StatusIndicator tone="amber" label={`${isAr ? 'مُزال:' : 'Pruned:'} ${c.prunedCount}`} />
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
