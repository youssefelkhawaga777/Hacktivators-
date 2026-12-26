import React from 'react';
import { Language } from '../types';
import { OFFICIAL_LOGO_URL } from '../config/branding';

export type BrandLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'hero';

interface BrandLogoProps {
  lang: Language;
  size?: BrandLogoSize;
  className?: string;
  alt?: string;
}

const SIZE_CLASSES: Record<BrandLogoSize, string> = {
  xs: 'w-7 h-7 rounded-lg',
  sm: 'w-10 h-10 rounded-xl',
  md: 'w-14 h-14 rounded-2xl',
  lg: 'w-20 h-20 rounded-2xl',
  hero: 'w-28 h-28 sm:w-36 sm:h-36 rounded-3xl',
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  lang,
  size = 'sm',
  className = '',
  alt,
}) => {
  const defaultAlt =
    lang === 'ar'
      ? 'شعار الفعالية الرسمي'
      : 'Official Event Logo';

  return (
    <div
      className={`relative overflow-hidden bg-[#050814] border border-cyan-500/40 shadow-lg shadow-cyan-500/15 flex items-center justify-center shrink-0 ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src={OFFICIAL_LOGO_URL}
        alt={alt || defaultAlt}
        decoding="async"
        className="w-full h-full object-contain select-none"
        draggable={false}
      />
    </div>
  );
};
