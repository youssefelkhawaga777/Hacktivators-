import { Language } from '../types';

export function formatTime12h(time24: string, lang: Language = 'en'): string {
  const clean = (time24 || '').trim();
  const match = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return clean;
  const hourNum = Number(match[1]);
  const minutes = match[2];
  if (Number.isNaN(hourNum) || hourNum < 0 || hourNum > 23) return clean;
  const period =
    lang === 'ar'
      ? hourNum >= 12
        ? 'م'
        : 'ص'
      : hourNum >= 12
      ? 'PM'
      : 'AM';
  const hour12 = hourNum % 12 === 0 ? 12 : hourNum % 12;
  return `${hour12}:${minutes} ${period}`;
}

export function formatTimeRange(
  startTime: string,
  endTime: string,
  lang: Language = 'en'
): string {
  return `${formatTime12h(startTime, lang)} – ${formatTime12h(endTime, lang)}`;
}
