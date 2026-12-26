import React from 'react';
import { Language, TeacherAuthSession } from '../types';
import { translations } from '../translations';
import { securityService } from '../services/securityService';
import { EvaluationAnalyticsDashboard } from '../components/EvaluationAnalyticsDashboard';
import { BrandLogo } from '../components/BrandLogo';
import { GraduationCap, LogOut } from 'lucide-react';

interface TeacherPortalPageProps {
  lang: Language;
  session: TeacherAuthSession | null;
  onLogout: () => void;
}

export const TeacherPortalPage: React.FC<TeacherPortalPageProps> = ({
  lang,
  session,
  onLogout,
}) => {
  const t = translations[lang];
  const currentSession = session || securityService.getTeacherSession();

  const handleLogout = () => {
    securityService.logoutTeacher();
    onLogout();
  };

  return (
    <div className="py-8 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-6">
      <div className="aurora-card border border-cyan-500/25 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <BrandLogo lang={lang} size="sm" />
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-cyan-400 mb-0.5">
              <GraduationCap className="w-4 h-4" />
              <span>{t.teacherPortalTitle}</span>
              {currentSession?.instructor?.role && (
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-purple-500/15 text-purple-300 border border-purple-500/30">
                  {currentSession.instructor.role === 'young_instructor'
                    ? t.roleYoungInstructorLabel
                    : t.roleTeacherLabel}
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white">
              {currentSession?.instructor?.name || t.teacherPortalTitle}
            </h1>
            <p className="text-xs text-slate-400">{t.teacherPortalSubtitle}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="self-start sm:self-auto flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-rose-400 hover:text-rose-300 bg-rose-950/30 border border-rose-900/50 rounded-xl cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{t.logoutBtn}</span>
        </button>
      </div>

      <EvaluationAnalyticsDashboard scope="teacher" lang={lang} />
    </div>
  );
};
