import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Student, Language } from '../types';
import { translations } from '../translations';
import { storageService } from '../services/storageService';
import { audioService } from '../services/audioService';
import { getGroupDisplayName, getGroupThemeClasses } from '../utils/groupTheme';
import {
  formatStudentIdForDisplay,
  localizeRawClassroomDisplay,
  localizeStage,
} from '../utils/strictLocalization';
import {
  Camera,
  CameraOff,
  Volume2,
  VolumeX,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Search,
  UserCheck,
  ShieldCheck,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface QRScannerViewProps {
  lang: Language;
  onStudentUpdated: () => void;
}

export const QRScannerView: React.FC<QRScannerViewProps> = ({ lang, onStudentUpdated }) => {
  const t = translations[lang];
  const timeLocale = lang === 'ar' ? 'ar-EG' : 'en-US';

  const [isScanning, setIsScanning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<{
    status: 'success' | 'already_present' | 'not_found';
    student?: Student;
    message: string;
    timestamp: string;
  } | null>(null);

  const [manualQuery, setManualQuery] = useState('');
  const [isMuted, setIsMuted] = useState(audioService.getIsMuted());
  const [soundPlaying, setSoundPlaying] = useState(false);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scanRegionId = 'qr-reader-viewport';

  useEffect(() => {
    const unsub = audioService.subscribeMuteChange((muted) => {
      setIsMuted(muted);
    });
    return unsub;
  }, []);

  const handleToggleSound = () => {
    const next = !isMuted;
    setIsMuted(next);
    audioService.setMuted(next);
  };

  const handleTestSound = () => {
    setSoundPlaying(true);
    audioService.playSuccessChime();
    setTimeout(() => setSoundPlaying(false), 600);
  };

  const handleProcessScan = async (decodedText: string) => {
    let studentIdOrToken = decodedText.trim();

    try {
      const parsed = JSON.parse(decodedText);
      if (parsed.id) {
        studentIdOrToken = parsed.id;
      } else if (parsed.token) {
        studentIdOrToken = parsed.token;
      }
    } catch {
      // Raw string format
    }

    const student = await storageService.findStudent(studentIdOrToken);
    const nowTime = new Date().toLocaleTimeString(timeLocale);

    if (!student) {
      setSoundPlaying(true);
      audioService.playErrorTone();
      setTimeout(() => setSoundPlaying(false), 500);

      setScanResult({
        status: 'not_found',
        message: t.scanNotFound,
        timestamp: nowTime,
      });
      return;
    }

    // Check if already present
    if (student.attendanceStatus === 'present') {
      setSoundPlaying(true);
      audioService.playWarningBeep();
      setTimeout(() => setSoundPlaying(false), 500);

      setScanResult({
        status: 'already_present',
        student,
        message: t.scanAlreadyPresent,
        timestamp: nowTime,
      });
      return;
    }

    // Record attendance
    const updated = await storageService.updateAttendance(student.id, 'present', 'QR Scanner');
    if (!updated.success) {
      setSoundPlaying(true);
      audioService.playErrorTone();
      setTimeout(() => setSoundPlaying(false), 500);
      setScanResult({
        status: 'not_found',
        message:
          lang === 'ar'
            ? 'تعذر تسجيل الحضور في قاعدة البيانات.'
            : updated.error || 'Failed to record attendance in database.',
        timestamp: nowTime,
      });
      return;
    }

    setSoundPlaying(true);
    audioService.playSuccessChime();
    setTimeout(() => setSoundPlaying(false), 600);

    setScanResult({
      status: 'success',
      student: updated.student || student,
      message: t.scanSuccess,
      timestamp: nowTime,
    });
    onStudentUpdated();
  };

  const startScanner = async () => {
    setErrorMessage(null);
    try {
      if (!scannerRef.current) {
        scannerRef.current = new Html5Qrcode(scanRegionId);
      }

      const qrConfig = {
        fps: 12,
        qrbox: { width: 250, height: 250 },
        aspectRatio: 1.0,
      };

      await scannerRef.current.start(
        { facingMode: 'environment' },
        qrConfig,
        (decodedText) => {
          handleProcessScan(decodedText);
        },
        () => {}
      );

      setIsScanning(true);
    } catch (err: unknown) {
      console.error('Camera error:', err);
      setErrorMessage(t.cameraPermissionDenied);
      setIsScanning(false);
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current && isScanning) {
      try {
        await scannerRef.current.stop();
        setIsScanning(false);
      } catch (err) {
        console.error('Failed to stop scanner:', err);
      }
    }
  };

  useEffect(() => {
    return () => {
      if (scannerRef.current && scannerRef.current.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualQuery.trim()) return;
    handleProcessScan(manualQuery.trim());
    setManualQuery('');
  };

  return (
    <div className="space-y-6">
      {/* Top Controls & Audio Feedback Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#080d22] border border-cyan-900/50 p-5 rounded-2xl shadow-xl">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Camera className="w-5 h-5 text-cyan-400" />
            <span>{t.scannerTitle}</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">{t.scannerSubtitle}</p>
        </div>

        {/* Audio Feedback Panel & Scanner Start/Stop */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Audio Feedback Toggle Switch & Indicator */}
          <div className="flex items-center gap-2.5 bg-[#050814] border border-slate-800 px-3 py-1.5 rounded-xl">
            <div className="flex items-center gap-1.5">
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-slate-500" />
              ) : (
                <Volume2 className={`w-4 h-4 ${soundPlaying ? 'text-cyan-300 animate-bounce' : 'text-cyan-400'}`} />
              )}
              <span className="text-xs font-semibold text-slate-300 hidden sm:inline">
                {lang === 'ar' ? 'التنبيه الصوتي' : 'Audio Feedback'}
              </span>
            </div>

            {/* Sound Wave Animation Visualizer */}
            {!isMuted && (
              <div className="flex items-center gap-0.5 h-3 px-1">
                <span className={`w-0.5 bg-cyan-400 rounded-full transition-all duration-150 ${soundPlaying ? 'h-3 animate-pulse' : 'h-1.5'}`} />
                <span className={`w-0.5 bg-cyan-400 rounded-full transition-all duration-150 ${soundPlaying ? 'h-3.5 animate-pulse' : 'h-2'}`} />
                <span className={`w-0.5 bg-cyan-400 rounded-full transition-all duration-150 ${soundPlaying ? 'h-2.5 animate-pulse' : 'h-1'}`} />
              </div>
            )}

            {/* Toggle Switch */}
            <button
              onClick={handleToggleSound}
              type="button"
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                !isMuted ? 'bg-cyan-500' : 'bg-slate-700'
              }`}
              title={isMuted ? t.soundMuted : t.soundEnabled}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                  !isMuted ? 'translate-x-4 rtl:-translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>

            {/* Quick Test Chime Button */}
            {!isMuted && (
              <button
                onClick={handleTestSound}
                className="text-[10px] text-cyan-400 hover:text-cyan-300 px-1.5 py-0.5 bg-cyan-950/60 hover:bg-cyan-900/60 rounded border border-cyan-800/60 font-mono transition-colors"
                title={lang === 'ar' ? 'تجربة صوت التنبيه' : 'Test chime sound'}
              >
                {lang === 'ar' ? 'تجربة' : 'Test'}
              </button>
            )}
          </div>

          {/* Scanner Start/Stop */}
          {!isScanning ? (
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={startScanner}
              className="px-5 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-cyan-500/20 flex items-center gap-2 cursor-pointer transition-all"
            >
              <Camera className="w-4 h-4" />
              <span>{t.startScanner}</span>
            </motion.button>
          ) : (
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={stopScanner}
              className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-rose-900/30 flex items-center gap-2 cursor-pointer transition-all"
            >
              <CameraOff className="w-4 h-4" />
              <span>{t.stopScanner}</span>
            </motion.button>
          )}
        </div>
      </div>

      {/* Main Scanner Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Camera Scanner Box */}
        <div className="lg:col-span-7 bg-[#060a1c] border border-slate-800 rounded-2xl p-5 shadow-2xl relative overflow-hidden">
          <div className="relative min-h-[320px] sm:min-h-[380px] bg-[#030612] rounded-xl border border-slate-800/80 flex flex-col items-center justify-center overflow-hidden">
            <div id={scanRegionId} className="w-full max-w-sm" />

            {!isScanning && (
              <div className="text-center p-6 space-y-3 z-10">
                <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto text-slate-500">
                  <Camera className="w-8 h-8 text-cyan-400/60" />
                </div>
                <p className="text-sm font-semibold text-slate-300">
                  {lang === 'ar' ? 'الكاميرا غير مفعلة حالياً' : 'Camera is currently stopped'}
                </p>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  {lang === 'ar'
                    ? 'اضغط على "تشغيل الكاميرا والماسح" بالأعلى لبدء تسجيل حضور الطلاب.'
                    : 'Click "Start Camera Scanner" above to initiate verification.'}
                </p>
              </div>
            )}

            {isScanning && (
              <div className="absolute bottom-3 inset-x-0 text-center pointer-events-none">
                <span className="text-[11px] font-mono text-cyan-300 bg-black/80 px-3 py-1 rounded-full border border-cyan-500/40 backdrop-blur-md">
                  {t.scannerInstructions}
                </span>
              </div>
            )}
          </div>

          {errorMessage && (
            <div className="mt-4 p-3.5 bg-rose-950/60 border border-rose-500/40 rounded-xl text-rose-300 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold mb-1">{errorMessage}</p>
                <p className="text-[11px] text-rose-300/80">{t.cameraManualFallback}</p>
              </div>
            </div>
          )}

          {/* Manual Input Fallback */}
          <div className="mt-6 pt-5 border-t border-slate-800/80">
            <h4 className="text-xs font-bold text-slate-300 mb-2 flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-cyan-400" />
              <span>{t.cameraManualFallback}</span>
            </h4>
            <form onSubmit={handleManualSubmit} className="flex gap-2">
              <input
                type="text"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder={t.manualInputPlaceholder}
                className="flex-1 px-4 py-2.5 bg-[#030612] border border-slate-800 focus:border-cyan-500 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none font-mono"
              />
              <button
                type="submit"
                className="px-4 py-2.5 bg-cyan-700 hover:bg-cyan-600 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0"
              >
                {t.manualCheckInBtn}
              </button>
            </form>
          </div>
        </div>

        {/* Right: Scan Feedback Card */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-6 shadow-xl">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-cyan-400" />
              <span>{t.lastScannedStudent}</span>
            </h3>

            <AnimatePresence mode="wait">
              {scanResult ? (
                <motion.div
                  key={scanResult.student?.id || scanResult.timestamp}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-4"
                >
                  {/* Status Feedback */}
                  {scanResult.status === 'success' && (
                    <div className="p-4 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-200">
                      <div className="flex items-center gap-2 font-bold text-sm mb-1">
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                        <span>{scanResult.message}</span>
                      </div>
                      <p className="text-xs text-emerald-300/80 font-mono">
                        {lang === 'ar' ? `التوقيت: ${scanResult.timestamp}` : `Timestamp: ${scanResult.timestamp}`}
                      </p>
                    </div>
                  )}

                  {scanResult.status === 'already_present' && (
                    <div className="p-4 rounded-xl bg-amber-950/70 border border-amber-500/50 text-amber-200">
                      <div className="flex items-center gap-2 font-bold text-sm mb-1">
                        <AlertTriangle className="w-5 h-5 text-amber-400" />
                        <span>{scanResult.message}</span>
                      </div>
                      <p className="text-xs text-amber-300/80 font-mono">
                        {lang === 'ar'
                          ? `تم تسجيل الحضور مسبقاً في: ${
                              scanResult.student?.attendanceTimestamp
                                ? new Date(scanResult.student.attendanceTimestamp).toLocaleTimeString(timeLocale)
                                : scanResult.timestamp
                            }`
                          : `Already checked in: ${
                              scanResult.student?.attendanceTimestamp
                                ? new Date(scanResult.student.attendanceTimestamp).toLocaleTimeString(timeLocale)
                                : scanResult.timestamp
                            }`}
                      </p>
                    </div>
                  )}

                  {scanResult.status === 'not_found' && (
                    <div className="p-4 rounded-xl bg-rose-950/70 border border-rose-500/50 text-rose-200">
                      <div className="flex items-center gap-2 font-bold text-sm mb-1">
                        <AlertCircle className="w-5 h-5 text-rose-400" />
                        <span>{scanResult.message}</span>
                      </div>
                    </div>
                  )}

                  {/* Student Details Card */}
                  {scanResult.student && (
                    <div className="bg-[#050814] border border-slate-800 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                        <div>
                          <div className="text-base font-bold text-white">
                            {scanResult.student.fullName}
                          </div>
                          <div className="text-xs font-mono text-cyan-400">
                            {formatStudentIdForDisplay(scanResult.student.id, lang)}
                          </div>
                        </div>

                        <div
                          className={`px-2.5 py-1 rounded text-xs font-bold border ${
                            getGroupThemeClasses(scanResult.student.group).badge
                          }`}
                        >
                          {getGroupDisplayName(scanResult.student.group, [], lang)}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
                        <div>
                          <span className="text-slate-500 block text-[10px]">
                            {t.stageLabel}
                          </span>
                          <span>{localizeStage(scanResult.student.stage, lang)}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">
                            {t.classroomLabel}
                          </span>
                          <span className="font-mono">
                            {localizeRawClassroomDisplay(scanResult.student.classroom, lang)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">
                            {lang === 'ar' ? 'هاتف الطالب' : 'Student Phone'}
                          </span>
                          <span className="font-mono">{scanResult.student.studentPhone}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">
                            {lang === 'ar' ? 'هاتف ولي الأمر' : 'Parent Phone'}
                          </span>
                          <span className="font-mono">{scanResult.student.parentPhone}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </motion.div>
              ) : (
                <div className="text-center py-10 text-slate-500">
                  <UserCheck className="w-10 h-10 mx-auto mb-2 opacity-30" />
                  <p className="text-xs">
                    {lang === 'ar'
                      ? 'سيظهر هنا ملخص بيانات الطالب وتأكيد الحضور فور مسح الكود'
                      : 'Scanned student details and attendance timestamp will appear here.'}
                  </p>
                </div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
};
