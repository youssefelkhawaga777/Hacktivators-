import React, { useState } from 'react';
import { Student, Language } from '../types';
import { translations } from '../translations';
import { storageService } from '../services/storageService';
import { uiSounds } from '../services/uiSoundEffects';
import { Search, X, AlertCircle, ArrowLeft, ArrowRight } from 'lucide-react';

interface StudentLookupModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  onStudentFound: (student: Student) => void;
}

export const StudentLookupModal: React.FC<StudentLookupModalProps> = ({
  isOpen,
  onClose,
  lang,
  onStudentFound,
}) => {
  const t = translations[lang];
  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!query.trim()) return;

    const student = await storageService.findStudent(query);
    if (student) {
      storageService.setCurrentStudentSession(student);
      onStudentFound(student);
      onClose();
    } else {
      uiSounds.play('error');
      setError(
        lang === 'ar'
          ? 'لم يتم العثور على طالب مسجل بهذا الرقم أو الكود. تأكد من صحة الرقم.'
          : 'No registered student found with this phone number or ID.'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="aurora-card border-[var(--hv-border-accent)] rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 end-4 w-8 h-8 rounded-xl aurora-inset text-[var(--hv-ink-muted)] hover:text-[var(--hv-ink)] flex items-center justify-center cursor-pointer transition-colors"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-cyan-500/12 border border-cyan-500/25 text-[var(--hv-accent-cyan)] flex items-center justify-center mx-auto mb-3">
            <Search className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-bold text-[var(--hv-ink)] mb-1">{t.findMyRegistration}</h3>
          <p className="text-xs text-[var(--hv-ink-muted)]">
            {lang === 'ar'
              ? 'أدخل رقم هاتف الطالب أو كود الطالب (مثل 2026-1042) لعرض بطاقتك فوراً'
              : 'Enter student phone number or ID (e.g. HV-2026-1042) to retrieve your pass'}
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSearch} className="space-y-4">
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (error) setError(null);
            }}
            placeholder={
              lang === 'ar' ? '01000000000 أو 2026-1042' : '010XXXXXXXX or HV-2026-1042'
            }
            className="w-full px-4 py-3 hv-input text-sm font-mono text-center"
            autoFocus
          />

          <button type="submit" className="w-full hv-btn-primary text-xs">
            <span>{lang === 'ar' ? 'عرض البطاقة' : 'View Pass'}</span>
            <ArrowIcon className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
