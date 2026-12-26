import React, { useCallback, useEffect, useState } from 'react';
import {
  AcademyGroupProgress,
  AcademyNotification,
  AcademySession,
  Language,
} from '../../types';
import {
  SupervisorGroupView,
  SupervisorStudentRow,
  tekvoryService,
} from '../../services/tekvoryService';
import { AuroraCard, StatusIndicator } from '../ui/AuroraPrimitives';
import {
  AlertCircle,
  Bell,
  BookOpenCheck,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Save,
  Send,
  Users,
  Video,
} from 'lucide-react';

interface TekvorySupervisorTabProps {
  lang: Language;
}

export const TekvorySupervisorTab: React.FC<TekvorySupervisorTabProps> = ({ lang }) => {
  const isAr = lang === 'ar';
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<SupervisorGroupView[]>([]);
  const [students, setStudents] = useState<SupervisorStudentRow[]>([]);
  const [sessions, setSessions] = useState<Array<AcademySession & { groupId?: string | null }>>([]);
  const [progress, setProgress] = useState<AcademyGroupProgress[]>([]);
  const [announcements, setAnnouncements] = useState<AcademyNotification[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Per-student progress draft
  const [drafts, setDrafts] = useState<
    Record<string, { attendancePercent: number; completedSessions: number; notes: string }>
  >({});
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);

  // Group Announcement form
  const [annTitleAr, setAnnTitleAr] = useState('');
  const [annTitleEn, setAnnTitleEn] = useState('');
  const [annMsgAr, setAnnMsgAr] = useState('');
  const [annMsgEn, setAnnMsgEn] = useState('');
  const [postingAnn, setPostingAnn] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    const res = await tekvoryService.fetchSupervisorWorkspace();
    setGroups(res.groups);
    setStudents(res.students);
    setSessions(res.sessions);
    setProgress(res.progress);
    setAnnouncements(res.announcements);

    const nextDrafts: Record<string, { attendancePercent: number; completedSessions: number; notes: string }> = {};
    for (const st of res.students) {
      const existing = res.progress.find((p) => p.enrollmentId === st.id);
      nextDrafts[st.id] = {
        attendancePercent: existing?.attendancePercent ?? 100,
        completedSessions: existing?.completedSessions ?? 0,
        notes: existing?.notes ?? '',
      };
    }
    setDrafts(nextDrafts);
    if (!selectedGroupId && res.groups[0]) {
      setSelectedGroupId(res.groups[0].id);
    }
    setLoading(false);
  }, [selectedGroupId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const activeGroup = groups.find((g) => g.id === selectedGroupId) || groups[0] || null;
  const groupStudents = activeGroup ? students.filter((s) => s.groupId === activeGroup.id) : [];
  const groupSessions = activeGroup
    ? sessions.filter((s) => s.groupId === activeGroup.id || (!s.groupId && s.courseId === activeGroup.courseId))
    : [];
  const groupNotices = activeGroup ? announcements.filter((n) => n.groupId === activeGroup.id) : [];

  const handleSaveProgress = async (st: SupervisorStudentRow) => {
    if (!activeGroup) return;
    const d = drafts[st.id] || { attendancePercent: 100, completedSessions: 0, notes: '' };
    setSavingStudentId(st.id);
    setNotice(null);
    const res = await tekvoryService.saveStudentProgress({
      groupId: activeGroup.id,
      enrollmentId: st.id,
      attendancePercent: Number(d.attendancePercent),
      completedSessions: Number(d.completedSessions),
      notes: d.notes,
    });
    setSavingStudentId(null);
    if (res.success) {
      setNotice({
        type: 'success',
        msg: isAr ? `تم حفظ متابعة ${st.fullName}.` : `Saved progress for ${st.fullName}.`,
      });
      await loadWorkspace();
    } else {
      setNotice({
        type: 'error',
        msg: res.error || (isAr ? 'تعذر حفظ المتابعة.' : 'Could not save progress.'),
      });
    }
  };

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !annTitleAr.trim() || !annMsgAr.trim()) return;
    setPostingAnn(true);
    setNotice(null);
    const res = await tekvoryService.publishGroupAnnouncement({
      groupId: activeGroup.id,
      titleAr: annTitleAr.trim(),
      titleEn: annTitleEn.trim() || annTitleAr.trim(),
      messageAr: annMsgAr.trim(),
      messageEn: annMsgEn.trim() || annMsgAr.trim(),
    });
    setPostingAnn(false);
    if (res.success) {
      setAnnTitleAr('');
      setAnnTitleEn('');
      setAnnMsgAr('');
      setAnnMsgEn('');
      setNotice({
        type: 'success',
        msg: isAr ? 'تم نشر التنبيه لطلاب هذه المجموعة فقط.' : 'Announcement sent to this group.',
      });
      await loadWorkspace();
    } else {
      setNotice({
        type: 'error',
        msg: res.error || (isAr ? 'تعذر نشر التنبيه.' : 'Failed to post announcement.'),
      });
    }
  };

  if (loading) {
    return (
      <AuroraCard className="p-8 flex items-center justify-center gap-2 text-xs text-cyan-300">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>{isAr ? 'جاري تحميل مجموعات TEKVORY المخصصة لك...' : 'Loading assigned TEKVORY groups...'}</span>
      </AuroraCard>
    );
  }

  if (groups.length === 0) {
    return (
      <AuroraCard className="p-8 text-center space-y-2">
        <BookOpenCheck className="w-8 h-8 text-slate-500 mx-auto" />
        <p className="text-sm font-bold text-white">
          {isAr ? 'لا توجد مجموعات TEKVORY مسندة لحسابك حالياً.' : 'No TEKVORY groups assigned to your account.'}
        </p>
      </AuroraCard>
    );
  }

  return (
    <div className="space-y-6">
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

      {/* Group Switcher */}
      <div className="flex flex-wrap gap-2">
        {groups.map((grp) => {
          const active = grp.id === activeGroup?.id;
          return (
            <button
              key={grp.id}
              type="button"
              onClick={() => setSelectedGroupId(grp.id)}
              className={`px-4 py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                active
                  ? 'bg-purple-500/20 border-purple-400/50 text-white'
                  : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {isAr ? grp.nameAr : grp.nameEn} ({grp.activeCount})
            </button>
          );
        })}
      </div>

      {activeGroup && (
        <div className="space-y-6">
          {/* Active Group Summary */}
          <AuroraCard className="p-5 border-purple-500/30 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-purple-300 font-bold">
                {isAr ? activeGroup.courseNameAr : activeGroup.courseNameEn}
              </div>
              <h3 className="text-lg font-black text-white">
                {isAr ? activeGroup.nameAr : activeGroup.nameEn}
              </h3>
              <p className="text-xs text-slate-400">{activeGroup.scheduleSummary || '—'}</p>
            </div>
            <StatusIndicator
              tone="emerald"
              label={`${activeGroup.activeCount} ${isAr ? 'طالب مؤكد' : 'Confirmed Students'}`}
            />
          </AuroraCard>

          {/* Confirmed Students + Attendance & Notes */}
          <AuroraCard className="p-6 space-y-4">
            <h4 className="text-base font-bold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-400" />
              <span>{isAr ? 'الطلاب المؤكدون في هذه المجموعة ومتابعتهم' : 'Confirmed Group Students & Progress'}</span>
            </h4>
            {groupStudents.length === 0 ? (
              <p className="text-xs text-slate-400">
                {isAr ? 'لا يوجد طلاب مؤكدون في هذه المجموعة بعد.' : 'No confirmed students in this group yet.'}
              </p>
            ) : (
              <div className="space-y-3">
                {groupStudents.map((st) => {
                  const d = drafts[st.id] || { attendancePercent: 100, completedSessions: 0, notes: '' };
                  return (
                    <div
                      key={st.id}
                      className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-white text-sm">{st.fullName}</div>
                          <div className="font-mono text-slate-400" dir="ltr">
                            {st.enrollmentCode} · {st.phone}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={savingStudentId === st.id}
                          onClick={() => handleSaveProgress(st)}
                          className="px-3.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          {savingStudentId === st.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>{isAr ? 'حفظ المتابعة' : 'Save'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">
                            {isAr ? 'الحضور %' : 'Attendance %'}
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={d.attendancePercent}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [st.id]: { ...d, attendancePercent: Number(e.target.value) },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">
                            {isAr ? 'الحصص المنجزة' : 'Completed Sessions'}
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={d.completedSessions}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [st.id]: { ...d, completedSessions: Number(e.target.value) },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] text-slate-400 mb-1">
                            {isAr ? 'ملاحظات المشرف' : 'Supervisor Notes'}
                          </label>
                          <input
                            type="text"
                            value={d.notes}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [st.id]: { ...d, notes: e.target.value },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </AuroraCard>

          {/* Group Sessions & Group Announcement Composer */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <AuroraCard className="p-6 space-y-3">
              <h4 className="text-base font-bold text-white flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-400" />
                <span>{isAr ? 'نشر تنبيه لطلاب المجموعة' : 'Post Group Announcement'}</span>
              </h4>
              <form onSubmit={handlePostAnnouncement} className="space-y-2.5">
                <input
                  type="text"
                  required
                  placeholder={isAr ? 'عنوان التنبيه (عربي) *' : 'Title (AR) *'}
                  value={annTitleAr}
                  onChange={(e) => setAnnTitleAr(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
                <input
                  type="text"
                  placeholder={isAr ? 'عنوان التنبيه (إنجليزي)' : 'Title (EN)'}
                  value={annTitleEn}
                  onChange={(e) => setAnnTitleEn(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
                <textarea
                  rows={2}
                  required
                  placeholder={isAr ? 'نص الرسالة / الواجب للمجموعة (عربي) *' : 'Message (AR) *'}
                  value={annMsgAr}
                  onChange={(e) => setAnnMsgAr(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
                <textarea
                  rows={2}
                  placeholder={isAr ? 'نص الرسالة (إنجليزي)' : 'Message (EN)'}
                  value={annMsgEn}
                  onChange={(e) => setAnnMsgEn(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={postingAnn}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إرسال للمجموعة' : 'Publish to Group'}</span>
                </button>
              </form>
              {groupNotices.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-800 max-h-48 overflow-y-auto">
                  {groupNotices.map((n) => (
                    <div key={n.id} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs">
                      <div className="font-bold text-white">{isAr ? n.titleAr : n.titleEn}</div>
                      <div className="text-slate-400">{isAr ? n.messageAr : n.messageEn}</div>
                    </div>
                  ))}
                </div>
              )}
            </AuroraCard>

            <AuroraCard className="p-6 space-y-3">
              <h4 className="text-base font-bold text-white flex items-center gap-2">
                <Video className="w-4 h-4 text-cyan-400" />
                <span>{isAr ? 'حصص المجموعة المجدولة' : 'Group Online Sessions'}</span>
              </h4>
              {groupSessions.length === 0 ? (
                <p className="text-xs text-slate-400">
                  {isAr ? 'لا توجد حصص مجدولة لهذه المجموعة.' : 'No scheduled sessions for this group.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {groupSessions.map((s) => (
                    <div key={s.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">{isAr ? s.titleAr : s.titleEn}</span>
                        <span className="font-mono text-cyan-300" dir="ltr">
                          {s.sessionDate} · {s.startTime}–{s.endTime}
                        </span>
                      </div>
                      <a
                        href={s.meetingLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-purple-300 font-bold hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>{isAr ? 'فتح رابط الجلسة' : 'Open Session Link'}</span>
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </AuroraCard>
          </div>
        </div>
      )}
    </div>
  );
};
