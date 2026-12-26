import { SecondStageInterviewSchedule } from '../types';

export interface CountryCallingOption {
  code: string;
  labelEn: string;
  labelAr: string;
}

export const COUNTRY_CALLING_CODES: CountryCallingOption[] = [
  { code: '+20', labelEn: 'Egypt (+20)', labelAr: 'مصر (+20)' },
  { code: '+966', labelEn: 'Saudi Arabia (+966)', labelAr: 'السعودية (+966)' },
  { code: '+971', labelEn: 'UAE (+971)', labelAr: 'الإمارات (+971)' },
  { code: '+965', labelEn: 'Kuwait (+965)', labelAr: 'الكويت (+965)' },
  { code: '+974', labelEn: 'Qatar (+974)', labelAr: 'قطر (+974)' },
  { code: '+962', labelEn: 'Jordan (+962)', labelAr: 'الأردن (+962)' },
  { code: '+968', labelEn: 'Oman (+968)', labelAr: 'عُمان (+968)' },
  { code: '+973', labelEn: 'Bahrain (+973)', labelAr: 'البحرين (+973)' },
  { code: '+964', labelEn: 'Iraq (+964)', labelAr: 'العراق (+964)' },
  { code: '+961', labelEn: 'Lebanon (+961)', labelAr: 'لبنان (+961)' },
  { code: '+212', labelEn: 'Morocco (+212)', labelAr: 'المغرب (+212)' },
  { code: '+216', labelEn: 'Tunisia (+216)', labelAr: 'تونس (+216)' },
  { code: '+213', labelEn: 'Algeria (+213)', labelAr: 'الجزائر (+213)' },
  { code: '+1', labelEn: 'US / Canada (+1)', labelAr: 'أمريكا / كندا (+1)' },
  { code: '+44', labelEn: 'UK (+44)', labelAr: 'المملكة المتحدة (+44)' },
  { code: '+49', labelEn: 'Germany (+49)', labelAr: 'ألمانيا (+49)' },
];

const KNOWN_CODES_DESC = [...COUNTRY_CALLING_CODES]
  .map((c) => c.code)
  .sort((a, b) => b.length - a.length);

export function splitPhoneNumber(
  rawPhone: string,
  preferredCountryCode?: string | null
): { countryCode: string; nationalNumber: string } {
  const cleaned = String(rawPhone || '').trim().replace(/[^\d+]/g, '');
  let normalized = cleaned;
  if (normalized.startsWith('00')) {
    normalized = `+${normalized.slice(2)}`;
  }

  if (preferredCountryCode && /^\+\d{1,4}$/.test(preferredCountryCode.trim())) {
    const pref = preferredCountryCode.trim();
    if (normalized.startsWith(pref)) {
      return { countryCode: pref, nationalNumber: normalized.slice(pref.length) };
    }
  }

  if (normalized.startsWith('+')) {
    for (const code of KNOWN_CODES_DESC) {
      if (normalized.startsWith(code)) {
        return { countryCode: code, nationalNumber: normalized.slice(code.length) };
      }
    }
    const generic = normalized.match(/^(\+\d{1,3})(\d{6,13})$/);
    if (generic) {
      return { countryCode: generic[1], nationalNumber: generic[2] };
    }
  }

  const digits = normalized.replace(/\D/g, '');
  if (digits.startsWith('20') && digits.length >= 11) {
    return { countryCode: '+20', nationalNumber: digits.slice(2) };
  }
  if (digits.startsWith('0')) {
    return { countryCode: '+20', nationalNumber: digits.slice(1) };
  }
  return { countryCode: preferredCountryCode || '+20', nationalNumber: digits };
}

export function buildValidatedWhatsappPhone(
  countryCodeRaw: string,
  nationalNumberRaw: string
): {
  valid: boolean;
  e164: string;
  waDigits: string;
  errorAr?: string;
  errorEn?: string;
} {
  const ccDigits = String(countryCodeRaw || '').replace(/\D/g, '');
  if (!ccDigits || ccDigits.length > 4 || ccDigits.startsWith('0')) {
    return {
      valid: false,
      e164: '',
      waDigits: '',
      errorAr: 'كود الدولة غير صحيح (مثال: +20).',
      errorEn: 'Invalid country calling code (e.g. +20).',
    };
  }

  const rawNumTrimmed = String(nationalNumberRaw || '').trim();
  let subDigits = rawNumTrimmed.replace(/\D/g, '');

  // If user pasted a full international number starting with 00 or + inside the local field
  if (rawNumTrimmed.startsWith('+') || rawNumTrimmed.startsWith('00')) {
    const stripped = rawNumTrimmed.startsWith('00')
      ? rawNumTrimmed.slice(2).replace(/\D/g, '')
      : subDigits;
    if (stripped.startsWith(ccDigits)) {
      subDigits = stripped.slice(ccDigits.length);
    } else if (/^[1-9]\d{6,14}$/.test(stripped)) {
      return {
        valid: true,
        e164: `+${stripped}`,
        waDigits: stripped,
      };
    }
  }

  // Strip national leading trunk zero (e.g. 010... -> 10...)
  if (subDigits.startsWith('0')) {
    subDigits = subDigits.replace(/^0+/, '');
  }

  const combinedDigits = `${ccDigits}${subDigits}`;
  if (!/^[1-9]\d{7,14}$/.test(combinedDigits)) {
    return {
      valid: false,
      e164: '',
      waDigits: '',
      errorAr: 'رقم الهاتف غير صالح لإرسال رسالة واتساب. تأكد من كود الدولة ورقم الهاتف.',
      errorEn: 'Phone number is invalid for WhatsApp. Check the country code and digits.',
    };
  }

  if (ccDigits === '20' && subDigits.length !== 10) {
    return {
      valid: false,
      e164: '',
      waDigits: '',
      errorAr: 'رقم الهاتف المصري بعد +20 يجب أن يتكون من 10 أرقام (مثال: 10xxxxxxxx).',
      errorEn: 'Egyptian phone number after +20 must be 10 digits (e.g. 10xxxxxxxx).',
    };
  }

  return {
    valid: true,
    e164: `+${combinedDigits}`,
    waDigits: combinedDigits,
  };
}

export function detectMeetingPlatform(url: string): 'Google Meet' | 'Zoom' | 'Meeting Link' {
  const lower = String(url || '').toLowerCase();
  if (lower.includes('meet.google.com')) return 'Google Meet';
  if (lower.includes('zoom.us') || lower.includes('zoom.com')) return 'Zoom';
  return 'Meeting Link';
}

export function formatInterviewDateArabic(day: number, month: number, year: number): string {
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const d = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    Number.isNaN(d.getTime()) ||
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return `${pad2(day)}/${pad2(month)}/${year}`;
  }
  const weekday = new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(d);
  return `${weekday} ${pad2(day)}/${pad2(month)}/${year}`;
}

export function formatInterviewTimeArabic(timeHHMM: string): string {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(timeHHMM || '').trim());
  if (!m) return String(timeHHMM || '').trim();
  const hour24 = Number(m[1]);
  const minute = m[2];
  const period = hour24 >= 12 ? 'مساءً' : 'صباحاً';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${String(hour12).padStart(2, '0')}:${minute} ${period}`;
}

export function buildSecondStageWhatsAppMessage(schedule: SecondStageInterviewSchedule): string {
  const interviewDate = formatInterviewDateArabic(schedule.day, schedule.month, schedule.year);
  const interviewTime = formatInterviewTimeArabic(schedule.time);
  const meetingLink = String(schedule.meetingUrl || '').trim();

  return [
    '🚨 عندنا ليك إعلان مهم... بس قبل ما تكمل، خد نفس عميق! 👀',
    '',
    'إحنا راجعنا طلبك، وراجعنا كل التفاصيل... وكان فيه قرار لازم تعرفه!',
    '',
    'مستعد تعرف إيه اللي حصل؟ 😈',
    '',
    'مبرووووك! 🔥🎉',
    '',
    'إنت عديت المرحلة الأولى من التقديم في Hacktivators، وتم اختيارك للانتقال للمرحلة التانية!',
    '',
    'بس استنى... متفرحش أوي، لأن اللي جاي محتاج تركيز! 👀',
    '',
    'وصلنا لمرحلة المقابلة الشخصية (Interview)، ودي فرصتنا نتعرف عليك أكتر ونشوف طريقة تفكيرك وإمكانياتك.',
    '',
    `📅 ميعاد المقابلة: ${interviewDate}`,
    '',
    `⏰ الساعة: ${interviewTime}`,
    '',
    '🔗 لينك المقابلة:',
    meetingLink,
    '',
    '⚠️ جهّز نفسك، راجع أفكارك، واتأكد إنك موجود في المعاد.',
    '',
    'المرحلة الجاية قربت... والسؤال هو: هل أنت مستعد؟ 😈🔥',
    '',
    'Hacktivators Team',
  ].join('\n');
}

export function buildWhatsAppDirectUrl(waDigits: string, message: string): string {
  return `https://wa.me/${encodeURIComponent(waDigits)}?text=${encodeURIComponent(message)}`;
}
