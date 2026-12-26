import React, { useState } from 'react';
import { Language, PlatformUser, TeacherAuthSession } from '../types';
import { translations } from '../translations';
import { storageService } from '../services/storageService';
import { securityService } from '../services/securityService';
import { authService } from '../services/authService';
import { uiSounds } from '../services/uiSoundEffects';
import { BrandLogo } from '../components/BrandLogo';
import {
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Loader2,
  ShieldCheck,
  GraduationCap,
  User,
  Users,
  Laptop,
} from 'lucide-react';
import { motion } from 'motion/react';

interface AdminLoginPageProps {
  lang: Language;
  onLoginSuccess: () => void;
  onStaffLoginSuccess?: (user: PlatformUser) => void;
  onTeacherLoginSuccess?: (session: TeacherAuthSession) => void;
  onCancel: () => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({
  lang,
  onLoginSuccess,
  onStaffLoginSuccess,
  onTeacherLoginSuccess,
  onCancel,
}) => {
  const t = translations[lang];
  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

  const [loginMode, setLoginMode] = useState<'staff' | 'admin' | 'teacher'>('staff');

  // Staff / Member / Dept Head / TEKVORY Supervisor state
  const [staffUsername, setStaffUsername] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPass, setShowStaffPass] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);

  // Admin state
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Teacher portal state
  const [teacherIdentifier, setTeacherIdentifier] = useState('');
  const [teacherPasscode, setTeacherPasscode] = useState('');
  const [showTeacherPass, setShowTeacherPass] = useState(false);

  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffUsername.trim() || !staffPassword) return;

    setIsLoading(true);
    setError('');
    try {
      const res = await authService.login({
        username: staffUsername.trim(),
        password: staffPassword,
        rememberDevice,
      });
      setIsLoading(false);
      if (res.success && res.user) {
        if (res.user.role === 'super_admin' || res.user.role === 'admin') {
          await storageService.setAdminAuthenticated(true);
        }
        onStaffLoginSuccess?.(res.user);
      } else {
        uiSounds.play('error');
        if (res.error === 'TOO_MANY_ATTEMPTS') {
          setError(
            lang === 'ar'
              ? `تم تجاوز عدد المحاولات المسموح. حاول بعد ${res.retryAfterSec || 60} ثانية.`
              : `Too many attempts. Please try again in ${res.retryAfterSec || 60}s.`
          );
        } else if (res.error === 'ACCOUNT_DISABLED') {
          setError(
            lang === 'ar'
              ? 'هذا الحساب معطّل حالياً من قبل الإدارة.'
              : 'This account is currently disabled by an administrator.'
          );
        } else {
          setError(
            lang === 'ar'
              ? 'اسم المستخدم أو كلمة المرور غير صحيحة.'
              : 'Invalid username or password.'
          );
        }
      }
    } catch {
      setIsLoading(false);
      uiSounds.play('error');
      setError(lang === 'ar' ? 'تعذر تسجيل الدخول حالياً.' : 'Sign-in failed.');
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) return;

    setIsLoading(true);
    setError('');

    try {
      const res = await securityService.loginAdmin(password);
      if (res.success) {
        await storageService.setAdminAuthenticated(true);
        setIsLoading(false);
        onLoginSuccess();
      } else {
        setIsLoading(false);
        uiSounds.play('error');
        setError(t.loginError);
      }
    } catch {
      setIsLoading(false);
      uiSounds.play('error');
      setError(t.loginError);
    }
  };

  const handleGoogleAdminLogin = async () => {
    setIsLoading(true);
    setError('');

    try {
      const res = await securityService.loginAdminWithGoogle();
      if (res.success) {
        await storageService.setAdminAuthenticated(true);
        setIsLoading(false);
        onLoginSuccess();
      } else {
        setIsLoading(false);
        if (res.error === 'UNAUTHORIZED_GOOGLE_ACCOUNT') {
          uiSounds.play('error');
          setError(
            lang === 'ar'
              ? 'حساب Google هذا غير مصرح له بالدخول إلى لوحة الإدارة.'
              : 'This Google account is not authorized for admin dashboard access.'
          );
        } else if (res.error !== 'POPUP_CANCELLED') {
          uiSounds.play('error');
          setError(
            lang === 'ar'
              ? 'تعذر تسجيل الدخول عبر Google. حاول مرة أخرى.'
              : 'Google sign-in failed. Please try again.'
          );
        }
      }
    } catch {
      setIsLoading(false);
      uiSounds.play('error');
      setError(lang === 'ar' ? 'تعذر تسجيل الدخول عبر Google.' : 'Google sign-in failed.');
    }
  };

  const handleTeacherLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherIdentifier.trim() || !teacherPasscode.trim()) return;

    setIsLoading(true);
    setError('');

    try {
      const res = await securityService.loginTeacher(teacherIdentifier, teacherPasscode);
      setIsLoading(false);
      if (res.success && res.session) {
        onTeacherLoginSuccess?.(res.session);
      } else {
        uiSounds.play('error');
        setError(
          lang === 'ar'
            ? 'معرف المدرب أو رمز المرور غير صحيح.'
            : 'Invalid instructor identifier or passcode.'
        );
      }
    } catch {
      setIsLoading(false);
      uiSounds.play('error');
      setError(lang === 'ar' ? 'تعذر تسجيل الدخول كبوابة مدرب.' : 'Instructor login failed.');
    }
  };

  return (
    <div className="py-16 px-4 sm:px-6 lg:px-8 max-w-md mx-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.25 }}
        className="aurora-card border border-cyan-500/35 rounded-2xl p-6 sm:p-8 shadow-2xl relative"
      >
        {/* Header */}
        <div className="text-center mb-5">
          <BrandLogo lang={lang} size="md" className="mx-auto mb-3" />
          <h1 className="text-2xl font-black text-white tracking-tight mb-1">
            {loginMode === 'staff'
              ? lang === 'ar'
                ? 'بوابة الفريق والمشرفين'
                : 'Team & Supervisor Portal'
              : loginMode === 'admin'
              ? t.adminLoginTitle
              : t.teacherLoginTab}
          </h1>
          <p className="text-xs text-slate-400">
            {loginMode === 'staff'
              ? lang === 'ar'
                ? 'سجّل الدخول بحساب العضو أو رئيس القسم أو مشرف TEKVORY'
                : 'Sign in with your team member, department head, or TEKVORY supervisor account'
              : loginMode === 'admin'
              ? t.adminLoginSubtitle
              : t.teacherPortalSubtitle}
          </p>
        </div>

        {/* 3-Tab Mode Switcher */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-950/80 border border-slate-800 mb-5">
          <button
            type="button"
            onClick={() => {
              setLoginMode('staff');
              setError('');
            }}
            className={`py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              loginMode === 'staff'
                ? 'bg-gradient-to-r from-cyan-600 to-teal-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{lang === 'ar' ? 'الفريق' : 'Team'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setLoginMode('admin');
              setError('');
            }}
            className={`py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              loginMode === 'admin'
                ? 'bg-cyan-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.adminLoginTab}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setLoginMode('teacher');
              setError('');
            }}
            className={`py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              loginMode === 'teacher'
                ? 'bg-purple-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.teacherLoginTab}</span>
          </button>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loginMode === 'staff' ? (
          <form onSubmit={handleStaffLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1.5">
                {lang === 'ar' ? 'اسم المستخدم (firstname.lastname)' : 'Username (firstname.lastname)'}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 start-0 flex items-center ps-3.5 pointer-events-none text-slate-500">
                  <User className="w-4 h-4 text-cyan-400" />
                </div>
                <input
                  type="text"
                  dir="ltr"
                  value={staffUsername}
                  onChange={(e) => {
                    setStaffUsername(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="firstname.lastname"
                  className="w-full ps-10 pe-4 py-3 bg-slate-950/80 border border-slate-800 focus:border-cyan-500 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none transition-colors font-mono"
                  required
                  autoFocus
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1.5">
                {t.passwordLabel}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 start-0 flex items-center ps-3.5 pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4 text-cyan-400" />
                </div>
                <input
                  type={showStaffPass ? 'text' : 'password'}
                  value={staffPassword}
                  onChange={(e) => {
                    setStaffPassword(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={t.passwordPlaceholder}
                  className="w-full ps-10 pe-11 py-3 bg-slate-950/80 border border-slate-800 focus:border-cyan-500 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none transition-colors font-mono"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowStaffPass((p) => !p)}
                  className="absolute inset-y-0 end-0 flex items-center pe-3.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showStaffPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={rememberDevice}
                onChange={(e) => setRememberDevice(e.target.checked)}
                className="mt-0.5 rounded accent-cyan-500 w-4 h-4"
              />
              <div className="text-xs leading-relaxed">
                <div className="font-bold text-slate-200 flex items-center gap-1.5">
                  <Laptop className="w-3.5 h-3.5 text-cyan-400" />
                  <span>
                    {lang === 'ar'
                      ? 'الوثوق بهذا الجهاز لمدة تصل إلى 90 يوماً'
                      : 'Trust this device for up to 90 days'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {lang === 'ar'
                    ? 'يحفظ الجلسة برمز خادم مشفّر يمكن إلغاؤه في أي وقت من قائمة الأجهزة الموثوقة.'
                    : 'Uses a revocable server-verified session token; manage or revoke anytime in Trusted Devices.'}
                </p>
              </div>
            </label>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onCancel}
                className="py-3 px-4 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
              >
                {t.cancel}
              </button>

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                type="submit"
                disabled={isLoading}
                className="flex-1 py-3 px-4 bg-gradient-to-r from-cyan-500 to-violet-600 hover:brightness-110 text-white rounded-xl text-xs font-bold shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
              >
                {isLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                ) : (
                  <>
                    <span>{t.loginBtn}</span>
                    <ArrowIcon className="w-4 h-4" />
                  </>
                )}
              </motion.button>
            </div>
          </form>
        ) : loginMode === 'admin' ? (
          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1.5">
                {t.passwordLabel}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 start-0 flex items-center ps-3.5 pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4 text-cyan-400" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={t.passwordPlaceholder}
                  className="w-full ps-10 pe-11 py-3 bg-slate-950/80 border border-slate-800 focus:border-cyan-500 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none transition-colors font-mono"
                  required
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 end-0 flex items-center pe-3.5 text-slate-400 hover:text-white cursor-pointer"
                  title={showPassword ? t.hidePassword : t.showPassword}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onCancel}
                className="py-3 px-4 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
              >
                {t.cancel}
              </button>

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                type="submit"
                disabled={isLoading}
                className="flex-1 py-3 px-4 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
              >
                {isLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                ) : (
                  <>
                    <span>{t.loginBtn}</span>
                    <ArrowIcon className="w-4 h-4" />
                  </>
                )}
              </motion.button>
            </div>

            <div className="pt-3 border-t border-slate-800/80">
              <button
                type="button"
                onClick={handleGoogleAdminLogin}
                disabled={isLoading}
                className="w-full py-2.5 px-4 bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4 text-cyan-400" />
                <span>
                  {lang === 'ar'
                    ? 'تسجيل الدخول بحساب Google المالك'
                    : 'Sign in with Owner Google Account'}
                </span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleTeacherLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1.5">
                {t.teacherIdentifierLabel}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 start-0 flex items-center ps-3.5 pointer-events-none text-slate-500">
                  <User className="w-4 h-4 text-purple-400" />
                </div>
                <input
                  type="text"
                  value={teacherIdentifier}
                  onChange={(e) => {
                    setTeacherIdentifier(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={lang === 'ar' ? 'معرف البوابة أو الاسم' : 'Portal ID or Name'}
                  className="w-full ps-10 pe-4 py-3 bg-slate-950/80 border border-slate-800 focus:border-purple-500 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none transition-colors"
                  required
                  autoFocus
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1.5">
                {t.teacherPasscodeLabel}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 start-0 flex items-center ps-3.5 pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4 text-purple-400" />
                </div>
                <input
                  type={showTeacherPass ? 'text' : 'password'}
                  value={teacherPasscode}
                  onChange={(e) => {
                    setTeacherPasscode(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={t.passwordPlaceholder}
                  className="w-full ps-10 pe-11 py-3 bg-slate-950/80 border border-slate-800 focus:border-purple-500 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none transition-colors font-mono"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowTeacherPass(!showTeacherPass)}
                  className="absolute inset-y-0 end-0 flex items-center pe-3.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showTeacherPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onCancel}
                className="py-3 px-4 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
              >
                {t.cancel}
              </button>

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                type="submit"
                disabled={isLoading}
                className="flex-1 py-3 px-4 bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
              >
                {isLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                ) : (
                  <>
                    <span>{t.loginBtn}</span>
                    <ArrowIcon className="w-4 h-4" />
                  </>
                )}
              </motion.button>
            </div>
          </form>
        )}
      </motion.div>
    </div>
  );
};
