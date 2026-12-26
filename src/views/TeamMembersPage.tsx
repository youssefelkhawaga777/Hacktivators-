import React, { useEffect, useState } from 'react';
import { Language, TeamMemberProfileExtended } from '../types';
import { teamOrgService } from '../services/teamOrgService';
import { Award, Briefcase, Crown, Loader2, Sparkles, Users } from 'lucide-react';
import { motion } from 'motion/react';

interface TeamMembersPageProps {
  lang: Language;
}

export const TeamMembersPage: React.FC<TeamMembersPageProps> = ({ lang }) => {
  const isAr = lang === 'ar';
  const [members, setMembers] = useState<TeamMemberProfileExtended[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setIsLoading(true);
    void teamOrgService.fetchPublicDirectory().then(({ members: list }) => {
      setMembers(list);
      setIsLoading(false);
    });
  }, []);

  const leaders = members.filter((m) => m.isLeader);
  const departmentHeads = members.filter((m) => !m.isLeader && m.isDepartmentHead);
  const regularMembers = members.filter((m) => !m.isLeader && !m.isDepartmentHead);

  const renderCard = (m: TeamMemberProfileExtended) => {
    const name = isAr ? m.nameAr || m.nameEn : m.nameEn || m.nameAr;
    const role = isAr ? m.roleAr || m.roleEn : m.roleEn || m.roleAr;
    const dept = isAr ? m.departmentAr || m.departmentEn : m.departmentEn || m.departmentAr;
    const bio = isAr ? m.bioAr || m.bioEn : m.bioEn || m.bioAr;

    return (
      <motion.div
        key={m.id}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className={`aurora-card rounded-2xl p-5 space-y-3 ${
          m.isLeader
            ? 'border-amber-500/40 shadow-lg shadow-amber-500/10'
            : m.isDepartmentHead
            ? 'border-cyan-500/40 shadow-lg shadow-cyan-500/10'
            : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-500/20 to-violet-500/20 border border-cyan-500/30 flex items-center justify-center text-base font-black text-cyan-300 shrink-0 overflow-hidden">
            {m.avatarUrl ? (
              <img src={m.avatarUrl} alt={name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
            ) : (
              (name || 'H').trim().slice(0, 1).toUpperCase()
            )}
          </div>
          <div className="flex flex-wrap gap-1.5 justify-end">
            {m.isLeader && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                <Crown className="w-3.5 h-3.5" />
                <span>{isAr ? 'قائد الفريق' : 'Team Leader'}</span>
              </span>
            )}
            {m.isDepartmentHead && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-300">
                <Award className="w-3.5 h-3.5" />
                <span>{isAr ? 'رئيس قسم' : 'Department Head'}</span>
              </span>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-base font-bold text-white">{name}</h3>
          <div className="flex items-center gap-1.5 text-xs text-slate-300">
            <Briefcase className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>{role}</span>
          </div>

          {m.assignments && m.assignments.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {m.assignments.map((a) => (
                <span
                  key={a.id}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-slate-950/80 border border-cyan-500/25 text-[11px] font-semibold text-cyan-200"
                >
                  {isAr
                    ? `${a.departmentNameAr || a.departmentNameEn || ''}${a.positionTitleAr ? ` · ${a.positionTitleAr}` : ''}`
                    : `${a.departmentNameEn || a.departmentNameAr || ''}${a.positionTitleEn ? ` · ${a.positionTitleEn}` : ''}`}
                </span>
              ))}
            </div>
          ) : (
            dept && (
              <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/80 border border-cyan-500/25 text-[11px] font-semibold text-cyan-200">
                <span>{isAr ? `القسم: ${dept}` : `Dept: ${dept}`}</span>
              </div>
            )
          )}

          {bio && <p className="text-xs text-slate-400 leading-relaxed pt-1">{bio}</p>}

          {m.skills && m.skills.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {m.skills.slice(0, 5).map((skill, idx) => (
                <span
                  key={idx}
                  className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-slate-300"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}

          {m.achievements && m.achievements.length > 0 && (
            <div className="flex items-start gap-1.5 pt-1 text-[11px] text-amber-200/90">
              <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>{m.achievements[0]}</span>
            </div>
          )}
        </div>
      </motion.div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      <div className="aurora-card border-cyan-500/30 rounded-2xl p-6 sm:p-8 flex items-center gap-3.5">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-violet-500/20 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
          <Users className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-white">
            {isAr ? 'أعضاء فريق هاكتيفيتورز' : 'Hacktivators Team Members'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            {isAr
              ? 'القادة ورؤساء الأقسام والأعضاء المنظمون للفعاليات التقنية.'
              : 'Meet our team leaders, department heads, and organizing members.'}
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="py-16 text-center aurora-card rounded-2xl">
          <Loader2 className="w-8 h-8 text-cyan-400 animate-spin mx-auto mb-2" />
          <p className="text-xs text-slate-400">{isAr ? 'جاري تحميل أعضاء الفريق...' : 'Loading team directory...'}</p>
        </div>
      ) : members.length === 0 ? (
        <div className="py-16 text-center aurora-card border-dashed rounded-2xl space-y-2">
          <Users className="w-8 h-8 text-slate-500 mx-auto" />
          <h2 className="text-base font-bold text-white">
            {isAr ? 'سيتم إضافة أعضاء الفريق قريباً' : 'Team Directory Coming Soon'}
          </h2>
          <p className="text-xs text-slate-400">
            {isAr
              ? 'لم يقم المسؤول بإضافة أعضاء الفريق إلى الدليل العام بعد.'
              : 'No team members have been added to the public directory yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {leaders.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-black text-amber-300 uppercase tracking-wider">
                {isAr ? 'قيادة الفريق' : 'Team Leadership'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {leaders.map(renderCard)}
              </div>
            </section>
          )}

          {departmentHeads.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-black text-cyan-300 uppercase tracking-wider">
                {isAr ? 'رؤساء الأقسام' : 'Department Heads'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {departmentHeads.map(renderCard)}
              </div>
            </section>
          )}

          {regularMembers.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-black text-slate-300 uppercase tracking-wider">
                {isAr ? 'أعضاء الفريق' : 'Team Members'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {regularMembers.map(renderCard)}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
