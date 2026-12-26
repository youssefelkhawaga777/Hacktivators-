import { GroupColorTheme, ScheduleGroup } from '../types';

export interface GroupThemeTokens {
  badge: string;
  badgeSolid: string;
  cardBorder: string;
  cardGlow: string;
  text: string;
  subText: string;
  bgSoft: string;
  hex: string;
  dot: string;
}

export const GROUP_COLOR_ORDER: GroupColorTheme[] = [
  'amber',
  'purple',
  'emerald',
  'cyan',
  'rose',
  'blue',
  'indigo',
  'teal',
];

const THEME_MAP: Record<GroupColorTheme, GroupThemeTokens> = {
  amber: {
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    badgeSolid: 'bg-amber-500 text-slate-950 border-amber-400',
    cardBorder: 'border-amber-500/30',
    cardGlow: 'shadow-[0_0_25px_rgba(245,158,11,0.12)]',
    text: 'text-amber-400',
    subText: 'text-amber-300/80',
    bgSoft: 'bg-amber-500/10',
    hex: '#f59e0b',
    dot: 'bg-amber-400',
  },
  purple: {
    badge: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
    badgeSolid: 'bg-purple-500 text-white border-purple-400',
    cardBorder: 'border-purple-500/30',
    cardGlow: 'shadow-[0_0_25px_rgba(168,85,247,0.12)]',
    text: 'text-purple-400',
    subText: 'text-purple-300/80',
    bgSoft: 'bg-purple-500/10',
    hex: '#a855f7',
    dot: 'bg-purple-400',
  },
  emerald: {
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    badgeSolid: 'bg-emerald-500 text-slate-950 border-emerald-400',
    cardBorder: 'border-emerald-500/30',
    cardGlow: 'shadow-[0_0_25px_rgba(16,185,129,0.12)]',
    text: 'text-emerald-400',
    subText: 'text-emerald-300/80',
    bgSoft: 'bg-emerald-500/10',
    hex: '#10b981',
    dot: 'bg-emerald-400',
  },
  cyan: {
    badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    badgeSolid: 'bg-cyan-500 text-slate-950 border-cyan-400',
    cardBorder: 'border-cyan-500/30',
    cardGlow: 'shadow-[0_0_25px_rgba(6,182,212,0.12)]',
    text: 'text-cyan-400',
    subText: 'text-cyan-300/80',
    bgSoft: 'bg-cyan-500/10',
    hex: '#06b6d4',
    dot: 'bg-cyan-400',
  },
  rose: {
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    badgeSolid: 'bg-rose-500 text-white border-rose-400',
    cardBorder: 'border-rose-500/30',
    cardGlow: 'shadow-[0_0_25px_rgba(244,63,94,0.12)]',
    text: 'text-rose-400',
    subText: 'text-rose-300/80',
    bgSoft: 'bg-rose-500/10',
    hex: '#f43f5e',
    dot: 'bg-rose-400',
  },
  blue: {
    badge: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    badgeSolid: 'bg-blue-500 text-white border-blue-400',
    cardBorder: 'border-blue-500/30',
    cardGlow: 'shadow-[0_0_25px_rgba(59,130,246,0.12)]',
    text: 'text-blue-400',
    subText: 'text-blue-300/80',
    bgSoft: 'bg-blue-500/10',
    hex: '#3b82f6',
    dot: 'bg-blue-400',
  },
  indigo: {
    badge: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    badgeSolid: 'bg-indigo-500 text-white border-indigo-400',
    cardBorder: 'border-indigo-500/30',
    cardGlow: 'shadow-[0_0_25px_rgba(99,102,241,0.12)]',
    text: 'text-indigo-400',
    subText: 'text-indigo-300/80',
    bgSoft: 'bg-indigo-500/10',
    hex: '#6366f1',
    dot: 'bg-indigo-400',
  },
  teal: {
    badge: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
    badgeSolid: 'bg-teal-500 text-slate-950 border-teal-400',
    cardBorder: 'border-teal-500/30',
    cardGlow: 'shadow-[0_0_25px_rgba(20,184,166,0.12)]',
    text: 'text-teal-400',
    subText: 'text-teal-300/80',
    bgSoft: 'bg-teal-500/10',
    hex: '#14b8a6',
    dot: 'bg-teal-400',
  },
};

export function pickColorForIndex(index: number): GroupColorTheme {
  return GROUP_COLOR_ORDER[Math.abs(index) % GROUP_COLOR_ORDER.length];
}

export function getGroupThemeClasses(
  groupIdOrColor?: string,
  groups?: ScheduleGroup[]
): GroupThemeTokens {
  if (groupIdOrColor && groupIdOrColor in THEME_MAP) {
    return THEME_MAP[groupIdOrColor as GroupColorTheme];
  }

  if (groups && groupIdOrColor) {
    const found = groups.find(
      (g) => g.id.toLowerCase() === groupIdOrColor.toLowerCase() || g.name.toLowerCase() === groupIdOrColor.toLowerCase()
    );
    if (found && found.color in THEME_MAP) {
      return THEME_MAP[found.color];
    }
  }

  const key = (groupIdOrColor || '').trim().toUpperCase();
  if (key === 'A') return THEME_MAP.amber;
  if (key === 'B') return THEME_MAP.purple;
  if (key === 'C') return THEME_MAP.emerald;
  if (key === 'D') return THEME_MAP.cyan;
  if (key === 'E') return THEME_MAP.rose;
  if (key === 'F') return THEME_MAP.blue;

  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = key.charCodeAt(i) + ((hash << 5) - hash);
  }
  return THEME_MAP[pickColorForIndex(hash)];
}

const AR_GROUP_MAP: Record<string, string> = {
  A: 'أ',
  B: 'ب',
  C: 'ج',
  D: 'د',
  E: 'هـ',
  F: 'و',
  G: 'ز',
  H: 'ح',
  I: 'ط',
  J: 'ي',
  K: 'ك',
  L: 'ل',
  M: 'م',
  N: 'ن',
};

export function getLocalizedGroupToken(rawName: string, lang: 'ar' | 'en'): string {
  const clean = (rawName || '').trim().replace(/^(group|مجموعة|المجموعة)\s+/i, '').trim();
  if (lang === 'ar') {
    const upper = clean.toUpperCase();
    if (AR_GROUP_MAP[upper]) return AR_GROUP_MAP[upper];
    if (/^G(\d+)$/i.test(clean)) return clean.replace(/^G/i, '');
    const arabicOnly = clean
      .replace(/[A-Za-z]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return arabicOnly || clean;
  }
  const reverseMap: Record<string, string> = {
    'أ': 'A',
    'ب': 'B',
    'ج': 'C',
    'د': 'D',
    'هـ': 'E',
    'و': 'F',
  };
  if (reverseMap[clean]) return reverseMap[clean];
  const enOnly = clean
    .replace(/[\u0600-\u06FF]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return enOnly || clean;
}

export function getGroupDisplayName(
  groupId: string,
  groups: ScheduleGroup[],
  lang: 'ar' | 'en'
): string {
  const found = groups.find(
    (g) => g.id.toLowerCase() === groupId.toLowerCase() || g.name.toLowerCase() === groupId.toLowerCase()
  );
  const label = found ? found.name : groupId;
  const token = getLocalizedGroupToken(label, lang);
  return lang === 'ar' ? `المجموعة ${token}` : `Group ${token}`;
}

export function generateDefaultGroupLetter(index: number): string {
  if (index < 26) {
    return String.fromCharCode(65 + index);
  }
  return `G${index + 1}`;
}
