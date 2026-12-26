import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Student, Language, ScheduleGroup } from '../types';
import { translations } from '../translations';
import { Download, Printer, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { motion } from 'motion/react';
import { getGroupDisplayName, getGroupThemeClasses } from '../utils/groupTheme';
import { scheduleService } from '../services/scheduleService';
import { BrandLogo } from './BrandLogo';
import {
  formatStudentIdForDisplay,
  localizeRawClassroomDisplay,
  localizeStage,
} from '../utils/strictLocalization';

interface QRCodeCardProps {
  student: Student;
  lang: Language;
  groups?: ScheduleGroup[];
}

export const QRCodeCard: React.FC<QRCodeCardProps> = ({ student, lang, groups: externalGroups }) => {
  const t = translations[lang];
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [groups, setGroups] = useState<ScheduleGroup[]>(() => externalGroups || scheduleService.getCachedGroups());

  useEffect(() => {
    if (externalGroups) {
      setGroups(externalGroups);
      return;
    }
    const unsub = scheduleService.subscribeToGroups(setGroups);
    return () => unsub();
  }, [externalGroups]);

  useEffect(() => {
    if (!canvasRef.current) return;
    const qrPayload = JSON.stringify({
      app: 'techvibe',
      id: student.id,
      token: student.token,
    });

    QRCode.toCanvas(
      canvasRef.current,
      qrPayload,
      {
        width: 260,
        margin: 2,
        color: {
          dark: '#030712',
          light: '#ffffff',
        },
        errorCorrectionLevel: 'H',
      },
      (error) => {
        if (error) console.error('Error generating QR Code', error);
      }
    );
  }, [student.id, student.token]);

  const handleDownloadQR = () => {
    if (!canvasRef.current) return;
    const url = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `Student_Pass_${student.id}_${student.fullName.replace(/\s+/g, '_')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleCopyId = () => {
    navigator.clipboard.writeText(student.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const theme = getGroupThemeClasses(student.group, groups);
  const groupLabel = getGroupDisplayName(student.group, groups, lang);
  const displayId = formatStudentIdForDisplay(student.id, lang);
  const displayClass = localizeRawClassroomDisplay(student.classroom, lang);
  const displayStage = localizeStage(student.stage, lang);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3 }}
      id="printable-qr-card"
      className={`relative bg-slate-900/90 backdrop-blur-xl border ${theme.cardBorder} rounded-2xl p-6 sm:p-8 shadow-2xl ${theme.cardGlow} max-w-md mx-auto transition-all duration-300`}
    >
      {/* Header Badge */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-6">
        <div className="flex items-center gap-2.5">
          <BrandLogo lang={lang} size="xs" />
          <div>
            <h3 className="text-sm font-bold text-slate-100 tracking-wider">
              {t.eventNameOnly} 2026
            </h3>
            <p className="text-[11px] text-slate-400">{t.platformTagline}</p>
          </div>
        </div>

        {/* Assigned Group Badge */}
        <div
          className={`px-3 py-1 rounded-full text-xs font-bold border tracking-wide flex items-center gap-1.5 ${theme.badge}`}
        >
          <span className="w-2 h-2 rounded-full bg-current animate-pulse" />
          <span>{groupLabel}</span>
        </div>
      </div>

      {/* Student Identity */}
      <div className="text-center mb-6">
        <h4 className="text-xl sm:text-2xl font-black text-white tracking-tight mb-1">
          {student.fullName}
        </h4>
        <div className="flex items-center justify-center gap-2 text-xs text-slate-400">
          <button
            onClick={handleCopyId}
            title={lang === 'ar' ? 'اضغط لنسخ الكود' : 'Click to copy ID'}
            className="font-mono text-cyan-400 font-semibold bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-800/60 px-2 py-0.5 rounded transition-colors flex items-center gap-1 cursor-pointer"
          >
            <span>{displayId}</span>
            {copied ? <CheckCircle2 className="w-3 h-3 text-emerald-400" /> : null}
          </button>
          <span>•</span>
          <span>{displayClass}</span>
          <span>•</span>
          <span>{displayStage}</span>
        </div>
      </div>

      {/* QR Code Container with High-Contrast White Background */}
      <div className="relative bg-white rounded-2xl p-4 shadow-inner flex flex-col items-center justify-center mx-auto w-fit mb-5 border-4 border-slate-900">
        <canvas ref={canvasRef} className="max-w-full h-auto block rounded-lg" />
        <div className="mt-2 flex items-center gap-1 text-[10px] text-slate-600 font-mono font-medium">
          <ShieldCheck className="w-3 h-3 text-emerald-600" />
          <span>
            {lang === 'ar' ? 'بطاقة حضور معتمدة وموثقة' : 'VERIFIED ATTENDANCE PASS'}
          </span>
        </div>
      </div>

      {/* Notice */}
      <div className="bg-amber-950/40 border border-amber-500/40 rounded-xl p-3.5 mb-6 text-center">
        <p className="text-xs font-semibold text-amber-200 leading-relaxed">
          {t.qrNotice}
        </p>
      </div>

      {/* Download and Print Actions */}
      <div className="grid grid-cols-2 gap-3 no-print">
        <button
          onClick={handleDownloadQR}
          className="flex items-center justify-center gap-2 py-2.5 px-3 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-cyan-900/30 transition-all cursor-pointer active:scale-95"
        >
          <Download className="w-4 h-4" />
          <span>{t.downloadQR}</span>
        </button>

        <button
          onClick={handlePrint}
          className="flex items-center justify-center gap-2 py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition-all cursor-pointer active:scale-95"
        >
          <Printer className="w-4 h-4" />
          <span>{t.printQR}</span>
        </button>
      </div>
    </motion.div>
  );
};
