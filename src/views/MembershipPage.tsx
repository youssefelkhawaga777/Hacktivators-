import React, { useState } from 'react';
import { Language, PlatformStateResponse, TeamApplication } from '../types';
import { platformService } from '../services/platformService';
import { uiSounds } from '../services/uiSoundEffects';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Send,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { motion } from 'motion/react';

interface MembershipPageProps {
  lang: Language;
  platformState: PlatformStateResponse | null;
  onNavigate: (view: string) => void;
}

export const MembershipPage: React.FC<MembershipPageProps> = ({
  lang,
  platformState,
  onNavigate,
}) => {
  const isAr = lang === 'ar';
  const membership = platformState?.membership;
  const isOpen = Boolean(membership?.open);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [stage, setStage] = useState<'primary' | 'preparatory' | 'secondary' | 'university'>('secondary');
  const [grade, setGrade] = useState('');
  const [age, setAge] = useState('');
  const [roleInterest, setRoleInterest] = useState('Technical / Programming');
  const [skills, setSkills] = useState('');
  const [motivation, setMotivation] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedApp, setSubmittedApp] = useState<TeamApplication | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedAge = Number(age);
    if (!fullName.trim() || !phone.trim() || !Number.isFinite(parsedAge) || parsedAge < 7 || parsedAge > 60) {
      uiSounds.play('error');
      setError(
        isAr
          ? 'يرجى إدخال الاسم الكامل، رقم الهاتف، والعمر الصحيح (بين 7 و 60 عاماً).'
          : 'Please enter full name, phone number, and a valid age (7–60).'
      );
      return;
    }

    setIsSubmitting(true);
    const res = await platformService.submitTeamApplication({
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      stage,
      grade: grade.trim() || undefined,
      age: parsedAge,
      roleInterest,
      skills: skills.trim() || undefined,
      motivation: motivation.trim() || undefined,
    });
    setIsSubmitting(false);

    if (!res.success || !res.application) {
      uiSounds.play('error');
      setError(
        res.error === 'MEMBERSHIP_CLOSED' || res.error === 'MEMBERSHIP_APPLICATIONS_CLOSED'
          ? isAr
            ? 'التقديم للانضمام للفريق مغلق حالياً.'
            : 'Team membership applications are currently closed.'
          : res.error === 'DUPLICATE_MEMBERSHIP_APPLICATION' || res.error === 'DUPLICATE_TEAM_APPLICATION'
          ? isAr
            ? 'تم تسجيل طلب انضمام مسبقاً بنفس رقم الهاتف.'
            : 'A membership application with this phone number already exists.'
          : res.error || (isAr ? 'تعذر إرسال الطلب.' : 'Failed to submit application.')
      );
      return;
    }

    uiSounds.play('success');
    setSubmittedApp(res.application);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="aurora-card border-cyan-500/30 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-violet-500/20 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
              <UserPlus className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-white">
                {isAr
                  ? membership?.titleAr || 'انضم إلى فريق هاكتيفيتورز'
                  : membership?.titleEn || 'Join Hacktivators Team'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                {isAr
                  ? membership?.descAr || 'بوابة التقديم الرسمية للانضمام إلى الفريق التنظيمي والتقني.'
                  : membership?.descEn || 'Official application portal to join the Hacktivators organizing & technical team.'}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 text-xs font-bold ${
              isOpen ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${isOpen ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`} />
            <span>{isOpen ? (isAr ? 'التقديم مفتوح الآن' : 'Applications Open') : (isAr ? 'التقديم مغلق حالياً' : 'Applications Closed')}</span>
          </span>
        </div>

        {(membership?.openAt || membership?.closeAt) && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300 bg-[#050814]/80 border border-slate-800 rounded-xl px-4 py-2.5">
            <CalendarClock className="w-4 h-4 text-cyan-400 shrink-0" />
            <span className="font-semibold">{isAr ? 'مواعيد التقديم (توقيت القاهرة):' : 'Schedule (Africa/Cairo):'}</span>
            {membership.openAt && (
              <span className="font-mono text-emerald-300" dir="ltr">
                {isAr ? 'من:' : 'From:'} {membership.openAt}
              </span>
            )}
            {membership.closeAt && (
              <span className="font-mono text-amber-300" dir="ltr">
                {isAr ? 'إلى:' : 'Until:'} {membership.closeAt}
              </span>
            )}
          </div>
        )}
      </motion.div>

      {submittedApp ? (
        <div className="aurora-card border-emerald-500/40 rounded-2xl p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h2 className="text-xl font-black text-white">
            {isAr ? 'تم استلام طلب انضمامك بنجاح!' : 'Team Application Submitted!'}
          </h2>
          <p className="text-sm text-slate-300 max-w-lg mx-auto">
            {isAr
              ? `شكراً يا ${submittedApp.fullName}. تم تسجيل طلبك في مسار (${submittedApp.roleInterest}) وسيتواصل معك منسقو الفريق قريباً.`
              : `Thank you, ${submittedApp.fullName}. Your application for (${submittedApp.roleInterest}) has been recorded for review by the team coordinators.`}
          </p>
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#050814] border border-slate-800 font-mono text-xs text-cyan-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>ID: {submittedApp.id}</span>
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onNavigate('welcome')}
              className="px-6 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
            >
              {isAr ? 'العودة للرئيسية' : 'Back to Home'}
            </button>
          </div>
        </div>
      ) : !isOpen ? (
        <div className="aurora-card rounded-2xl p-8 text-center space-y-3">
          <Sparkles className="w-8 h-8 text-amber-400 mx-auto" />
          <h2 className="text-lg font-bold text-white">
            {isAr ? 'باب التقديم للفريق مغلق حالياً' : 'Team Membership Applications Are Currently Closed'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
            {isAr
              ? 'يرجى متابعة المنصة عند فتح باب الانضمام رسمياً في الدورة القادمة.'
              : 'Please check back when the team opens applications for the upcoming cycle.'}
          </p>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="aurora-card rounded-2xl p-6 sm:p-8 space-y-5 shadow-xl"
        >
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                {isAr ? 'الاسم الكامل' : 'Full Name'} *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={isAr ? 'مثال: أحمد محمد علي' : 'Full name'}
                className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                {isAr ? 'رقم الهاتف (واتساب)' : 'Phone Number (WhatsApp)'} *
              </label>
              <input
                type="tel"
                required
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+2010xxxxxxxx"
                className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm font-mono text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                {isAr ? 'البريد الإلكتروني (اختياري)' : 'Email (Optional)'}
              </label>
              <input
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                {isAr ? 'العمر (بالسنوات)' : 'Age'} *
              </label>
              <input
                type="number"
                required
                min={7}
                max={60}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="16"
                className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm font-mono text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                {isAr ? 'المرحلة الدراسية' : 'Educational Stage'}
              </label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as any)}
                className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
              >
                <option value="primary">{isAr ? 'المرحلة الابتدائية' : 'Primary Stage'}</option>
                <option value="preparatory">{isAr ? 'المرحلة الإعدادية' : 'Preparatory Stage'}</option>
                <option value="secondary">{isAr ? 'المرحلة الثانوية' : 'Secondary Stage'}</option>
                <option value="university">{isAr ? 'جامعي / خريج' : 'University / Graduate'}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                {isAr ? 'المسار / الدور المطلوب' : 'Preferred Team Role'} *
              </label>
              <select
                value={roleInterest}
                onChange={(e) => setRoleInterest(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
              >
                <option value="Technical / Programming">{isAr ? 'التقني والبرمجة' : 'Technical / Programming'}</option>
                <option value="Media & Design">{isAr ? 'الميديا والتصميم' : 'Media & Design'}</option>
                <option value="Organization & Operations">{isAr ? 'التنظيم والإدارة' : 'Organization & Operations'}</option>
                <option value="PR & Marketing">{isAr ? 'العلاقات العامة والتسويق' : 'PR & Marketing'}</option>
                <option value="Instructor / Mentor">{isAr ? 'مدرب / مرشد طلابي' : 'Instructor / Mentor'}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">
              {isAr ? 'الصف الدراسي / التخصص' : 'Grade / Specialization'}
            </label>
            <input
              type="text"
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              placeholder={isAr ? 'مثال: الثاني الثانوي / هندسة برمجيات' : 'e.g. Grade 11 / Computer Science'}
              className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">
              {isAr ? 'المهارات والخبرات السابقة' : 'Skills & Previous Experience'}
            </label>
            <textarea
              rows={2}
              value={skills}
              onChange={(e) => setSkills(e.target.value)}
              placeholder={isAr ? 'اذكر مهاراتك التقنية أو التنظيمية...' : 'Share your technical or organizing skills...'}
              className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">
              {isAr ? 'لماذا ترغب في الانضمام لفريق هاكتيفيتورز؟' : 'Why do you want to join Hacktivators?'}
            </label>
            <textarea
              rows={3}
              value={motivation}
              onChange={(e) => setMotivation(e.target.value)}
              placeholder={isAr ? 'اكتب نبذة قصيرة عن دوافعك...' : 'Briefly tell us your motivation...'}
              className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-cyan-500/20 disabled:opacity-50"
          >
            {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{isAr ? 'إرسال طلب الانضمام' : 'Submit Membership Application'}</span>
          </button>
        </form>
      )}
    </div>
  );
};
