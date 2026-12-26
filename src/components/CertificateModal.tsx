import React, { useState } from 'react';
import { Language, StudentCertificate } from '../types';
import { translations } from '../translations';
import {
  downloadCertificateAsPDF,
  downloadCertificateAsPNG,
} from '../utils/certificateGenerator';
import { CertificateCanvasPreview } from './CertificateCanvasPreview';
import { motion, AnimatePresence } from 'motion/react';
import { Award, Download, FileText, Loader2, X, CheckCircle2 } from 'lucide-react';

interface CertificateModalProps {
  certificate: StudentCertificate | null;
  lang: Language;
  onClose: () => void;
}

export const CertificateModal: React.FC<CertificateModalProps> = ({
  certificate,
  lang,
  onClose,
}) => {
  const t = translations[lang];
  const [downloadingType, setDownloadingType] = useState<'png' | 'pdf' | null>(null);
  const [downloadSuccess, setDownloadSuccess] = useState<string | null>(null);

  if (!certificate) return null;

  const handleDownloadPNG = async () => {
    setDownloadingType('png');
    try {
      await downloadCertificateAsPNG(certificate);
      setDownloadSuccess(
        lang === 'ar' ? 'تم تحميل شهادة التقدير كصورة بنجاح' : 'PNG Certificate downloaded!'
      );
      setTimeout(() => setDownloadSuccess(null), 3500);
    } finally {
      setDownloadingType(null);
    }
  };

  const handleDownloadPDF = async () => {
    setDownloadingType('pdf');
    try {
      await downloadCertificateAsPDF(certificate);
      setDownloadSuccess(
        lang === 'ar' ? 'تم تحميل الشهادة بصيغة مستند بنجاح' : 'PDF Certificate downloaded!'
      );
      setTimeout(() => setDownloadSuccess(null), 3500);
    } finally {
      setDownloadingType(null);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.92, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 12 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-4xl my-6"
        >
          <div className="relative bg-[#060919] border border-amber-400/50 rounded-2xl shadow-2xl overflow-hidden">
            {/* Top Localized Control Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 bg-[#090e26] border-b border-slate-800">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-300">
                <Award className="w-4 h-4 text-amber-400" />
                <span>{t.certificatesSectionTitle}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPNG}
                  disabled={downloadingType !== null}
                  className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {downloadingType === 'png' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{t.downloadCertPngBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPDF}
                  disabled={downloadingType !== null}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {downloadingType === 'pdf' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileText className="w-3.5 h-3.5" />
                  )}
                  <span>{t.downloadCertPdfBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t.cancel}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {downloadSuccess && (
              <div className="px-6 py-2 bg-emerald-950/80 border-b border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>{downloadSuccess}</span>
              </div>
            )}

            {/* Pixel-Accurate Certificate Canvas Preview */}
            <div className="p-4 sm:p-6 bg-[#040714]" dir="ltr">
              <CertificateCanvasPreview
                certificate={certificate}
                className="border border-amber-400/40"
              />
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
