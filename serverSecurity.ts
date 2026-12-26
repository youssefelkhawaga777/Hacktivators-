import crypto from 'node:crypto';
import type express from 'express';

export type PlatformUserRole =
  | 'super_admin'
  | 'admin'
  | 'department_head'
  | 'team_member'
  | 'tekvory_supervisor'
  | 'teacher'
  | 'student';

export const TRUSTED_DEVICE_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000; // 90 days
export const STANDARD_SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000; // 12 hours

// ---------------------------------------------------------------------------
// Strictly 8-character random alphanumeric password generator (NO forced reset)
// ---------------------------------------------------------------------------
const ALPHANUMERIC_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function generateTempPassword8(): string {
  const bytes: string[] = [];
  for (let i = 0; i < 8; i++) {
    const idx = crypto.randomInt(0, ALPHANUMERIC_CHARS.length);
    bytes.push(ALPHANUMERIC_CHARS[idx]);
  }
  return bytes.join('');
}

// ---------------------------------------------------------------------------
// Salted scrypt Password Hashing & Constant-Time Verification
// ---------------------------------------------------------------------------
export function hashPasswordScrypt(password: string, existingSalt?: string): { hash: string; salt: string } {
  const rawSalt = existingSalt
    ? existingSalt.startsWith('scrypt:')
      ? existingSalt.slice(7)
      : existingSalt
    : crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, rawSalt, 32).toString('hex');
  return { hash, salt: `scrypt:${rawSalt}` };
}

export function verifyScryptPassword(password: string, storedHash: string, storedSalt: string): boolean {
  if (!password || !storedHash || !storedSalt) return false;
  const rawSalt = storedSalt.startsWith('scrypt:') ? storedSalt.slice(7) : storedSalt;
  const computed = crypto.scryptSync(password, rawSalt, 32).toString('hex');
  const d1 = crypto.createHash('sha256').update(computed, 'utf8').digest();
  const d2 = crypto.createHash('sha256').update(storedHash, 'utf8').digest();
  return crypto.timingSafeEqual(d1, d2);
}

// ---------------------------------------------------------------------------
// SHA-256 Token Hashing & AES-256-GCM Secret Encryption
// ---------------------------------------------------------------------------
export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function deriveAesKey(seedSecret: string): Buffer {
  return crypto.createHash('sha256').update(`hv-aes-v1:${seedSecret}`, 'utf8').digest();
}

export function encryptSecret(plaintext: string, seedSecret: string): string {
  const key = deriveAesKey(seedSecret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(ciphertext: string, seedSecret: string): string | null {
  if (!ciphertext || !ciphertext.startsWith('v1.')) return null;
  const parts = ciphertext.split('.');
  if (parts.length !== 4) return null;
  try {
    const key = deriveAesKey(seedSecret);
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const data = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Username Normalization & Collision Resolution (firstname.lastname)
// ---------------------------------------------------------------------------
export function normalizeBaseUsername(fullNameEn: string, fallbackPrefix = 'member'): string {
  const ascii = String(fullNameEn || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s._-]+/g, ' ')
    .trim();

  const words = ascii.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const first = words[0].replace(/[^a-z0-9]/g, '');
    const last = words[words.length - 1].replace(/[^a-z0-9]/g, '');
    if (first && last) return `${first}.${last}`.slice(0, 42);
  }
  if (words.length === 1) {
    const single = words[0].replace(/[^a-z0-9._-]/g, '');
    if (single.length >= 3) return single.slice(0, 42);
  }
  return `${fallbackPrefix}.${crypto.randomInt(1000, 9999)}`;
}

export function sanitizeCustomUsername(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 48);
}

export function resolveUniqueUsername(base: string, existingUsernames: Set<string>): string {
  const cleanBase = sanitizeCustomUsername(base) || `member.${crypto.randomInt(1000, 9999)}`;
  if (!existingUsernames.has(cleanBase)) return cleanBase;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${cleanBase.slice(0, 40)}${i}`;
    if (!existingUsernames.has(candidate)) return candidate;
  }
  return `${cleanBase.slice(0, 34)}.${crypto.randomInt(1000, 9999)}`;
}

// ---------------------------------------------------------------------------
// Sliding-Window Rate Limiter + Account Lockout Store
// ---------------------------------------------------------------------------
interface AttemptBucket {
  count: number;
  resetAt: number;
  lockedUntil?: number;
}

const loginBuckets = new Map<string, AttemptBucket>();
const mutationBuckets = new Map<string, AttemptBucket>();

export function getClientIp(req: express.Request): string {
  const forwarded = req.header('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function checkLoginRateLimit(key: string, maxAttempts = 8, windowMs = 15 * 60 * 1000): {
  allowed: boolean;
  retryAfterSec?: number;
} {
  const now = Date.now();
  const bucket = loginBuckets.get(key);
  if (bucket) {
    if (bucket.lockedUntil && bucket.lockedUntil > now) {
      return { allowed: false, retryAfterSec: Math.ceil((bucket.lockedUntil - now) / 1000) };
    }
    if (bucket.resetAt <= now) {
      loginBuckets.delete(key);
    } else if (bucket.count >= maxAttempts) {
      bucket.lockedUntil = now + windowMs;
      return { allowed: false, retryAfterSec: Math.ceil(windowMs / 1000) };
    }
  }
  return { allowed: true };
}

export function recordFailedLoginAttempt(key: string, windowMs = 15 * 60 * 1000, lockThreshold = 8): void {
  const now = Date.now();
  const prev = loginBuckets.get(key);
  if (!prev || prev.resetAt <= now) {
    loginBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  prev.count += 1;
  if (prev.count >= lockThreshold) {
    prev.lockedUntil = now + windowMs;
  }
}

export function clearLoginAttempts(key: string): void {
  loginBuckets.delete(key);
}

export function createRateLimitMiddleware(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const key = `${req.path}:${getClientIp(req)}`;
    const prev = mutationBuckets.get(key);
    if (!prev || prev.resetAt <= now) {
      mutationBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (prev.count >= maxRequests) {
      const retryAfter = Math.max(1, Math.ceil((prev.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        success: false,
        error: 'RATE_LIMITED',
        retryAfterSec: retryAfter,
      });
    }
    prev.count += 1;
    return next();
  };
}

// ---------------------------------------------------------------------------
// Audit Log Record Builder
// ---------------------------------------------------------------------------
export interface AuditLogInput {
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  before?: Record<string, any> | null;
  after?: Record<string, any> | null;
}

export function buildAuditLogDoc(input: AuditLogInput): { id: string; doc: Record<string, any> } {
  const id = `audit_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  return {
    id,
    doc: {
      id,
      actorId: String(input.actorId || 'system').slice(0, 80),
      actorName: String(input.actorName || 'System').slice(0, 120),
      actorRole: String(input.actorRole || 'admin').slice(0, 40),
      action: String(input.action || 'unknown').slice(0, 100),
      targetType: String(input.targetType || 'system').slice(0, 60),
      targetId: String(input.targetId || '').slice(0, 100),
      summary: String(input.summary || '').slice(0, 400),
      beforeJson: input.before ? JSON.stringify(input.before).slice(0, 1500) : null,
      afterJson: input.after ? JSON.stringify(input.after).slice(0, 1500) : null,
      createdAt: new Date().toISOString(),
    },
  };
}
