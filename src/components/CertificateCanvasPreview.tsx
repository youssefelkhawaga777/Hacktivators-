import React, { useEffect, useRef, useState } from 'react';
import { StudentCertificate } from '../types';
import { renderCertificateCanvas } from '../utils/certificateGenerator';
import { Loader2 } from 'lucide-react';

interface CertificateCanvasPreviewProps {
  certificate: StudentCertificate;
  className?: string;
}

/**
 * Live double-buffered high-DPI Certificate Preview rendered directly from the
 * exact Certificate Canvas engine so preview, PNG export, and PDF export match 1:1.
 */
export const CertificateCanvasPreview: React.FC<CertificateCanvasPreviewProps> = ({
  certificate,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isRendering, setIsRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const rendered = await renderCertificateCanvas(certificate);
        if (cancelled) return;
        const target = canvasRef.current;
        if (target) {
          target.width = rendered.width;
          target.height = rendered.height;
          const ctx = target.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, target.width, target.height);
            ctx.drawImage(rendered, 0, 0);
          }
        }
        setIsRendering(false);
      } catch {
        if (!cancelled) setIsRendering(false);
      }
    }, 35);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [certificate]);

  return (
    <div className={`relative w-full aspect-[24/17] rounded-xl overflow-hidden bg-[#060919] shadow-2xl ${className}`}>
      <canvas
        ref={canvasRef}
        width={2400}
        height={1700}
        className="w-full h-full block object-contain"
        aria-label={`Certificate preview for ${certificate.studentName}`}
      />
      {isRendering && (
        <div className="absolute inset-0 bg-[#060919]/60 backdrop-blur-[2px] flex items-center justify-center pointer-events-none">
          <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
        </div>
      )}
    </div>
  );
};
