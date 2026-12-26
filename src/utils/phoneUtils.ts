import { Language } from '../types';

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/**
 * Converts Arabic-Indic / Persian numerals to ASCII digits 0-9.
 */
export function toAsciiDigits(input: string): string {
  return String(input || '').replace(/[٠-٩۰-۹]/g, (ch) => {
    const idxAr = ARABIC_INDIC_DIGITS.indexOf(ch);
    if (idxAr !== -1) return String(idxAr);
    const idxFa = EASTERN_ARABIC_DIGITS.indexOf(ch);
    if (idxFa !== -1) return String(idxFa);
    return ch;
  });
}

/**
 * Normalizes a phone number string to ITU-T E.164 format (+[country][number]).
 * - Supports full international numbers (+44..., +1..., +966..., 00...)
 * - Automatically converts Egyptian local numbers (010/011/012/015...) to +201...
 * - Returns '' when input is empty or whitespace.
 */
export function normalizeE164Phone(raw: string | undefined | null): string {
  const ascii = toAsciiDigits(raw || '').trim();
  if (!ascii) return '';

  // Remove common visual separators
  let cleaned = ascii.replace(/[\s\-().\u200E\u200F\u202A-\u202E]/g, '');
  if (!cleaned) return '';

  // Convert '00' international dialing prefix to '+'
  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2);
  }

  // Strip any unexpected characters other than digits and leading '+'
  if (cleaned.startsWith('+')) {
    cleaned = '+' + cleaned.slice(1).replace(/\D/g, '');
  } else {
    cleaned = cleaned.replace(/\D/g, '');
  }

  // Fix common accidental leading '0' after +20 on Egyptian mobile numbers (+20010... -> +2010...)
  if (/^\+2001[0125]\d{8}$/.test(cleaned)) {
    cleaned = '+20' + cleaned.slice(4);
  }

  // Egyptian national mobile convenience: 01[0125]XXXXXXXX -> +201[0125]XXXXXXXX
  if (/^01[0125]\d{8}$/.test(cleaned)) {
    return '+20' + cleaned.slice(1);
  }

  // Egyptian without '+' convenience: 201[0125]XXXXXXXX -> +201[0125]XXXXXXXX
  if (/^201[0125]\d{8}$/.test(cleaned)) {
    return '+' + cleaned;
  }

  return cleaned;
}

/**
 * Validates that a phone string normalizes to valid E.164 format:
 * '+' followed by country code (1-9) and total 7 to 15 digits.
 */
export function isValidE164Phone(raw: string | undefined | null): boolean {
  const normalized = normalizeE164Phone(raw);
  if (!normalized) return false;
  if (!/^\+[1-9]\d{6,14}$/.test(normalized)) return false;

  // Enforce standard length for Egyptian mobile prefix (+201X must be 12 digits total after +)
  if (normalized.startsWith('+201') && !/^\+201[0125]\d{8}$/.test(normalized)) {
    return false;
  }

  return true;
}

/**
 * Returns all equivalent stored variants for Firestore lookups & duplicate detection
 * so both legacy local Egyptian records (010...) and new E.164 records (+2010...) match.
 */
export function getPhoneLookupVariants(raw: string | undefined | null): string[] {
  const trimmed = toAsciiDigits(raw || '').trim();
  const normalized = normalizeE164Phone(trimmed);
  const compactRaw = trimmed.replace(/[\s\-().\u200E\u200F\u202A-\u202E]/g, '');

  const variants = new Set<string>();
  if (normalized) variants.add(normalized);
  if (compactRaw) variants.add(compactRaw);

  if (normalized.startsWith('+201') && normalized.length === 13) {
    // +201012345678 -> 01012345678 and 201012345678
    variants.add('0' + normalized.slice(3));
    variants.add(normalized.slice(1));
  }
  if (normalized.startsWith('+')) {
    variants.add('00' + normalized.slice(1));
  }

  return Array.from(variants).filter(Boolean).slice(0, 10);
}

export function phonesMatch(a: string | undefined | null, b: string | undefined | null): boolean {
  const na = normalizeE164Phone(a);
  const nb = normalizeE164Phone(b);
  if (!na || !nb) return false;
  return na === nb;
}

export function formatPhoneForDisplay(phone: string | undefined | null, lang: Language): string {
  const clean = (phone || '').trim();
  if (!clean) {
    return lang === 'ar' ? 'غير متوفر' : 'Not provided';
  }
  return clean;
}

/**
 * Removes top-level properties whose value is strictly `undefined`
 * while preserving `null`, booleans, empty strings, and Firestore FieldValue sentinels (e.g. deleteField()).
 */
export function stripUndefined<T extends Record<string, any>>(obj: T): Record<string, any> {
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      clean[k] = v;
    }
  }
  return clean;
}
