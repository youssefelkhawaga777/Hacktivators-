import React from 'react';

interface HacktivatorsCrestLogoProps {
  className?: string;
  primaryColor?: string;
  secondaryColor?: string;
  bgColor?: string;
}

/**
 * Custom geometric Hacktivators Crest Emblem (Shield + Circuit H Monogram + Tech Orbit).
 * Used as an optional bespoke emblem inside certificates and visual branding.
 */
export const HacktivatorsCrestLogo: React.FC<HacktivatorsCrestLogoProps> = ({
  className = 'w-16 h-16',
  primaryColor = '#fbbf24',
  secondaryColor = '#38bdf8',
  bgColor = '#060a1c',
}) => {
  const gradId = React.useId().replace(/:/g, '');
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="Geometric Event Crest"
    >
      <defs>
        <linearGradient id={`crestStroke_${gradId}`} x1="12" y1="10" x2="108" y2="110" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={secondaryColor} />
          <stop offset="52%" stopColor="#ffffff" />
          <stop offset="100%" stopColor={primaryColor} />
        </linearGradient>
        <linearGradient id={`crestCore_${gradId}`} x1="30" y1="25" x2="90" y2="95" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={primaryColor} />
          <stop offset="100%" stopColor={secondaryColor} />
        </linearGradient>
      </defs>

      {/* Outer Orbit Ring */}
      <circle cx="60" cy="60" r="55" fill={bgColor} stroke={`url(#crestStroke_${gradId})`} strokeWidth="2.5" strokeOpacity="0.85" />
      <circle cx="60" cy="60" r="48" stroke={secondaryColor} strokeWidth="1" strokeDasharray="4 4" strokeOpacity="0.45" />

      {/* Geometric Shield */}
      <path
        d="M60 17L94 30V58C94 78.5 79.4 94.8 60 103C40.6 94.8 26 78.5 26 58V30L60 17Z"
        fill="#0b1330"
        stroke={`url(#crestStroke_${gradId})`}
        strokeWidth="2.75"
        strokeLinejoin="round"
      />

      {/* Inner Circuit H Monogram */}
      <path
        d="M44 41V79M76 41V79M44 60H76"
        stroke={`url(#crestCore_${gradId})`}
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Ascension Arrow / Spark Node */}
      <path
        d="M60 46L66 36L60 28L54 36L60 46Z"
        fill={primaryColor}
      />
      <circle cx="44" cy="41" r="3.5" fill={secondaryColor} />
      <circle cx="76" cy="41" r="3.5" fill={primaryColor} />
      <circle cx="44" cy="79" r="3.5" fill={primaryColor} />
      <circle cx="76" cy="79" r="3.5" fill={secondaryColor} />
      <circle cx="60" cy="60" r="4" fill="#ffffff" />
    </svg>
  );
};

/**
 * Vector canvas renderer for the Hacktivators Geometric Crest Emblem
 * so PNG and PDF downloads match the live UI crest cleanly.
 */
export function drawHacktivatorsCrestToCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  primaryColor: string = '#fbbf24',
  secondaryColor: string = '#38bdf8'
): void {
  const s = size / 120;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  const grad = ctx.createLinearGradient(12, 10, 108, 110);
  grad.addColorStop(0, secondaryColor);
  grad.addColorStop(0.52, '#ffffff');
  grad.addColorStop(1, primaryColor);

  const coreGrad = ctx.createLinearGradient(30, 25, 90, 95);
  coreGrad.addColorStop(0, primaryColor);
  coreGrad.addColorStop(1, secondaryColor);

  // Outer Circle
  ctx.beginPath();
  ctx.arc(60, 60, 55, 0, Math.PI * 2);
  ctx.fillStyle = '#060a1c';
  ctx.fill();
  ctx.strokeStyle = grad;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Inner Dashed Orbit
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(60, 60, 48, 0, Math.PI * 2);
  ctx.strokeStyle = secondaryColor;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  // Shield Path
  ctx.beginPath();
  ctx.moveTo(60, 17);
  ctx.lineTo(94, 30);
  ctx.lineTo(94, 58);
  ctx.bezierCurveTo(94, 78.5, 79.4, 94.8, 60, 103);
  ctx.bezierCurveTo(40.6, 94.8, 26, 78.5, 26, 58);
  ctx.lineTo(26, 30);
  ctx.closePath();
  ctx.fillStyle = '#0b1330';
  ctx.fill();
  ctx.strokeStyle = grad;
  ctx.lineWidth = 2.8;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Circuit H Monogram
  ctx.beginPath();
  ctx.moveTo(44, 41);
  ctx.lineTo(44, 79);
  ctx.moveTo(76, 41);
  ctx.lineTo(76, 79);
  ctx.moveTo(44, 60);
  ctx.lineTo(76, 60);
  ctx.strokeStyle = coreGrad;
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Diamond Spark
  ctx.beginPath();
  ctx.moveTo(60, 46);
  ctx.lineTo(66, 36);
  ctx.lineTo(60, 28);
  ctx.lineTo(54, 36);
  ctx.closePath();
  ctx.fillStyle = primaryColor;
  ctx.fill();

  // Terminal Nodes
  const nodes: Array<[number, number, number, string]> = [
    [44, 41, 3.5, secondaryColor],
    [76, 41, 3.5, primaryColor],
    [44, 79, 3.5, primaryColor],
    [76, 79, 3.5, secondaryColor],
    [60, 60, 4, '#ffffff'],
  ];
  for (const [nx, ny, nr, col] of nodes) {
    ctx.beginPath();
    ctx.arc(nx, ny, nr, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }

  ctx.restore();
}
