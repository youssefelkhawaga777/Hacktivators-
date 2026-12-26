import { OFFICIAL_LOGO_URL } from '../config/branding';
import {
  CertificateBackgroundPreset,
  CertificateFontStyle,
  CertificateSignatory,
  CertificateTemplateConfig,
  StudentCertificate,
} from '../types';
import { drawHacktivatorsCrestToCanvas } from '../components/HacktivatorsCrestLogo';
import { localizeScheduleSubject } from './strictLocalization';

export const DEFAULT_SIGNATORIES: CertificateSignatory[] = [
  { name: 'Salma Emad', role: 'GENERAL SECRETARY', position: 'left' },
  { name: 'Celia Ahmed', role: 'LEADER', position: 'center' },
  { name: 'Omar Mohamed', role: 'CO-LEADER', position: 'right' },
];

export const BACKGROUND_PRESETS: Record<
  CertificateBackgroundPreset,
  {
    label: string;
    bgColorStart: string;
    bgColorEnd: string;
    primaryAccentColor: string;
    secondaryAccentColor: string;
    titleColor: string;
    studentNameColor: string;
    bodyTextColor: string;
    isLight?: boolean;
  }
> = {
  'royal-navy': {
    label: 'Royal Navy & Gold',
    bgColorStart: '#070b1e',
    bgColorEnd: '#0b1230',
    primaryAccentColor: '#fbbf24',
    secondaryAccentColor: '#38bdf8',
    titleColor: '#fde68a',
    studentNameColor: '#ffffff',
    bodyTextColor: '#e2e8f0',
  },
  'midnight-emerald': {
    label: 'Midnight Emerald & Mint',
    bgColorStart: '#031514',
    bgColorEnd: '#062624',
    primaryAccentColor: '#34d399',
    secondaryAccentColor: '#fbbf24',
    titleColor: '#d1fae5',
    studentNameColor: '#ffffff',
    bodyTextColor: '#cbd5e1',
  },
  'obsidian-gold': {
    label: 'Obsidian Noir & Champagne',
    bgColorStart: '#0b0a09',
    bgColorEnd: '#1a1610',
    primaryAccentColor: '#f59e0b',
    secondaryAccentColor: '#fcd34d',
    titleColor: '#fef3c7',
    studentNameColor: '#ffffff',
    bodyTextColor: '#e7e5e4',
  },
  'classic-ivory': {
    label: 'Classic Academic Parchment',
    bgColorStart: '#fdfbf7',
    bgColorEnd: '#f1ebe0',
    primaryAccentColor: '#b45309',
    secondaryAccentColor: '#0e7490',
    titleColor: '#0f172a',
    studentNameColor: '#020617',
    bodyTextColor: '#334155',
    isLight: true,
  },
};

export const DEFAULT_CERTIFICATE_TEMPLATE: CertificateTemplateConfig = {
  id: 'published',
  title: 'CERTIFICATE OF APPRECIATION',
  subtitle: 'THIS CERTIFICATE IS PROUDLY PRESENTED TO',
  appreciationMessage:
    'Presented in recognition of your participation, dedication, and enthusiasm throughout our event. Thank you for being part of this journey. We appreciate your effort and wish you continued success in your future learning experiences.',
  teamName: 'techvibe',
  logoMode: 'official',
  customLogoDataUrl: null,
  customLogoMime: null,
  showLogo: true,
  logoSize: 80,
  backgroundPreset: 'royal-navy',
  bgColorStart: '#070b1e',
  bgColorEnd: '#0b1230',
  borderStyle: 'double-gold',
  primaryAccentColor: '#fbbf24',
  secondaryAccentColor: '#38bdf8',
  titleColor: '#fde68a',
  studentNameColor: '#ffffff',
  bodyTextColor: '#e2e8f0',
  fontStyle: 'outfit',
  titleSize: 100,
  studentNameSize: 100,
  messageSize: 100,
  signatureSize: 100,
  paddingScale: 100,
  elementSpacing: 100,
  textAlign: 'center',
  showEventBox: true,
  signatories: DEFAULT_SIGNATORIES,
  version: 1,
};

export function resolveCertificateTemplate(
  snapshot?: Partial<CertificateTemplateConfig> | null,
  legacySignatories?: CertificateSignatory[]
): CertificateTemplateConfig {
  const rawTeam = String(snapshot?.teamName ?? DEFAULT_CERTIFICATE_TEMPLATE.teamName).trim();
  const cleanTeam =
    !rawTeam || /^hacktivators$/i.test(rawTeam) || rawTeam === 'هاكتيفيتورز'
      ? DEFAULT_CERTIFICATE_TEMPLATE.teamName
      : rawTeam;
  const merged: CertificateTemplateConfig = {
    ...DEFAULT_CERTIFICATE_TEMPLATE,
    ...(snapshot || {}),
    teamName: cleanTeam,
    signatories: resolveCertificateSignatories(
      snapshot?.signatories && snapshot.signatories.length === 3
        ? snapshot.signatories
        : legacySignatories
    ),
  };
  return merged;
}

/**
 * Guarantees strict horizontal Left / Center / Right placement:
 * Left = Salma Emad (GENERAL SECRETARY), Center = Celia Ahmed (LEADER), Right = Omar Mohamed (CO-LEADER).
 */
export function resolveCertificateSignatories(
  list?: CertificateSignatory[] | null
): CertificateSignatory[] {
  if (!list || list.length !== 3) {
    return DEFAULT_SIGNATORIES.map((s) => ({ ...s }));
  }

  // If explicit positions exist, order Left -> Center -> Right
  const hasExplicitPositions = list.every(
    (s) => s.position === 'left' || s.position === 'center' || s.position === 'right'
  );
  if (hasExplicitPositions) {
    const left = list.find((s) => s.position === 'left') || DEFAULT_SIGNATORIES[0];
    const center = list.find((s) => s.position === 'center') || DEFAULT_SIGNATORIES[1];
    const right = list.find((s) => s.position === 'right') || DEFAULT_SIGNATORIES[2];
    return [
      { ...left, position: 'left' },
      { ...center, position: 'center' },
      { ...right, position: 'right' },
    ];
  }

  // Remap legacy stored array `[Celia, Omar, Salma]` if role names match the known defaults
  const byName = (needle: string) =>
    list.find((s) => s.name.toLowerCase().includes(needle));
  const salma = byName('salma');
  const celia = byName('celia');
  const omar = byName('omar');
  if (salma && celia && omar) {
    return [
      {
        name: salma.name,
        role: salma.role === 'General Secretary' ? 'GENERAL SECRETARY' : salma.role,
        position: 'left',
      },
      {
        name: celia.name,
        role: celia.role === 'Team Leader' ? 'LEADER' : celia.role,
        position: 'center',
      },
      {
        name: omar.name,
        role: omar.role === 'Co-Leader' ? 'CO-LEADER' : omar.role,
        position: 'right',
      },
    ];
  }

  return [
    { ...list[0], position: 'left' },
    { ...list[1], position: 'center' },
    { ...list[2], position: 'right' },
  ];
}

export function resolveCertificateFontFamily(fontStyle: CertificateFontStyle): string {
  switch (fontStyle) {
    case 'playfair':
      return '"Playfair Display", Georgia, "Times New Roman", serif';
    case 'georgia':
      return 'Georgia, "Times New Roman", serif';
    case 'manrope':
      return '"Manrope", "Plus Jakarta Sans", system-ui, sans-serif';
    case 'outfit':
    default:
      return '"Outfit", "Plus Jakarta Sans", system-ui, sans-serif';
  }
}

export function isLightHexColor(hex: string): boolean {
  const clean = (hex || '').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  if (full.length !== 6) return false;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62;
}

export function formatCertificateEnglishWorkshop(rawWorkshopName: string): string {
  const clean = (rawWorkshopName || '').trim();
  if (/^All\s+\d+/i.test(clean)) {
    return clean;
  }
  const translated = localizeScheduleSubject(rawWorkshopName, 'en');
  return translated || 'All Required Workshops Completed';
}

export function formatCertificateEnglishEvent(rawEventName: string): string {
  const clean = (rawEventName || '').trim();
  if (
    !clean ||
    clean === 'Technical Explanation Day' ||
    clean === 'Hacktivators — Technical Explanation Day' ||
    clean === 'يوم الشرح التقني' ||
    clean.toLowerCase() === 'techvibe' ||
    /[\u0600-\u06FF]/.test(clean)
  ) {
    return 'techvibe';
  }
  return clean;
}

function loadImageSrc(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Renders an ultra-high-resolution (2400x1700) English Certificate of Appreciation
 * on an offscreen HTML5 Canvas, faithfully reflecting the saved `designSnapshot`
 * while preserving the exact registered student name verbatim (Arabic or English).
 */
export async function renderCertificateCanvas(
  cert: StudentCertificate
): Promise<HTMLCanvasElement> {
  const width = 2400;
  const height = 1700;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore
    }
  }

  const tpl = resolveCertificateTemplate(cert.designSnapshot, cert.signatories);
  const isLightBg = isLightHexColor(tpl.bgColorStart);
  const fontStack = resolveCertificateFontFamily(tpl.fontStyle);
  const padScale = tpl.paddingScale / 100;
  const spaceScale = tpl.elementSpacing / 100;

  const anchorX =
    tpl.textAlign === 'left'
      ? Math.round(180 * padScale)
      : tpl.textAlign === 'right'
      ? width - Math.round(180 * padScale)
      : width / 2;

  // 1. Custom Gradient Background
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, tpl.bgColorStart);
  bgGrad.addColorStop(1, tpl.bgColorEnd);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Ambient Radial Glows
  const radialTop = ctx.createRadialGradient(width / 2, 260, 40, width / 2, 260, 820);
  radialTop.addColorStop(0, isLightBg ? 'rgba(14, 116, 144, 0.08)' : 'rgba(56, 189, 248, 0.14)');
  radialTop.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = radialTop;
  ctx.fillRect(0, 0, width, height);

  const radialBottom = ctx.createRadialGradient(width / 2, 1380, 40, width / 2, 1380, 900);
  radialBottom.addColorStop(0, isLightBg ? 'rgba(180, 83, 9, 0.07)' : 'rgba(245, 158, 11, 0.10)');
  radialBottom.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = radialBottom;
  ctx.fillRect(0, 0, width, height);

  // 2. Configurable Ornamental Borders
  const outerInset = Math.round(52 * Math.max(0.85, Math.min(1.2, padScale)));
  const innerInset = outerInset + 26;

  if (tpl.borderStyle === 'minimal-frame') {
    ctx.strokeStyle = tpl.primaryAccentColor;
    ctx.lineWidth = 4;
    ctx.strokeRect(outerInset, outerInset, width - outerInset * 2, height - outerInset * 2);
  } else {
    const borderGrad = ctx.createLinearGradient(outerInset, outerInset, width - outerInset, height - outerInset);
    borderGrad.addColorStop(0, tpl.primaryAccentColor);
    if (tpl.borderStyle === 'ornate-cyan-gold') {
      borderGrad.addColorStop(0.5, tpl.secondaryAccentColor);
    } else {
      borderGrad.addColorStop(0.5, tpl.primaryAccentColor);
    }
    borderGrad.addColorStop(1, tpl.primaryAccentColor);

    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = tpl.borderStyle === 'architectural-corners' ? 5 : 8;
    ctx.strokeRect(outerInset, outerInset, width - outerInset * 2, height - outerInset * 2);

    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.strokeStyle = tpl.borderStyle === 'ornate-cyan-gold' ? tpl.secondaryAccentColor : tpl.primaryAccentColor;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(innerInset, innerInset, width - innerInset * 2, height - innerInset * 2);
    ctx.restore();

    if (tpl.borderStyle === 'architectural-corners' || tpl.borderStyle === 'double-gold' || tpl.borderStyle === 'ornate-cyan-gold') {
      const cornerLen = tpl.borderStyle === 'architectural-corners' ? 110 : 75;
      const corners: Array<[number, number, number, number]> = [
        [outerInset, outerInset, 1, 1],
        [width - outerInset, outerInset, -1, 1],
        [outerInset, height - outerInset, 1, -1],
        [width - outerInset, height - outerInset, -1, -1],
      ];
      ctx.strokeStyle = tpl.primaryAccentColor;
      ctx.lineWidth = 6;
      for (const [cx, cy, dx, dy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx, cy + dy * cornerLen);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + dx * cornerLen, cy);
        ctx.stroke();
      }
    }
  }

  let cursorY = 122;

  // 3. Logo (Official Image, Geometric Crest Emblem, or Custom Uploaded Image)
  if (tpl.showLogo) {
    const scaledLogo = Math.round((tpl.logoSize / 80) * 168);
    const logoX =
      tpl.textAlign === 'left'
        ? anchorX
        : tpl.textAlign === 'right'
        ? anchorX - scaledLogo
        : width / 2 - scaledLogo / 2;

    if (tpl.logoMode === 'emblem') {
      drawHacktivatorsCrestToCanvas(
        ctx,
        logoX,
        cursorY,
        scaledLogo,
        tpl.primaryAccentColor,
        tpl.secondaryAccentColor
      );
    } else {
      const imgSrc =
        tpl.logoMode === 'custom' && tpl.customLogoDataUrl
          ? tpl.customLogoDataUrl
          : OFFICIAL_LOGO_URL;
      const logoImg = await loadImageSrc(imgSrc);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(logoX, cursorY, scaledLogo, scaledLogo, 32);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = isLightBg ? '#ffffff' : '#040814';
      ctx.fillRect(logoX, cursorY, scaledLogo, scaledLogo);
      if (logoImg) {
        ctx.drawImage(logoImg, logoX, cursorY, scaledLogo, scaledLogo);
      }
      ctx.restore();

      ctx.strokeStyle = tpl.primaryAccentColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(logoX, cursorY, scaledLogo, scaledLogo, 32);
      ctx.stroke();
    }
    cursorY += scaledLogo + Math.round(44 * spaceScale);
  } else {
    cursorY += Math.round(60 * spaceScale);
  }

  // Team Name
  ctx.direction = 'ltr';
  ctx.textAlign = tpl.textAlign;
  ctx.fillStyle = tpl.secondaryAccentColor;
  ctx.font = `700 28px ${fontStack}`;
  ctx.fillText(tpl.teamName.toUpperCase(), anchorX, cursorY);
  cursorY += Math.round(74 * spaceScale);

  // 4. Main Certificate Title
  const titlePx = Math.round(72 * (tpl.titleSize / 100));
  ctx.fillStyle = tpl.titleColor;
  ctx.font = `800 ${titlePx}px ${fontStack}`;
  ctx.fillText(tpl.title, anchorX, cursorY, width - 320);
  cursorY += Math.round(36 * spaceScale);

  // Horizontal Accent Divider
  const divHalf = 380;
  const divXStart =
    tpl.textAlign === 'left'
      ? anchorX
      : tpl.textAlign === 'right'
      ? anchorX - divHalf * 2
      : width / 2 - divHalf;
  const divGrad = ctx.createLinearGradient(divXStart, cursorY, divXStart + divHalf * 2, cursorY);
  divGrad.addColorStop(0, 'rgba(251, 191, 36, 0)');
  divGrad.addColorStop(0.5, tpl.primaryAccentColor);
  divGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.strokeStyle = divGrad;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(divXStart, cursorY);
  ctx.lineTo(divXStart + divHalf * 2, cursorY);
  ctx.stroke();
  cursorY += Math.round(62 * spaceScale);

  // Subtitle
  ctx.fillStyle = isLightBg ? '#475569' : '#cbd5e1';
  ctx.font = `600 28px ${fontStack}`;
  ctx.fillText(tpl.subtitle, anchorX, cursorY, width - 360);
  cursorY += Math.round(108 * spaceScale);

  // 5. Verbatim Student Name (Preserves exact Arabic or English spelling)
  const hasArabicName = /[\u0600-\u06FF]/.test(cert.studentName);
  const namePx = Math.round(80 * (tpl.studentNameSize / 100));
  ctx.save();
  ctx.direction = hasArabicName ? 'rtl' : 'ltr';
  ctx.textAlign = tpl.textAlign;
  ctx.fillStyle = tpl.studentNameColor;
  ctx.font = hasArabicName
    ? `800 ${namePx}px "Cairo", ${fontStack}`
    : `800 ${namePx}px ${fontStack}`;
  ctx.fillText(cert.studentName, anchorX, cursorY, width - 360);
  ctx.restore();
  cursorY += Math.round(28 * spaceScale);

  // Student Name underline
  const nameLineHalf = 420;
  const nameLineStart =
    tpl.textAlign === 'left'
      ? anchorX
      : tpl.textAlign === 'right'
      ? anchorX - nameLineHalf * 2
      : width / 2 - nameLineHalf;
  ctx.strokeStyle = tpl.secondaryAccentColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(nameLineStart, cursorY);
  ctx.lineTo(nameLineStart + nameLineHalf * 2, cursorY);
  ctx.stroke();
  cursorY += Math.round(68 * spaceScale);

  // 6. Appreciation Message
  const msgPx = Math.round(30 * (tpl.messageSize / 100));
  ctx.direction = 'ltr';
  ctx.textAlign = tpl.textAlign;
  ctx.fillStyle = tpl.bodyTextColor;
  ctx.font = `400 ${msgPx}px ${fontStack}`;
  const msgLines = wrapLines(ctx, tpl.appreciationMessage, 1720);
  for (const line of msgLines.slice(0, 4)) {
    ctx.fillText(line, anchorX, cursorY);
    cursorY += Math.round(msgPx * 1.48);
  }
  cursorY += Math.round(24 * spaceScale);

  // 7. Event & Workshop Box
  if (tpl.showEventBox) {
    const eventDisplay = formatCertificateEnglishEvent(cert.eventName);
    const workshopDisplay = formatCertificateEnglishWorkshop(cert.workshopName);
    const boxWidth = 1480;
    const boxHeight = 136;
    const boxX = width / 2 - boxWidth / 2;
    const boxY = Math.min(cursorY, 1085);

    ctx.fillStyle = isLightBg ? 'rgba(255, 255, 255, 0.85)' : 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = tpl.secondaryAccentColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 20);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = tpl.secondaryAccentColor;
    ctx.font = `700 26px ${fontStack}`;
    ctx.fillText(
      eventDisplay === 'techvibe' ? 'techvibe' : eventDisplay,
      width / 2,
      boxY + 50,
      boxWidth - 80
    );

    ctx.fillStyle = tpl.primaryAccentColor;
    ctx.font = `700 32px ${fontStack}`;
    const workshopLine = /^All\s+\d+/i.test(workshopDisplay)
      ? workshopDisplay
      : `Workshop: ${workshopDisplay}`;
    ctx.fillText(workshopLine, width / 2, boxY + 100, boxWidth - 80);
    cursorY = boxY + boxHeight + Math.round(48 * spaceScale);
  } else {
    cursorY += Math.round(24 * spaceScale);
  }

  // Meta Line
  const formattedDate = new Date(cert.issuedAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = isLightBg ? '#475569' : '#94a3b8';
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillText(
    `Issued: ${formattedDate}   |   Certificate ID: ${cert.certificateCode}   |   Evaluation Score: ${cert.achievedScore} / ${cert.maxScore}`,
    width / 2,
    Math.min(Math.max(cursorY, 1185), 1265)
  );

  // 8. Official 3-Column Horizontal Signature Row
  // LEFT: Salma Emad (GENERAL SECRETARY) | CENTER (Emphasized): Celia Ahmed (LEADER) | RIGHT: Omar Mohamed (CO-LEADER)
  const sigs = resolveCertificateSignatories(tpl.signatories);
  const sigXPositions = [width * 0.22, width * 0.5, width * 0.78];
  const sigScale = tpl.signatureSize / 100;
  const sigBaseY = 1400;

  for (let i = 0; i < 3; i++) {
    const sx = sigXPositions[i];
    const sig = sigs[i];
    const isCenterLeader = sig.position === 'center' || i === 1;
    const emphMul = isCenterLeader ? 1.15 : 1;
    const syOffset = isCenterLeader ? -14 : 0;

    // Script signature accent
    ctx.fillStyle = isLightBg ? tpl.primaryAccentColor : tpl.titleColor;
    ctx.font = `italic 600 ${Math.round(38 * sigScale * emphMul)}px Georgia, "Times New Roman", serif`;
    ctx.fillText(sig.name, sx, sigBaseY + syOffset);

    // Signature rule line
    ctx.strokeStyle = tpl.primaryAccentColor;
    ctx.lineWidth = isCenterLeader ? 3 : 2;
    const lineHalf = isCenterLeader ? 235 : 200;
    ctx.beginPath();
    ctx.moveTo(sx - lineHalf, sigBaseY + 26);
    ctx.lineTo(sx + lineHalf, sigBaseY + 26);
    ctx.stroke();

    // Printed Name
    ctx.fillStyle = tpl.studentNameColor;
    ctx.font = `700 ${Math.round(28 * sigScale * emphMul)}px ${fontStack}`;
    ctx.fillText(sig.name, sx, sigBaseY + 72);

    // Job Title (Always Displayed)
    ctx.fillStyle = isCenterLeader ? tpl.primaryAccentColor : tpl.secondaryAccentColor;
    ctx.font = `700 ${Math.round(22 * sigScale)}px ${fontStack}`;
    ctx.fillText(sig.role.toUpperCase(), sx, sigBaseY + 108);
  }

  // Footer Verification Line
  ctx.fillStyle = isLightBg ? '#64748b' : '#64748b';
  ctx.font = `500 18px ${fontStack}`;
  ctx.fillText(
    `Official Certificate Issued by ${tpl.teamName} Educational Technology Platform`,
    width / 2,
    1595
  );

  return canvas;
}

export async function downloadCertificateAsPNG(cert: StudentCertificate): Promise<void> {
  const canvas = await renderCertificateCanvas(cert);
  const url = canvas.toDataURL('image/png', 1.0);
  const a = document.createElement('a');
  const safeName = cert.studentName.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40);
  a.href = url;
  a.download = `techvibe_Certificate_${safeName}_${cert.certificateCode}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Generates a single-page landscape A4 PDF 1.4 directly from the high-DPI JPEG
 * image of the Certificate Canvas (no popups, crisp Arabic/English text shaping).
 */
export async function downloadCertificateAsPDF(cert: StudentCertificate): Promise<void> {
  const canvas = await renderCertificateCanvas(cert);
  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.95);
  const base64 = jpegDataUrl.split(',')[1];
  const binStr = atob(base64);
  const imgBytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    imgBytes[i] = binStr.charCodeAt(i);
  }

  const pageW = 841.89;
  const pageH = 595.28;
  const imgW = canvas.width;
  const imgH = canvas.height;

  const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
  const encoder = new TextEncoder();

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    cursor += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    cursor += b.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  offsets.push(cursor);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets.push(cursor);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  offsets.push(cursor);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>\nendobj\n`
  );

  offsets.push(cursor);
  pushStr(
    `4 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
  );

  offsets.push(cursor);
  pushStr(
    `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`
  );
  pushBytes(imgBytes);
  pushStr('\nendstream\nendobj\n');

  const xrefOffset = cursor;
  pushStr(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  for (const off of offsets) {
    pushStr(`${String(off).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const blob = new Blob(chunks as BlobPart[], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = cert.studentName.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40);
  a.href = url;
  a.download = `techvibe_Certificate_${safeName}_${cert.certificateCode}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
