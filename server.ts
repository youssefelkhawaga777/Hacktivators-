import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  DEFAULT_EVALUATION_QUESTIONS,
  sanitizeEvaluationQuestions,
  sanitizeHttpUrl,
  zonedDateTimeToUtcMs,
} from './serverUtils.ts';
import { registerPlatformRoutes } from './serverPlatformRoutes.ts';
import {
  buildAuditLogDoc,
  checkLoginRateLimit,
  clearLoginAttempts,
  createRateLimitMiddleware,
  getClientIp,
  recordFailedLoginAttempt,
} from './serverSecurity.ts';
import {
  StaffActor,
  createUserSessionResolver,
  registerAuthRoutes,
} from './serverAuthRoutes.ts';
import { registerTeamRoutes } from './serverTeamRoutes.ts';
import { registerTekvoryRoutes } from './serverTekvoryRoutes.ts';
import { registerPushRoutes } from './serverPushRoutes.ts';
import { registerSeoRoutes } from './serverSeoRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = fs.existsSync(path.join(__dirname, 'firebase-applet-config.json'))
  ? __dirname
  : path.resolve(__dirname, '..');

const firebaseConfigPath = path.join(ROOT_DIR, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'));

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const BOOTSTRAP_SALT = 'hv_sec_9a7b2c5d';
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

const studentUpdateBus = new EventEmitter();
studentUpdateBus.setMaxListeners(1000);

// ---------------------------------------------------------------------------
// Phone & Normalization Helpers (Matches src/utils/phoneUtils.ts)
// ---------------------------------------------------------------------------
const ARABIC_INDIC_DIGITS: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

function toAsciiDigits(input: string): string {
  return String(input || '').replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_DIGITS[ch] ?? ch);
}

function normalizeE164Phone(rawInput: string): string {
  let cleaned = toAsciiDigits(rawInput || '').trim();
  if (!cleaned) return '';
  cleaned = cleaned.replace(/[\s\-().\u200E\u200F\u202A-\u202E]/g, '');

  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2);
  }
  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1).replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('200') && digits.length === 13 && digits[3] === '1') {
      return '+20' + digits.slice(3);
    }
    return '+' + digits;
  }

  const digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';
  if (/^01[0125]\d{8}$/.test(digits)) return '+2' + digits;
  if (/^1[0125]\d{8}$/.test(digits)) return '+20' + digits;
  if (/^201[0125]\d{8}$/.test(digits)) return '+' + digits;
  if (/^2001[0125]\d{8}$/.test(digits)) return '+20' + digits.slice(3);
  if (/^05\d{8}$/.test(digits)) return '+966' + digits.slice(1);
  if (digits.length >= 7 && digits.length <= 15 && !digits.startsWith('0')) {
    return '+' + digits;
  }
  return digits;
}

function isValidE164Phone(normalized: string): boolean {
  return /^\+[1-9]\d{6,14}$/.test((normalized || '').trim());
}

function getPhoneLookupVariants(input: string): string[] {
  const ascii = toAsciiDigits(input || '').trim();
  const normalized = normalizeE164Phone(ascii);
  const variants = new Set<string>();
  if (ascii) variants.add(ascii);
  if (normalized) variants.add(normalized);
  if (normalized.startsWith('+201') && normalized.length === 13) {
    variants.add('0' + normalized.slice(3));
    variants.add(normalized.slice(1));
  } else if (normalized.startsWith('+')) {
    variants.add(normalized.slice(1));
  }
  return Array.from(variants).filter(Boolean);
}

function phonesMatch(storedPhone: string | undefined | null, queryPhone: string | undefined | null): boolean {
  const a = (storedPhone || '').trim();
  const b = (queryPhone || '').trim();
  if (!a || !b) return false;
  if (a === b) return true;
  const normA = normalizeE164Phone(a);
  const normB = normalizeE164Phone(b);
  if (normA && normB && normA === normB) return true;
  const digitsA = toAsciiDigits(a).replace(/\D/g, '');
  const digitsB = toAsciiDigits(b).replace(/\D/g, '');
  return Boolean(digitsA && digitsB && digitsA === digitsB);
}

// ---------------------------------------------------------------------------
// Firestore REST Helpers
// ---------------------------------------------------------------------------
function getFirestoreBase() {
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const apiKey = firebaseConfig.apiKey;
  const basePath = `projects/${projectId}/databases/${databaseId}/documents`;
  return { projectId, databaseId, apiKey, basePath };
}

function toFsValue(val: any): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFsValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function toFsFields(obj: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toFsValue(v);
  }
  return fields;
}

function fromFsValue(v: any): any {
  if (!v || typeof v !== 'object') return undefined;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return String(v.stringValue);
  if ('timestampValue' in v) return String(v.timestampValue);
  if ('arrayValue' in v) {
    return Array.isArray(v.arrayValue?.values) ? v.arrayValue.values.map(fromFsValue) : [];
  }
  if ('mapValue' in v) {
    const out: Record<string, any> = {};
    const fields = v.mapValue?.fields || {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = fromFsValue(fv);
    }
    return out;
  }
  return undefined;
}

function fromFsDoc(docJson: any): Record<string, any> | null {
  if (!docJson || !docJson.fields) return null;
  const out: Record<string, any> = {};
  for (const [k, fv] of Object.entries(docJson.fields)) {
    out[k] = fromFsValue(fv);
  }
  if (docJson.name && !out.id) {
    out.id = String(docJson.name).split('/').pop();
  }
  return out;
}

async function fetchFsDoc(docRelPath: string): Promise<Record<string, any> | null> {
  const { apiKey, basePath } = getFirestoreBase();
  const url = `https://firestore.googleapis.com/v1/${basePath}/${docRelPath}?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const json = await res.json();
  return fromFsDoc(json);
}

async function listFsCollection(collectionId: string): Promise<Record<string, any>[]> {
  const { apiKey, basePath } = getFirestoreBase();
  const url = `https://firestore.googleapis.com/v1/${basePath}:runQuery?key=${encodeURIComponent(apiKey)}`;
  const results: Record<string, any>[] = [];
  const pageSize = 300;
  let offset = 0;

  while (true) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          limit: pageSize,
          offset,
        },
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Firestore runQuery failed for ${collectionId} (${res.status}): ${errBody}`);
    }

    const rows = (await res.json()) as Array<{ document?: any }>;
    if (!Array.isArray(rows) || rows.length === 0) break;

    let docsInBatch = 0;
    for (const row of rows) {
      if (row && row.document) {
        docsInBatch++;
        const parsed = fromFsDoc(row.document);
        if (parsed) {
          parsed._docName = row.document.name;
          results.push(parsed);
        }
      }
    }

    if (docsInBatch < pageSize) break;
    offset += pageSize;
  }

  return results;
}

async function commitWithAdminReceipt(
  writes: any[],
  proofHash: string,
  authHeader?: string
): Promise<{ ok: boolean; error?: string }> {
  const { apiKey, basePath } = getFirestoreBase();
  const commitUrl = `https://firestore.googleapis.com/v1/${basePath}:commit?key=${encodeURIComponent(apiKey)}`;
  const updatedAt = new Date().toISOString();

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authHeader && authHeader.startsWith('Bearer ')) {
    headers['Authorization'] = authHeader;
  }

  for (let i = 0; i < writes.length; i += 350) {
    const chunk = writes.slice(i, i + 350);
    const body = {
      writes: [
        ...chunk,
        {
          update: {
            name: `${basePath}/adminSettings/adminWriteReceipt`,
            fields: {
              proofHash: { stringValue: proofHash },
              updatedAt: { stringValue: updatedAt },
            },
          },
          updateTransforms: [
            {
              fieldPath: 'writeTime',
              setToServerValue: 'REQUEST_TIME',
            },
          ],
        },
      ],
    };

    const res = await fetch(commitUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text();
      return { ok: false, error: errText || `Firestore commit failed (${res.status})` };
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Security, Salted Password Hashing, & Server-Signed HMAC Tokens
// ---------------------------------------------------------------------------
function sha256WithSalt(text: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${text}:${salt}`).digest('hex');
}

function hashPasswordScrypt(password: string, rawSalt: string): string {
  return crypto.scryptSync(password, rawSalt, 32).toString('hex');
}

function constantTimeEqualStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(String(a), 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(String(b), 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function generateSalt(): string {
  return crypto.randomBytes(16).toString('hex');
}

async function ensureAdminSecurityConfig(allowCreateIfMissing = true): Promise<{ passwordHash: string; salt: string } | null> {
  const existing = await fetchFsDoc('adminSettings/security');
  if (existing?.passwordHash && existing?.salt) {
    return { passwordHash: String(existing.passwordHash), salt: String(existing.salt) };
  }
  if (!allowCreateIfMissing) {
    return null;
  }

  const envAdminPass = process.env.ADMIN_PASSWORD;
  if (!envAdminPass) {
    return null;
  }

  const rawSalt = generateSalt();
  const initialSalt = `scrypt:${rawSalt}`;
  const initialHash = hashPasswordScrypt(envAdminPass, rawSalt);
  const nowIso = new Date().toISOString();
  const { apiKey, basePath } = getFirestoreBase();
  const createUrl = `https://firestore.googleapis.com/v1/${basePath}/adminSettings/security?key=${encodeURIComponent(apiKey)}`;
  await fetch(createUrl, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: toFsFields({
        passwordHash: initialHash,
        salt: initialSalt,
        updatedAt: nowIso,
      }),
    }),
  }).catch(() => null);
  return { passwordHash: initialHash, salt: initialSalt };
}

async function getServerAdminProofHash(): Promise<string | null> {
  const sec = await ensureAdminSecurityConfig();
  return sec?.passwordHash || null;
}

async function verifyAdminPasswordRaw(enteredPassword: string): Promise<{
  valid: boolean;
  proofHash?: string;
}> {
  if (!enteredPassword || typeof enteredPassword !== 'string') {
    return { valid: false };
  }

  const sec = await ensureAdminSecurityConfig();
  const envAdminPass = process.env.ADMIN_PASSWORD;
  if (envAdminPass && constantTimeEqualStrings(enteredPassword, envAdminPass)) {
    return {
      valid: true,
      proofHash: sec?.passwordHash || sha256WithSalt(envAdminPass, BOOTSTRAP_SALT),
    };
  }

  if (!sec?.passwordHash || !sec?.salt) return { valid: false };

  const computed = sec.salt.startsWith('scrypt:')
    ? hashPasswordScrypt(enteredPassword, sec.salt.slice(7))
    : sha256WithSalt(enteredPassword, sec.salt);

  if (constantTimeEqualStrings(computed, sec.passwordHash)) {
    return { valid: true, proofHash: sec.passwordHash };
  }

  return { valid: false };
}

function createSignedToken(payload: Record<string, any>, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySignedToken(token: string | undefined | null, secret: string): Record<string, any> | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const bufProvided = Buffer.from(providedSig, 'utf8');
  const bufExpected = Buffer.from(expectedSig, 'utf8');
  if (bufProvided.length !== bufExpected.length) return null;
  if (!crypto.timingSafeEqual(bufProvided, bufExpected)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function verifyFirebaseAdminIdToken(authHeader?: string): Promise<boolean> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return false;
  const apiKey = firebaseConfig.apiKey;
  if (!apiKey) return false;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return false;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data?.users?.[0];
    if (!user?.localId) return false;
    if (user.emailVerified && user.email === 'youssefelkawaga9@gmail.com') {
      return true;
    }
    const adminDoc = await fetchFsDoc(`admins/${encodeURIComponent(user.localId)}`);
    return Boolean(adminDoc && adminDoc.role === 'admin' && adminDoc.active !== false);
  } catch {
    return false;
  }
}

const resolveUserSessionToken = createUserSessionResolver({
  fetchFsDoc,
  listFsCollection,
});

async function resolveActor(req: express.Request): Promise<{
  authorized: boolean;
  actor?: StaffActor;
  proofHash?: string;
}> {
  const proofHash = await getServerAdminProofHash();
  const adminToken = req.header('x-admin-token');
  if (adminToken && proofHash) {
    const secret = `${firebaseConfig.apiKey}:admin:${proofHash}`;
    const payload = verifySignedToken(adminToken, secret);
    if (payload && payload.role === 'admin') {
      return {
        authorized: true,
        proofHash,
        actor: {
          kind: 'legacy_admin',
          userId: 'admin',
          username: 'admin',
          displayName: 'Administrator',
          role: 'super_admin',
          departmentIds: [],
          tekvoryGroupIds: [],
        },
      };
    }
  }

  const authHeader = req.header('authorization');
  if (authHeader && !authHeader.startsWith('Bearer hv_u_') && (await verifyFirebaseAdminIdToken(authHeader))) {
    return {
      authorized: true,
      proofHash: proofHash || undefined,
      actor: {
        kind: 'legacy_admin',
        userId: 'owner_google',
        username: 'owner',
        displayName: 'Owner Administrator',
        role: 'super_admin',
        departmentIds: [],
        tekvoryGroupIds: [],
      },
    };
  }

  const userRes = await resolveUserSessionToken(req);
  if (userRes.authorized && userRes.actor) {
    return {
      authorized: true,
      proofHash: proofHash || undefined,
      actor: userRes.actor,
    };
  }

  return { authorized: false };
}

async function verifyAdminRequest(req: express.Request): Promise<{
  authorized: boolean;
  proofHash?: string;
}> {
  const proofHash = await getServerAdminProofHash();
  if (!proofHash) return { authorized: false };

  const adminToken = req.header('x-admin-token');
  if (adminToken) {
    const secret = `${firebaseConfig.apiKey}:admin:${proofHash}`;
    const payload = verifySignedToken(adminToken, secret);
    if (payload && payload.role === 'admin') {
      return { authorized: true, proofHash };
    }
  }

  const authHeader = req.header('authorization');
  if (authHeader && !authHeader.startsWith('Bearer hv_u_') && (await verifyFirebaseAdminIdToken(authHeader))) {
    return { authorized: true, proofHash };
  }

  const userRes = await resolveUserSessionToken(req);
  if (
    userRes.authorized &&
    userRes.actor &&
    (userRes.actor.role === 'super_admin' || userRes.actor.role === 'admin')
  ) {
    return { authorized: true, proofHash };
  }

  return { authorized: false };
}

async function verifyTeacherRequest(req: express.Request): Promise<{
  authorized: boolean;
  instructor?: Record<string, any>;
}> {
  const teacherToken = req.header('x-teacher-token');
  if (!teacherToken) return { authorized: false };
  const proofHash = await getServerAdminProofHash();
  if (!proofHash) return { authorized: false };

  const secret = `${firebaseConfig.apiKey}:teacher:${proofHash}`;
  const payload = verifySignedToken(teacherToken, secret);
  if (!payload || payload.role !== 'teacher_portal' || !payload.instructorId) {
    return { authorized: false };
  }

  const inst = await fetchFsDoc(`instructors/${encodeURIComponent(String(payload.instructorId))}`);
  if (!inst || inst.active === false || inst.portalEnabled === false) {
    return { authorized: false };
  }
  const cleanInst = { ...inst };
  delete cleanInst._docName;
  return { authorized: true, instructor: cleanInst };
}

async function commitAdminSetting(
  docId: 'siteBranding' | 'countdownConfig',
  fields: Record<string, any>,
  proofHash: string,
  updatedAt: string,
  authHeader?: string
): Promise<{ ok: boolean; error?: string }> {
  const { basePath } = getFirestoreBase();
  return commitWithAdminReceipt(
    [
      {
        update: {
          name: `${basePath}/adminSettings/${docId}`,
          fields,
        },
      },
    ],
    proofHash,
    authHeader
  );
}

// ---------------------------------------------------------------------------
// Certificate & Schedule Domain Helpers
// ---------------------------------------------------------------------------
const CERTIFICATE_SIGNATORIES = [
  { name: 'Salma Emad', role: 'GENERAL SECRETARY', position: 'left' },
  { name: 'Celia Ahmed', role: 'LEADER', position: 'center' },
  { name: 'Omar Mohamed', role: 'CO-LEADER', position: 'right' },
];

const DEFAULT_CERTIFICATE_TEMPLATE = {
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
  signatories: CERTIFICATE_SIGNATORIES,
  version: 1,
};

function sanitizeCertificateSignatories(raw: any): Array<{
  name: string;
  role: string;
  position: 'left' | 'center' | 'right';
}> {
  if (!Array.isArray(raw) || raw.length === 0) {
    return CERTIFICATE_SIGNATORIES.map((s) => ({ ...s, position: s.position as 'left' | 'center' | 'right' }));
  }
  const positions: Array<'left' | 'center' | 'right'> = ['left', 'center', 'right'];
  return positions.map((pos, idx) => {
    const byPos = raw.find((item: any) => item?.position === pos) || raw[idx] || CERTIFICATE_SIGNATORIES[idx];
    const cleanName = String(byPos?.name || CERTIFICATE_SIGNATORIES[idx].name).trim().slice(0, 80);
    const cleanRole = String(byPos?.role || CERTIFICATE_SIGNATORIES[idx].role).trim().slice(0, 80);
    return {
      name: cleanName || CERTIFICATE_SIGNATORIES[idx].name,
      role: cleanRole || CERTIFICATE_SIGNATORIES[idx].role,
      position: pos,
    };
  });
}

function sanitizeCertificateTemplate(raw: any, base?: any) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const fallback = base && typeof base === 'object' ? base : DEFAULT_CERTIFICATE_TEMPLATE;

  const validLogoModes = new Set(['official', 'emblem', 'custom']);
  const validBgPresets = new Set(['royal-navy', 'midnight-emerald', 'obsidian-gold', 'classic-ivory']);
  const validBorders = new Set(['double-gold', 'architectural-corners', 'minimal-frame', 'ornate-cyan-gold']);
  const validFonts = new Set(['outfit', 'playfair', 'georgia', 'manrope']);
  const validAligns = new Set(['center', 'left', 'right']);

  const clampNum = (v: any, min: number, max: number, def: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
  };
  const cleanHex = (v: any, def: string) =>
    typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v.trim()) ? v.trim() : def;

  let customLogoDataUrl: string | null =
    src.customLogoDataUrl !== undefined ? src.customLogoDataUrl : fallback.customLogoDataUrl ?? null;
  let customLogoMime: string | null =
    src.customLogoMime !== undefined ? src.customLogoMime : fallback.customLogoMime ?? null;

  if (customLogoDataUrl !== null) {
    if (
      typeof customLogoDataUrl !== 'string' ||
      !/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(customLogoDataUrl) ||
      customLogoDataUrl.length > 600000
    ) {
      customLogoDataUrl = null;
      customLogoMime = null;
    }
  }

  return {
    title: String(src.title ?? fallback.title).trim().slice(0, 120) || DEFAULT_CERTIFICATE_TEMPLATE.title,
    subtitle: String(src.subtitle ?? fallback.subtitle).trim().slice(0, 140) || DEFAULT_CERTIFICATE_TEMPLATE.subtitle,
    appreciationMessage:
      String(src.appreciationMessage ?? fallback.appreciationMessage).trim().slice(0, 800) ||
      DEFAULT_CERTIFICATE_TEMPLATE.appreciationMessage,
    teamName: (() => {
      const rawTeam = String(src.teamName ?? fallback.teamName).trim().slice(0, 80);
      if (!rawTeam || /^hacktivators$/i.test(rawTeam) || rawTeam === 'هاكتيفيتورز') {
        return DEFAULT_CERTIFICATE_TEMPLATE.teamName;
      }
      return rawTeam;
    })(),
    logoMode: validLogoModes.has(src.logoMode) ? src.logoMode : fallback.logoMode || 'official',
    customLogoDataUrl,
    customLogoMime,
    showLogo: typeof src.showLogo === 'boolean' ? src.showLogo : fallback.showLogo ?? true,
    logoSize: clampNum(src.logoSize, 48, 128, fallback.logoSize ?? 80),
    backgroundPreset: validBgPresets.has(src.backgroundPreset)
      ? src.backgroundPreset
      : fallback.backgroundPreset || 'royal-navy',
    bgColorStart: cleanHex(src.bgColorStart, fallback.bgColorStart || '#070b1e'),
    bgColorEnd: cleanHex(src.bgColorEnd, fallback.bgColorEnd || '#0b1230'),
    borderStyle: validBorders.has(src.borderStyle) ? src.borderStyle : fallback.borderStyle || 'double-gold',
    primaryAccentColor: cleanHex(src.primaryAccentColor, fallback.primaryAccentColor || '#fbbf24'),
    secondaryAccentColor: cleanHex(src.secondaryAccentColor, fallback.secondaryAccentColor || '#38bdf8'),
    titleColor: cleanHex(src.titleColor, fallback.titleColor || '#fde68a'),
    studentNameColor: cleanHex(src.studentNameColor, fallback.studentNameColor || '#ffffff'),
    bodyTextColor: cleanHex(src.bodyTextColor, fallback.bodyTextColor || '#e2e8f0'),
    fontStyle: validFonts.has(src.fontStyle) ? src.fontStyle : fallback.fontStyle || 'outfit',
    titleSize: clampNum(src.titleSize, 70, 140, fallback.titleSize ?? 100),
    studentNameSize: clampNum(src.studentNameSize, 70, 140, fallback.studentNameSize ?? 100),
    messageSize: clampNum(src.messageSize, 75, 135, fallback.messageSize ?? 100),
    signatureSize: clampNum(src.signatureSize, 75, 130, fallback.signatureSize ?? 100),
    paddingScale: clampNum(src.paddingScale, 75, 130, fallback.paddingScale ?? 100),
    elementSpacing: clampNum(src.elementSpacing, 75, 135, fallback.elementSpacing ?? 100),
    textAlign: validAligns.has(src.textAlign) ? src.textAlign : fallback.textAlign || 'center',
    showEventBox: typeof src.showEventBox === 'boolean' ? src.showEventBox : fallback.showEventBox ?? true,
    signatories: sanitizeCertificateSignatories(src.signatories ?? fallback.signatories),
  };
}

const KNOWN_WORKSHOP_EN_MAP: Record<string, string> = {
  'التوعية بالأمان الرقمي': 'Digital Safety Awareness',
  'خطر التكنولوجيا والذكاء الاصطناعي': 'Technology & Artificial Intelligence Risks',
  'مهارات العروض التقديمية': 'Presentation Skills',
  'مكونات الكمبيوتر (داخل الكمبيوتر)': 'Computer Hardware (Inside the PC)',
  'مكونات الكمبيوتر': 'Computer Hardware Components',
  'البرمجة المعتمدة على البلوكات': 'Block-Based Programming',
  'مونتاج الفيديو': 'Video Editing',
  'تطوير الألعاب': 'Game Development',
};

function resolveEnglishWorkshopName(workshopName: string, workshopNameEn?: string): string {
  const explicit = (workshopNameEn || '').trim();
  if (explicit && !/[\u0600-\u06FF]/.test(explicit)) return explicit;
  const trimmed = (workshopName || '').trim();
  if (KNOWN_WORKSHOP_EN_MAP[trimmed]) return KNOWN_WORKSHOP_EN_MAP[trimmed];
  if (trimmed && !/[\u0600-\u06FF]/.test(trimmed)) return trimmed;
  return 'Technical Workshop';
}

function normalizeEventTitle(raw?: string | null): string {
  const clean = String(raw || '').trim();
  if (
    !clean ||
    clean === 'Technical Explanation Day' ||
    clean === 'Hacktivators — Technical Explanation Day' ||
    clean === 'يوم الشرح التقني'
  ) {
    return 'techvibe';
  }
  return clean;
}

function normalizeGroupAlias(val: string): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/^(group|grp|مجموعة|المجموعة)\s*[:\-]?\s*/i, '')
    .trim();
}

function buildStudentGroupKeys(studentGroup: string, groups: Record<string, any>[]): Set<string> {
  const keys = new Set<string>();
  const raw = String(studentGroup || '').trim();
  if (!raw) return keys;
  const rawLower = raw.toLowerCase();
  const rawAlias = normalizeGroupAlias(raw);
  keys.add(rawLower);
  if (rawAlias) keys.add(rawAlias);

  for (const g of groups) {
    const gId = String(g.id || '').trim();
    const gName = String(g.name || '').trim();
    const candidates = [gId.toLowerCase(), gName.toLowerCase(), normalizeGroupAlias(gId), normalizeGroupAlias(gName)].filter(Boolean);
    if (candidates.includes(rawLower) || (rawAlias && candidates.includes(rawAlias))) {
      for (const c of candidates) keys.add(c);
    }
  }
  return keys;
}

function parseEventDateAndTimeToUtcMs(
  eventDateStr: string,
  timeHHMM: string,
  _tzOffsetMinutes: number = 120
): number {
  return zonedDateTimeToUtcMs(eventDateStr, timeHHMM, 'Africa/Cairo');
}

function resolveInstructorRoleAndMatch(
  instructorName: string,
  instructorId: string | undefined,
  explicitRole: string | undefined,
  instructors: Record<string, any>[]
): { instructorId?: string; instructorRole: 'teacher' | 'young_instructor'; instructorName: string } {
  const cleanId = String(instructorId || '').trim();
  const cleanName = String(instructorName || '').trim();
  const byId = cleanId ? instructors.find((i) => String(i.id) === cleanId) : undefined;
  const normName = cleanName.toLowerCase();
  const byName =
    !byId && normName
      ? instructors.find(
          (i) =>
            String(i.name || '').trim().toLowerCase() === normName ||
            String(i.nameEn || '').trim().toLowerCase() === normName
        )
      : undefined;
  const matched = byId || byName;
  const resolvedRole: 'teacher' | 'young_instructor' =
    matched?.role === 'young_instructor' || explicitRole === 'young_instructor'
      ? 'young_instructor'
      : 'teacher';
  return {
    instructorId: matched ? String(matched.id) : cleanId || undefined,
    instructorRole: resolvedRole,
    instructorName: cleanName || String(matched?.name || ''),
  };
}

/**
 * Dynamically binds feedbackConfigs with live scheduleSessions + instructors + feedbackControl
 * so unlockTimestamp ALWAYS reflects the live scheduled START time (`startTime`) and sessionDate.
 */
function resolveLiveWorkshopConfig(
  cfg: Record<string, any>,
  sessions: Record<string, any>[],
  instructors: Record<string, any>[],
  feedbackControl: Record<string, any> | null,
  countdownDoc?: Record<string, any> | null
): Record<string, any> {
  const cleanCfg = { ...cfg };
  delete cleanCfg._docName;

  const matchedSession =
    (cleanCfg.sessionId
      ? sessions.find((s) => String(s.id) === String(cleanCfg.sessionId))
      : undefined) ||
    sessions.find(
      (s) =>
        !s.isBreak &&
        normalizeGroupAlias(String(s.groupId || '')) === normalizeGroupAlias(String(cleanCfg.groupId || '')) &&
        String(s.subject || '').trim().toLowerCase() === String(cleanCfg.workshopName || '').trim().toLowerCase()
    );

  const liveStartTime = String(matchedSession?.startTime || cleanCfg.startTime || '08:00').trim();
  const liveEndTime = String(matchedSession?.endTime || cleanCfg.endTime || '09:00').trim();
  const liveDay = String(matchedSession?.day || cleanCfg.day || 'techvibe').trim();
  const liveSessionDate = String(matchedSession?.sessionDate || cleanCfg.sessionDate || '').trim();
  const liveWorkshopName = String(matchedSession?.subject || cleanCfg.workshopName || '').trim();

  let defaultDate = new Date().toISOString().slice(0, 10);
  if (countdownDoc?.year && countdownDoc?.month && countdownDoc?.day) {
    defaultDate = `${countdownDoc.year}-${String(countdownDoc.month).padStart(2, '0')}-${String(countdownDoc.day).padStart(2, '0')}`;
  }
  const effectiveDate =
    /^\d{4}-\d{2}-\d{2}$/.test(liveSessionDate)
      ? liveSessionDate
      : String(feedbackControl?.eventDate || defaultDate).trim();

  const tzOffset =
    typeof feedbackControl?.timezoneOffsetMinutes === 'number'
      ? feedbackControl.timezoneOffsetMinutes
      : typeof countdownDoc?.timezoneOffsetMinutes === 'number'
      ? countdownDoc.timezoneOffsetMinutes
      : 120;

  // Dynamic START-TIME unlock in Africa/Cairo timezone
  const dynamicUnlockTimestamp = parseEventDateAndTimeToUtcMs(effectiveDate, liveStartTime, tzOffset);
  const liveCloseTime = String(matchedSession?.closeTime || cleanCfg.closeTime || '').trim();
  let dynamicCloseTimestamp: number | null =
    typeof cleanCfg.closeTimestamp === 'number' && Number.isFinite(cleanCfg.closeTimestamp)
      ? cleanCfg.closeTimestamp
      : null;

  if (liveCloseTime && /^\d{1,2}:\d{2}$/.test(liveCloseTime)) {
    dynamicCloseTimestamp = parseEventDateAndTimeToUtcMs(effectiveDate, liveCloseTime, tzOffset);
    if (dynamicCloseTimestamp <= dynamicUnlockTimestamp) {
      dynamicCloseTimestamp += 24 * 60 * 60 * 1000;
    }
  } else if (feedbackControl?.requireClosingDeadline && liveEndTime && /^\d{1,2}:\d{2}$/.test(liveEndTime)) {
    dynamicCloseTimestamp = parseEventDateAndTimeToUtcMs(effectiveDate, liveEndTime, tzOffset);
    if (dynamicCloseTimestamp <= dynamicUnlockTimestamp) {
      dynamicCloseTimestamp += 24 * 60 * 60 * 1000;
    }
  }

  const instInfo = resolveInstructorRoleAndMatch(
    String(matchedSession?.instructor || cleanCfg.instructor || ''),
    String(matchedSession?.instructorId || cleanCfg.instructorId || ''),
    String(matchedSession?.instructorRole || cleanCfg.instructorRole || ''),
    instructors
  );

  const out: Record<string, any> = {
    ...cleanCfg,
    workshopName: liveWorkshopName,
    day: liveDay,
    sessionDate: liveSessionDate || undefined,
    startTime: liveStartTime,
    endTime: liveEndTime,
    closeTime: liveCloseTime || undefined,
    closeTimestamp: dynamicCloseTimestamp,
    instructor: instInfo.instructorName,
    instructorId: instInfo.instructorId,
    instructorRole: instInfo.instructorRole,
    unlockTimestamp: dynamicUnlockTimestamp,
  };
  if (!out.closeTime) delete out.closeTime;
  return out;
}

function resolveRequiredConfigsForStudent(
  allConfigs: Record<string, any>[],
  groups: Record<string, any>[],
  studentGroup: string,
  eventCycleId: string
): Record<string, any>[] {
  const groupKeys = buildStudentGroupKeys(studentGroup, groups);
  if (groupKeys.size === 0) return [];

  const matched = allConfigs
    .filter((cfg) => {
      if (cfg.enabled === false) return false;
      const cfgCycle = String(cfg.eventCycleId || '').trim();
      if (eventCycleId && cfgCycle && cfgCycle !== eventCycleId) return false;
      const cfgGroupRaw = String(cfg.groupId || '').trim().toLowerCase();
      const cfgGroupAlias = normalizeGroupAlias(cfgGroupRaw);
      return groupKeys.has(cfgGroupRaw) || (cfgGroupAlias && groupKeys.has(cfgGroupAlias));
    })
    .sort(
      (a, b) =>
        Number(a.periodOrder || 1) - Number(b.periodOrder || 1) ||
        String(a.startTime || '').localeCompare(String(b.startTime || '')) ||
        String(a.id || '').localeCompare(String(b.id || ''))
    );

  const deduped: Record<string, any>[] = [];
  const seenKeys = new Set<string>();
  for (const cfg of matched) {
    const sessionKey = String(cfg.sessionId || '').trim();
    const semanticKey = sessionKey
      ? `sess:${sessionKey}`
      : `ws:${String(cfg.workshopName || '').trim().toLowerCase()}|${String(cfg.day || '').trim().toLowerCase()}|${String(cfg.startTime || '').trim()}`;
    if (seenKeys.has(semanticKey)) continue;
    seenKeys.add(semanticKey);
    deduped.push(cfg);
  }
  return deduped;
}

function normalizeRatings6(rawRatings: any): {
  clarity: number;
  subjectKnowledge: number;
  communication: number;
  organization: number;
  questionHandling: number;
  overallExperience: number;
} {
  const r = rawRatings && typeof rawRatings === 'object' ? rawRatings : {};
  const clamp = (v: any, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 1 && n <= 5 ? n : fb;
  };
  const overall = clamp(r.overallExperience, 0);
  const clarity = clamp(r.clarity, overall || 0);
  const knowledge = clamp(r.subjectKnowledge ?? r.instructorQuality, clarity || overall || 0);
  const comm = clamp(r.communication ?? r.instructorQuality, knowledge || overall || 0);
  const org = clamp(r.organization ?? r.practicalValue, clarity || overall || 0);
  const questions = clamp(r.questionHandling ?? r.practicalValue, comm || overall || 0);
  return {
    clarity,
    subjectKnowledge: knowledge,
    communication: comm,
    organization: org,
    questionHandling: questions,
    overallExperience: overall || clarity || 0,
  };
}

function computeAverageRatingFrom6(r: {
  clarity: number;
  subjectKnowledge: number;
  communication: number;
  organization: number;
  questionHandling: number;
  overallExperience: number;
}): number {
  const vals = [r.clarity, r.subjectKnowledge, r.communication, r.organization, r.questionHandling, r.overallExperience].filter(
    (v) => v >= 1 && v <= 5
  );
  if (vals.length === 0) return 0;
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100;
}

// ---------------------------------------------------------------------------
// Server Setup & Routes
// ---------------------------------------------------------------------------
async function createServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  registerPlatformRoutes(app, {
    verifyAdminRequest,
    getServerAdminProofHash,
    getFirestoreBase,
    fetchFsDoc,
    listFsCollection,
    commitWithAdminReceipt,
    toFsFields,
    normalizeE164Phone,
    isValidE164Phone,
    phonesMatch,
  });

  const authMutationRateLimit = createRateLimitMiddleware(30, 60 * 1000);

  async function writeAuditEntry(
    proofHash: string,
    input: Parameters<typeof buildAuditLogDoc>[0],
    authHeader?: string
  ) {
    try {
      const { id, doc } = buildAuditLogDoc(input);
      const { basePath } = getFirestoreBase();
      await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/auditLogs/${id}`, fields: toFsFields(doc) } }],
        proofHash,
        authHeader
      );
    } catch {
      // non-blocking audit persistence
    }
  }

  registerAuthRoutes(app, {
    verifyAdminRequest,
    getServerAdminProofHash,
    getFirestoreBase,
    fetchFsDoc,
    listFsCollection,
    commitWithAdminReceipt,
    toFsFields,
    writeAuditEntry,
    resolveActor,
    issueAdminBridgeToken: async (role) => {
      if (role !== 'super_admin' && role !== 'admin') return null;
      const proofHash = await getServerAdminProofHash();
      if (!proofHash) return null;
      const expiresAt = Date.now() + TOKEN_TTL_MS;
      const secret = `${firebaseConfig.apiKey}:admin:${proofHash}`;
      const adminToken = createSignedToken({ role: 'admin', exp: expiresAt }, secret);
      return { adminToken, expiresAt };
    },
  });

  registerTeamRoutes(app, {
    resolveActor,
    verifyAdminRequest,
    getServerAdminProofHash,
    getFirestoreBase,
    fetchFsDoc,
    listFsCollection,
    commitWithAdminReceipt,
    toFsFields,
    writeAuditEntry,
  });

  registerTekvoryRoutes(app, {
    resolveActor,
    verifyAdminRequest,
    getServerAdminProofHash,
    getFirestoreBase,
    fetchFsDoc,
    listFsCollection,
    commitWithAdminReceipt,
    toFsFields,
    writeAuditEntry,
    normalizeE164Phone,
    isValidE164Phone,
    phonesMatch,
  });

  registerPushRoutes(app, {
    resolveActor,
    verifyAdminRequest,
    getServerAdminProofHash,
    getFirestoreBase,
    fetchFsDoc,
    listFsCollection,
    commitWithAdminReceipt,
    toFsFields,
    writeAuditEntry,
    cryptoSeedSecret: process.env.APP_CRYPTO_SECRET || firebaseConfig.apiKey,
  });

  registerSeoRoutes(app, {
    rootDir: ROOT_DIR,
    verifyAdminRequest,
    listFsCollection,
  });

  // -------------------------------------------------------------------------
  // Auth Endpoints (Admin & Teacher / Instructor Portal)
  // -------------------------------------------------------------------------
  app.post('/api/auth/admin/login', authMutationRateLimit, async (req, res) => {
    try {
      const ip = getClientIp(req);
      const rateKey = `admin_login:${ip}`;
      const limitCheck = checkLoginRateLimit(rateKey, 8, 15 * 60 * 1000);
      if (!limitCheck.allowed) {
        return res.status(429).json({
          success: false,
          error: 'TOO_MANY_ATTEMPTS',
          retryAfterSec: limitCheck.retryAfterSec,
        });
      }

      const { password } = (req.body || {}) as { password?: string };
      const check = await verifyAdminPasswordRaw(String(password || ''));
      if (!check.valid || !check.proofHash) {
        recordFailedLoginAttempt(rateKey, 15 * 60 * 1000, 8);
        return res.status(401).json({ success: false, error: 'INVALID_PASSWORD' });
      }
      clearLoginAttempts(rateKey);
      const expiresAt = Date.now() + TOKEN_TTL_MS;
      const secret = `${firebaseConfig.apiKey}:admin:${check.proofHash}`;
      const adminToken = createSignedToken({ role: 'admin', exp: expiresAt }, secret);
      void writeAuditEntry(check.proofHash, {
        actorId: 'admin',
        actorName: 'Administrator',
        actorRole: 'admin',
        action: 'admin_login',
        targetType: 'session',
        targetId: ip,
        summary: 'Administrator logged in via password',
      });
      return res.json({ success: true, adminToken, expiresAt });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Admin login failed.' });
    }
  });

  app.post('/api/auth/admin/google-login', async (req, res) => {
    try {
      const authHeader = req.header('authorization');
      const isFirebaseAdmin = await verifyFirebaseAdminIdToken(authHeader);
      if (!isFirebaseAdmin) {
        return res.status(401).json({ success: false, error: 'UNAUTHORIZED_GOOGLE_ACCOUNT' });
      }
      let proofHash = await getServerAdminProofHash();
      if (!proofHash) {
        const rawSalt = generateSalt();
        const salt = `scrypt:${rawSalt}`;
        const initialHash = hashPasswordScrypt(crypto.randomBytes(24).toString('hex'), rawSalt);
        const nowIso = new Date().toISOString();
        const { apiKey, basePath } = getFirestoreBase();
        const createUrl = `https://firestore.googleapis.com/v1/${basePath}/adminSettings/security?key=${encodeURIComponent(apiKey)}`;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authHeader) headers['Authorization'] = authHeader;
        await fetch(createUrl, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({
            fields: toFsFields({
              passwordHash: initialHash,
              salt,
              updatedAt: nowIso,
            }),
          }),
        }).catch(() => null);
        proofHash = initialHash;
      }
      const expiresAt = Date.now() + TOKEN_TTL_MS;
      const secret = `${firebaseConfig.apiKey}:admin:${proofHash}`;
      const adminToken = createSignedToken({ role: 'admin', exp: expiresAt }, secret);
      return res.json({ success: true, adminToken, expiresAt });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Google admin login failed.' });
    }
  });

  app.post('/api/admin/change-password', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ success: false, error: 'Unauthorized administrator request.' });
      }

      const { currentPassword, newPassword } = (req.body || {}) as {
        currentPassword?: string;
        newPassword?: string;
      };

      const isFirebaseAdmin = await verifyFirebaseAdminIdToken(req.header('authorization'));
      const hasCurrentPassword = typeof currentPassword === 'string' && currentPassword.length > 0;
      if (!isFirebaseAdmin || hasCurrentPassword) {
        const passCheck = await verifyAdminPasswordRaw(String(currentPassword || ''));
        if (!passCheck.valid) {
          return res.status(400).json({ success: false, error: 'INCORRECT_CURRENT_PASSWORD' });
        }
      }
      if (!newPassword || newPassword.length < 6) {
        return res.status(400).json({ success: false, error: 'PASSWORD_TOO_SHORT' });
      }
      if (hasCurrentPassword && currentPassword === newPassword) {
        return res.status(400).json({ success: false, error: 'SAME_AS_CURRENT' });
      }

      const rawSalt = generateSalt();
      const newSalt = `scrypt:${rawSalt}`;
      const newHash = hashPasswordScrypt(newPassword, rawSalt);
      const updatedAt = new Date().toISOString();
      const { basePath } = getFirestoreBase();

      const commitRes = await commitWithAdminReceipt(
        [
          {
            update: {
              name: `${basePath}/adminSettings/security`,
              fields: toFsFields({
                passwordHash: newHash,
                salt: newSalt,
                updatedAt,
              }),
            },
          },
        ],
        authCheck.proofHash,
        req.header('authorization')
      );

      if (!commitRes.ok) {
        return res.status(502).json({ success: false, error: commitRes.error || 'Failed to update password.' });
      }

      const expiresAt = Date.now() + TOKEN_TTL_MS;
      const newSecret = `${firebaseConfig.apiKey}:admin:${newHash}`;
      const adminToken = createSignedToken({ role: 'admin', exp: expiresAt }, newSecret);
      return res.json({ success: true, adminToken, expiresAt });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to change password.' });
    }
  });

  app.post('/api/auth/teacher/login', authMutationRateLimit, async (req, res) => {
    try {
      const ip = getClientIp(req);
      const { identifier, passcode } = (req.body || {}) as {
        identifier?: string;
        passcode?: string;
      };
      const cleanIdent = String(identifier || '').trim().toLowerCase();
      const rateKey = `teacher_login:${ip}:${cleanIdent || 'anon'}`;
      const limitCheck = checkLoginRateLimit(rateKey, 10, 15 * 60 * 1000);
      if (!limitCheck.allowed) {
        return res.status(429).json({
          success: false,
          error: 'TOO_MANY_ATTEMPTS',
          retryAfterSec: limitCheck.retryAfterSec,
        });
      }

      const cleanPass = String(passcode || '');
      if (!cleanIdent || !cleanPass) {
        return res.status(400).json({ success: false, error: 'MISSING_CREDENTIALS' });
      }

      const [instructors, accessDoc, proofHash] = await Promise.all([
        listFsCollection('instructors'),
        fetchFsDoc('adminSettings/teacherAccess'),
        getServerAdminProofHash(),
      ]);
      if (!proofHash) {
        return res.status(503).json({ success: false, error: 'SECURITY_UNAVAILABLE' });
      }

      const credentialsMap = (accessDoc?.credentials || {}) as Record<string, any>;
      let matchedInst: Record<string, any> | null = null;

      for (const inst of instructors) {
        if (inst.active === false || inst.portalEnabled === false) continue;
        const instId = String(inst.id || '');
        const cred = credentialsMap[instId];
        if (!cred || !cred.passcodeHash || !cred.salt) continue;

        const identMatches =
          String(cred.identifierLower || '').toLowerCase() === cleanIdent ||
          String(inst.portalIdentifier || '').trim().toLowerCase() === cleanIdent;

        if (!identMatches) continue;
        const computed = sha256WithSalt(cleanPass, String(cred.salt));
        if (computed === String(cred.passcodeHash)) {
          matchedInst = { ...inst };
          delete matchedInst._docName;
          break;
        }
      }

      if (!matchedInst) {
        recordFailedLoginAttempt(rateKey, 15 * 60 * 1000, 10);
        return res.status(401).json({ success: false, error: 'INVALID_TEACHER_CREDENTIALS' });
      }
      clearLoginAttempts(rateKey);

      const expiresAt = Date.now() + TOKEN_TTL_MS;
      const secret = `${firebaseConfig.apiKey}:teacher:${proofHash}`;
      const teacherToken = createSignedToken(
        {
          role: 'teacher_portal',
          instructorId: matchedInst.id,
          instructorRole: matchedInst.role || 'teacher',
          exp: expiresAt,
        },
        secret
      );

      return res.json({
        success: true,
        teacherToken,
        instructor: matchedInst,
        expiresAt,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Teacher login failed.' });
    }
  });

  app.get('/api/auth/session', async (req, res) => {
    const [adminCheck, teacherCheck] = await Promise.all([
      verifyAdminRequest(req),
      verifyTeacherRequest(req),
    ]);
    return res.json({
      isAdmin: adminCheck.authorized,
      isTeacher: teacherCheck.authorized,
      instructor: teacherCheck.instructor || null,
    });
  });

  // -------------------------------------------------------------------------
  // Real-Time Student Portal Lookup, Profile, SSE Stream & Registration
  // -------------------------------------------------------------------------
  app.post('/api/students/lookup', async (req, res) => {
    try {
      const { query: rawQuery } = (req.body || {}) as { query?: string };
      const clean = toAsciiDigits(String(rawQuery || '')).trim();
      if (!clean) {
        return res.status(400).json({ found: false, error: 'EMPTY_QUERY' });
      }

      const students = await listFsCollection('students');
      const cleanLower = clean.toLowerCase();

      const matched = students.find((s) => {
        const sid = String(s.id || '').trim();
        const stoken = String(s.token || '').trim();
        if (sid.toLowerCase() === cleanLower) return true;
        if (stoken && (stoken.toLowerCase() === cleanLower || clean.includes(stoken))) return true;
        if (sid && clean.includes(sid)) return true;
        if (s.studentPhone && phonesMatch(String(s.studentPhone), clean)) return true;
        return false;
      });

      if (!matched) {
        return res.status(404).json({ found: false });
      }

      const cleanStudent = { ...matched };
      delete cleanStudent._docName;
      return res.json({ found: true, student: cleanStudent });
    } catch (err: any) {
      return res.status(500).json({ found: false, error: err?.message || 'Lookup failed.' });
    }
  });

  app.get('/api/student/profile', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      const studentId = String(req.query.id || '').trim();
      const studentToken = String(req.query.token || '').trim();
      if (!studentId || !studentToken) {
        return res.status(400).json({ error: 'MISSING_FIELDS' });
      }

      const studentDoc = await fetchFsDoc(`students/${encodeURIComponent(studentId)}`);
      if (!studentDoc || studentDoc.token !== studentToken) {
        return res.status(403).json({ error: 'INVALID_STUDENT_CREDENTIALS' });
      }

      const cleanStudent = { ...studentDoc };
      delete cleanStudent._docName;
      return res.json({ student: cleanStudent, serverTime: Date.now() });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to fetch profile.' });
    }
  });

  app.get('/api/student/stream', async (req, res) => {
    const studentId = String(req.query.id || '').trim();
    const studentToken = String(req.query.token || '').trim();
    if (!studentId || !studentToken) {
      return res.status(400).json({ error: 'MISSING_FIELDS' });
    }

    const initialDoc = await fetchFsDoc(`students/${encodeURIComponent(studentId)}`);
    if (!initialDoc || initialDoc.token !== studentToken) {
      return res.status(403).json({ error: 'INVALID_STUDENT_CREDENTIALS' });
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const cleanInitial = { ...initialDoc };
    delete cleanInitial._docName;
    let lastSnapshotJson = JSON.stringify(cleanInitial);

    const sendEvent = (eventName: string, data: any) => {
      try {
        res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch {
        // connection closed
      }
    };

    sendEvent('connected', { student: cleanInitial, serverTime: Date.now() });

    const onBusUpdate = (updatedStudent: any) => {
      if (!updatedStudent || updatedStudent.id !== studentId) return;
      const copy = { ...updatedStudent };
      delete copy._docName;
      const serialized = JSON.stringify(copy);
      if (serialized !== lastSnapshotJson) {
        lastSnapshotJson = serialized;
        sendEvent('student_updated', { student: copy, serverTime: Date.now() });
      }
    };

    studentUpdateBus.on(`student:${studentId}`, onBusUpdate);

    // Poll Firestore every 4s so even direct Firebase console / multi-instance edits sync quickly
    const pollTimer = setInterval(async () => {
      try {
        const fresh = await fetchFsDoc(`students/${encodeURIComponent(studentId)}`);
        if (!fresh) return;
        const copy = { ...fresh };
        delete copy._docName;
        const serialized = JSON.stringify(copy);
        if (serialized !== lastSnapshotJson) {
          lastSnapshotJson = serialized;
          sendEvent('student_updated', { student: copy, serverTime: Date.now() });
        }
      } catch {
        // ignore transient network check
      }
    }, 4000);

    const keepAliveTimer = setInterval(() => {
      try {
        res.write(`: heartbeat ${Date.now()}\n\n`);
      } catch {
        // closed
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(pollTimer);
      clearInterval(keepAliveTimer);
      studentUpdateBus.off(`student:${studentId}`, onBusUpdate);
    });
  });

  async function handleStudentRegistration(req: express.Request, res: express.Response, requireAdmin: boolean) {
    try {
      const adminCheck = await verifyAdminRequest(req);
      if (requireAdmin && !adminCheck.authorized) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const proofHash = adminCheck.proofHash || (await getServerAdminProofHash());
      if (!proofHash) {
        return res.status(503).json({ error: 'SECURITY_UNAVAILABLE' });
      }

      if (!adminCheck.authorized) {
        const eventCfg = await fetchFsDoc('adminSettings/eventConfig');
        if (eventCfg) {
          if (eventCfg.registrationOpen === false) {
            return res.status(403).json({ error: 'REGISTRATION_CLOSED' });
          }
          if (eventCfg.registrationDeadlineMs && Date.now() > Number(eventCfg.registrationDeadlineMs)) {
            return res.status(403).json({ error: 'REGISTRATION_CLOSED' });
          }
          if (eventCfg.registrationDeadline) {
            const dMs = Date.parse(String(eventCfg.registrationDeadline));
            if (Number.isFinite(dMs) && Date.now() > dMs) {
              return res.status(403).json({ error: 'REGISTRATION_CLOSED' });
            }
          }
        }
      }

      const body = (req.body || {}) as {
        fullName?: string;
        studentPhone?: string;
        parentPhone?: string;
        stage?: 'primary' | 'preparatory' | 'secondary';
        classroom?: string;
      };

      const fullName = String(body.fullName || '').trim();
      const rawStudentPhone = String(body.studentPhone || '').trim();
      const rawParentPhone = String(body.parentPhone || '').trim();
      const classroom = String(body.classroom || '').trim();
      const stage = body.stage;

      if (!fullName || fullName.length < 2) {
        return res.status(400).json({ error: 'INVALID_NAME' });
      }
      const studentPhone = rawStudentPhone ? normalizeE164Phone(rawStudentPhone) : '';
      if (rawStudentPhone && !isValidE164Phone(studentPhone)) {
        return res.status(400).json({ error: 'INVALID_STUDENT_PHONE' });
      }
      const parentPhone = normalizeE164Phone(rawParentPhone);
      if (!rawParentPhone || !isValidE164Phone(parentPhone)) {
        return res.status(400).json({ error: 'INVALID_PARENT_PHONE' });
      }
      if (studentPhone && studentPhone === parentPhone) {
        return res.status(400).json({ error: 'SAME_PHONE' });
      }
      if (!stage || !['primary', 'preparatory', 'secondary'].includes(stage)) {
        return res.status(400).json({ error: 'INVALID_STAGE' });
      }
      if (!classroom) {
        return res.status(400).json({ error: 'INVALID_CLASSROOM' });
      }

      const [existingStudents, activeGroups, statsDoc] = await Promise.all([
        listFsCollection('students'),
        listFsCollection('scheduleGroups'),
        fetchFsDoc('adminSettings/groupStats'),
      ]);

      if (studentPhone) {
        const variants = new Set(getPhoneLookupVariants(studentPhone));
        const dup = existingStudents.find(
          (s) => s.studentPhone && (variants.has(String(s.studentPhone).trim()) || phonesMatch(String(s.studentPhone), studentPhone))
        );
        if (dup) {
          const cleanDup = { ...dup };
          delete cleanDup._docName;
          return res.status(409).json({ error: 'DUPLICATE_PHONE', student: cleanDup });
        }
      } else {
        const normName = toAsciiDigits(fullName).replace(/\s+/g, ' ').toLowerCase();
        const dup = existingStudents.find(
          (s) =>
            s.parentPhone &&
            phonesMatch(String(s.parentPhone), parentPhone) &&
            toAsciiDigits(String(s.fullName || '')).trim().replace(/\s+/g, ' ').toLowerCase() === normName
        );
        if (dup) {
          const cleanDup = { ...dup };
          delete cleanDup._docName;
          return res.status(409).json({ error: 'DUPLICATE_STUDENT', student: cleanDup });
        }
      }

      const existingIds = new Set(existingStudents.map((s) => String(s.id || '')));
      let studentId = '';
      for (let i = 0; i < 20; i++) {
        const cand = `HV-2026-${crypto.randomInt(100000, 999999)}`;
        if (!existingIds.has(cand)) {
          studentId = cand;
          break;
        }
      }
      if (!studentId) {
        return res.status(503).json({ error: 'Unable to allocate unique student ID.' });
      }

      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let token = 'HV-';
      for (let i = 0; i < 8; i++) {
        token += chars.charAt(crypto.randomInt(0, chars.length));
      }

      const groupIds =
        activeGroups.length > 0
          ? activeGroups.sort((a, b) => Number(a.order || 0) - Number(b.order || 0)).map((g) => String(g.id))
          : ['A', 'B', 'C'];

      const groupCounts: Record<string, number> = { ...(statsDoc?.groupCounts || {}) };
      for (const gid of groupIds) {
        if (typeof groupCounts[gid] !== 'number') {
          groupCounts[gid] = existingStudents.filter((s) => s.group === gid).length;
        }
      }
      let allocated = groupIds[0] || 'A';
      let minCount = groupCounts[allocated] ?? 0;
      for (const gid of groupIds) {
        if ((groupCounts[gid] ?? 0) < minCount) {
          minCount = groupCounts[gid] ?? 0;
          allocated = gid;
        }
      }
      groupCounts[allocated] = (groupCounts[allocated] ?? 0) + 1;
      const total = typeof statsDoc?.totalRegistered === 'number' ? statsDoc.totalRegistered : existingStudents.length;

      const nowIso = new Date().toISOString();
      const newStudent = {
        id: studentId,
        uid: adminCheck.authorized ? 'admin_registered' : 'public_registered',
        token,
        fullName,
        studentPhone,
        parentPhone,
        stage,
        classroom,
        group: allocated,
        registeredAt: nowIso,
        attendanceStatus: 'not_checked',
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [
          {
            update: {
              name: `${basePath}/students/${encodeURIComponent(studentId)}`,
              fields: toFsFields(newStudent),
            },
          },
          {
            update: {
              name: `${basePath}/adminSettings/groupStats`,
              fields: toFsFields({
                groupA: groupCounts['A'] ?? statsDoc?.groupA ?? 0,
                groupB: groupCounts['B'] ?? statsDoc?.groupB ?? 0,
                groupC: groupCounts['C'] ?? statsDoc?.groupC ?? 0,
                groupCounts,
                totalRegistered: total + 1,
                updatedAt: nowIso,
              }),
            },
          },
        ],
        proofHash,
        req.header('authorization')
      );

      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to persist student record.' });
      }

      studentUpdateBus.emit(`student:${studentId}`, newStudent);
      const platformDoc = await fetchFsDoc('adminSettings/platformConfig');
      const validInvite =
        platformDoc?.groupInviteEnabled && sanitizeHttpUrl(platformDoc?.groupInviteLink)
          ? sanitizeHttpUrl(platformDoc.groupInviteLink)
          : '';
      return res.json({
        success: true,
        student: newStudent,
        groupInviteLink: validInvite || undefined,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Registration failed.' });
    }
  }

  app.post('/api/students/register', async (req, res) => {
    return handleStudentRegistration(req, res, false);
  });

  app.post('/api/admin/students/register', async (req, res) => {
    return handleStudentRegistration(req, res, true);
  });

  app.post('/api/admin/students/bulk-import', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const body = (req.body || {}) as {
        students?: Array<{
          rowNumber?: number;
          fullName?: string;
          studentPhone?: string;
          parentPhone?: string;
          stage?: string;
          classroom?: string;
          group?: string;
        }>;
      };

      const rawRows = Array.isArray(body.students) ? body.students : [];
      if (rawRows.length === 0) {
        return res.status(400).json({ error: 'No student rows provided for import.' });
      }
      if (rawRows.length > 1500) {
        return res.status(400).json({ error: 'Maximum 1500 rows per import batch.' });
      }

      const [existingStudents, activeGroups, statsDoc] = await Promise.all([
        listFsCollection('students'),
        listFsCollection('scheduleGroups'),
        fetchFsDoc('adminSettings/groupStats'),
      ]);

      const groupIds =
        activeGroups.length > 0
          ? [...activeGroups]
              .sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
              .map((g) => String(g.id))
          : ['A', 'B', 'C'];

      const groupAliasLookup = new Map<string, string>();
      for (const g of activeGroups) {
        const gid = String(g.id || '').trim();
        const gname = String(g.name || gid).trim();
        if (!gid) continue;
        groupAliasLookup.set(gid.toLowerCase(), gid);
        groupAliasLookup.set(normalizeGroupAlias(gid), gid);
        if (gname) {
          groupAliasLookup.set(gname.toLowerCase(), gid);
          groupAliasLookup.set(normalizeGroupAlias(gname), gid);
        }
      }
      for (const gid of groupIds) {
        groupAliasLookup.set(gid.toLowerCase(), gid);
        groupAliasLookup.set(normalizeGroupAlias(gid), gid);
      }

      const groupCounts: Record<string, number> = { ...(statsDoc?.groupCounts || {}) };
      for (const gid of groupIds) {
        if (typeof groupCounts[gid] !== 'number') {
          groupCounts[gid] = existingStudents.filter((s) => s.group === gid).length;
        }
      }

      const existingIds = new Set(existingStudents.map((s) => String(s.id || '')));
      const seenStudentPhones = new Set<string>();
      const seenNameParentKeys = new Set<string>();
      for (const s of existingStudents) {
        if (s.studentPhone) {
          for (const v of getPhoneLookupVariants(String(s.studentPhone))) {
            seenStudentPhones.add(v);
          }
        }
        if (s.fullName && s.parentPhone) {
          const nName = toAsciiDigits(String(s.fullName)).trim().replace(/\s+/g, ' ').toLowerCase();
          const nParent = normalizeE164Phone(String(s.parentPhone));
          if (nName && nParent) {
            seenNameParentKeys.add(`${nName}|${nParent}`);
          }
        }
      }

      const skippedDuplicates: Array<{ rowNumber?: number; fullName: string; reason: string }> = [];
      const invalidRows: Array<{ rowNumber?: number; fullName?: string; reason: string }> = [];
      const newStudentsToCreate: Array<Record<string, any>> = [];
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const nowIso = new Date().toISOString();

      const normalizeStageValue = (val: unknown): 'primary' | 'preparatory' | 'secondary' | '' => {
        const s = String(val || '').trim().toLowerCase();
        if (!s) return '';
        if (['primary', 'ابتدائي', 'ابتدائى', 'الابتدائية', 'المرحلة الابتدائية', 'prim'].includes(s)) return 'primary';
        if (['preparatory', 'prep', 'اعدادي', 'إعدادي', 'اعدادى', 'الإعدادية', 'المرحلة الإعدادية'].includes(s)) return 'preparatory';
        if (['secondary', 'sec', 'high', 'ثانوي', 'ثانوى', 'الثانوية', 'المرحلة الثانوية'].includes(s)) return 'secondary';
        if (s.includes('ابتدا') || s.includes('prim')) return 'primary';
        if (s.includes('اعدا') || s.includes('إعدا') || s.includes('prep')) return 'preparatory';
        if (s.includes('ثانو') || s.includes('sec')) return 'secondary';
        return '';
      };

      for (let i = 0; i < rawRows.length; i++) {
        const row = rawRows[i] || {};
        const rowNumber = typeof row.rowNumber === 'number' ? row.rowNumber : i + 2;
        const fullName = String(row.fullName || '').trim();
        const rawStudentPhone = String(row.studentPhone || '').trim();
        const rawParentPhone = String(row.parentPhone || '').trim();
        const stage = normalizeStageValue(row.stage);
        const classroom = String(row.classroom || '').trim();
        const rawGroup = String(row.group || '').trim();

        if (!fullName || fullName.length < 2) {
          invalidRows.push({ rowNumber, fullName, reason: 'Invalid or missing full name' });
          continue;
        }

        const studentPhone = rawStudentPhone ? normalizeE164Phone(rawStudentPhone) : '';
        if (rawStudentPhone && !isValidE164Phone(studentPhone)) {
          invalidRows.push({ rowNumber, fullName, reason: 'Invalid student phone format' });
          continue;
        }

        const parentPhone = normalizeE164Phone(rawParentPhone);
        if (!rawParentPhone || !isValidE164Phone(parentPhone)) {
          invalidRows.push({ rowNumber, fullName, reason: 'Invalid or missing parent/guardian phone' });
          continue;
        }

        if (studentPhone && phonesMatch(studentPhone, parentPhone)) {
          invalidRows.push({ rowNumber, fullName, reason: 'Student and parent phone cannot be identical' });
          continue;
        }

        if (!stage) {
          invalidRows.push({ rowNumber, fullName, reason: 'Invalid educational stage (must be Primary, Preparatory, or Secondary)' });
          continue;
        }

        if (!classroom) {
          invalidRows.push({ rowNumber, fullName, reason: 'Missing classroom designation' });
          continue;
        }

        // Duplicate check (preserve existing & prevent duplicate in-file rows)
        let isDup = false;
        if (studentPhone) {
          const variants = getPhoneLookupVariants(studentPhone);
          if (variants.some((v) => seenStudentPhones.has(v))) {
            isDup = true;
          }
        }
        const normName = toAsciiDigits(fullName).trim().replace(/\s+/g, ' ').toLowerCase();
        const nameParentKey = `${normName}|${parentPhone}`;
        if (!isDup && seenNameParentKeys.has(nameParentKey)) {
          isDup = true;
        }

        if (isDup) {
          skippedDuplicates.push({
            rowNumber,
            fullName,
            reason: studentPhone ? 'Student phone or student identity already exists' : 'Same name and parent phone already exists',
          });
          continue;
        }

        let studentId = '';
        for (let attempt = 0; attempt < 25; attempt++) {
          const cand = `HV-2026-${crypto.randomInt(100000, 999999)}`;
          if (!existingIds.has(cand)) {
            studentId = cand;
            existingIds.add(cand);
            break;
          }
        }
        if (!studentId) {
          invalidRows.push({ rowNumber, fullName, reason: 'Unable to allocate unique student ID' });
          continue;
        }

        let token = 'HV-';
        for (let c = 0; c < 8; c++) {
          token += chars.charAt(crypto.randomInt(0, chars.length));
        }

        let assignedGroup = '';
        if (rawGroup) {
          assignedGroup =
            groupAliasLookup.get(rawGroup.toLowerCase()) ||
            groupAliasLookup.get(normalizeGroupAlias(rawGroup)) ||
            rawGroup;
        } else {
          assignedGroup = groupIds[0] || 'A';
          let minCount = groupCounts[assignedGroup] ?? 0;
          for (const gid of groupIds) {
            if ((groupCounts[gid] ?? 0) < minCount) {
              minCount = groupCounts[gid] ?? 0;
              assignedGroup = gid;
            }
          }
        }
        groupCounts[assignedGroup] = (groupCounts[assignedGroup] ?? 0) + 1;

        if (studentPhone) {
          for (const v of getPhoneLookupVariants(studentPhone)) {
            seenStudentPhones.add(v);
          }
        }
        seenNameParentKeys.add(nameParentKey);

        newStudentsToCreate.push({
          id: studentId,
          uid: 'excel_imported',
          token,
          fullName,
          studentPhone,
          parentPhone,
          stage,
          classroom,
          group: assignedGroup,
          registeredAt: nowIso,
          attendanceStatus: 'not_checked',
        });
      }

      if (newStudentsToCreate.length > 0) {
        const { basePath } = getFirestoreBase();
        const totalBase =
          typeof statsDoc?.totalRegistered === 'number'
            ? statsDoc.totalRegistered
            : existingStudents.length;

        const CHUNK_SIZE = 350;
        for (let offset = 0; offset < newStudentsToCreate.length; offset += CHUNK_SIZE) {
          const chunk = newStudentsToCreate.slice(offset, offset + CHUNK_SIZE);
          const writes: any[] = chunk.map((st) => ({
            update: {
              name: `${basePath}/students/${encodeURIComponent(st.id)}`,
              fields: toFsFields(st),
            },
          }));

          const isLastChunk = offset + CHUNK_SIZE >= newStudentsToCreate.length;
          if (isLastChunk) {
            writes.push({
              update: {
                name: `${basePath}/adminSettings/groupStats`,
                fields: toFsFields({
                  groupA: groupCounts['A'] ?? statsDoc?.groupA ?? 0,
                  groupB: groupCounts['B'] ?? statsDoc?.groupB ?? 0,
                  groupC: groupCounts['C'] ?? statsDoc?.groupC ?? 0,
                  groupCounts,
                  totalRegistered: totalBase + newStudentsToCreate.length,
                  updatedAt: nowIso,
                }),
              },
            });
          }

          const result = await commitWithAdminReceipt(
            writes,
            authCheck.proofHash,
            req.header('authorization')
          );
          if (!result.ok) {
            return res.status(502).json({ error: result.error || 'Failed to commit Excel import batch.' });
          }
        }

        for (const st of newStudentsToCreate) {
          studentUpdateBus.emit(`student:${st.id}`, st);
        }
      }

      return res.json({
        success: true,
        importedCount: newStudentsToCreate.length,
        skippedDuplicates,
        invalidRows,
        importedStudents: newStudentsToCreate,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Excel bulk import failed.' });
    }
  });

  app.get('/api/admin/students', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const docs = await listFsCollection('students');
      const cleaned = docs
        .map((d) => {
          const c = { ...d };
          delete c._docName;
          return c;
        })
        .sort((a, b) => Date.parse(String(b.registeredAt || '0')) - Date.parse(String(a.registeredAt || '0')));
      return res.json({ students: cleaned });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to list students.' });
    }
  });

  app.put('/api/admin/students/:id', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const cleanId = String(req.params.id || '').trim();
      if (!cleanId || /[/\\]/.test(cleanId)) {
        return res.status(400).json({ error: 'Student ID is required.' });
      }

      const existing = await fetchFsDoc(`students/${encodeURIComponent(cleanId)}`);
      if (!existing) {
        return res.status(404).json({ error: 'Student record was not found in Firestore.' });
      }

      const updates = (req.body || {}) as {
        fullName?: string;
        studentPhone?: string;
        parentPhone?: string;
        stage?: 'primary' | 'preparatory' | 'secondary';
        classroom?: string;
        group?: string;
        attendanceStatus?: 'present' | 'absent' | 'not_checked';
      };

      const nextStudent: Record<string, any> = {
        id: cleanId,
        uid: existing.uid || 'student',
        token: existing.token,
        fullName: existing.fullName,
        studentPhone: typeof existing.studentPhone === 'string' ? existing.studentPhone : '',
        parentPhone: String(existing.parentPhone || ''),
        stage: existing.stage,
        classroom: existing.classroom,
        group: existing.group,
        registeredAt: existing.registeredAt,
        attendanceStatus: existing.attendanceStatus || 'not_checked',
      };
      if (existing.attendanceTimestamp) nextStudent.attendanceTimestamp = existing.attendanceTimestamp;
      if (existing.attendanceRecordedBy) nextStudent.attendanceRecordedBy = existing.attendanceRecordedBy;

      if (updates.fullName !== undefined) {
        const trimmedName = String(updates.fullName).trim();
        if (!trimmedName || trimmedName.length < 2) {
          return res.status(400).json({ error: 'INVALID_NAME' });
        }
        nextStudent.fullName = trimmedName;
      }

      if (updates.studentPhone !== undefined) {
        const rawStudent = String(updates.studentPhone).trim();
        if (rawStudent === '') {
          nextStudent.studentPhone = '';
        } else {
          const normalized = normalizeE164Phone(rawStudent);
          if (!isValidE164Phone(normalized)) {
            return res.status(400).json({ error: 'INVALID_STUDENT_PHONE' });
          }
          const allStudents = await listFsCollection('students');
          const conflict = allStudents.find(
            (s) => String(s.id) !== cleanId && s.studentPhone && phonesMatch(String(s.studentPhone), normalized)
          );
          if (conflict) {
            return res.status(409).json({ error: 'DUPLICATE_PHONE' });
          }
          nextStudent.studentPhone = normalized;
        }
      }

      if (updates.parentPhone !== undefined) {
        const rawParent = String(updates.parentPhone).trim();
        const normalized = normalizeE164Phone(rawParent);
        if (!rawParent || !isValidE164Phone(normalized)) {
          return res.status(400).json({ error: 'INVALID_PARENT_PHONE' });
        }
        nextStudent.parentPhone = normalized;
      }

      if (
        nextStudent.studentPhone &&
        nextStudent.parentPhone &&
        phonesMatch(nextStudent.studentPhone, nextStudent.parentPhone)
      ) {
        return res.status(400).json({ error: 'SAME_PHONE' });
      }

      if (updates.stage !== undefined) {
        if (!['primary', 'preparatory', 'secondary'].includes(updates.stage)) {
          return res.status(400).json({ error: 'INVALID_STAGE' });
        }
        nextStudent.stage = updates.stage;
      }

      if (updates.classroom !== undefined) {
        const trimmedClass = String(updates.classroom).trim();
        if (!trimmedClass) {
          return res.status(400).json({ error: 'INVALID_CLASSROOM' });
        }
        nextStudent.classroom = trimmedClass;
      }

      const oldGroup = String(existing.group || '');
      let nextGroup = oldGroup;
      if (updates.group !== undefined) {
        const trimmedGroup = String(updates.group).trim();
        if (!trimmedGroup) {
          return res.status(400).json({ error: 'Invalid group assignment' });
        }
        nextStudent.group = trimmedGroup;
        nextGroup = trimmedGroup;
      }

      if (updates.attendanceStatus !== undefined) {
        nextStudent.attendanceStatus = updates.attendanceStatus;
        if (updates.attendanceStatus !== 'not_checked') {
          nextStudent.attendanceTimestamp = new Date().toISOString();
          nextStudent.attendanceRecordedBy = 'Admin Edit';
        } else {
          delete nextStudent.attendanceTimestamp;
          delete nextStudent.attendanceRecordedBy;
        }
      }

      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        {
          update: {
            name: `${basePath}/students/${encodeURIComponent(cleanId)}`,
            fields: toFsFields(nextStudent),
          },
        },
      ];

      if (oldGroup && nextGroup && oldGroup !== nextGroup) {
        const statsDoc = await fetchFsDoc('adminSettings/groupStats');
        if (statsDoc) {
          const groupCounts: Record<string, number> = { ...(statsDoc.groupCounts || {}) };
          groupCounts[oldGroup] = Math.max(0, (groupCounts[oldGroup] ?? 1) - 1);
          groupCounts[nextGroup] = (groupCounts[nextGroup] ?? 0) + 1;
          writes.push({
            update: {
              name: `${basePath}/adminSettings/groupStats`,
              fields: toFsFields({
                ...statsDoc,
                groupA: groupCounts['A'] ?? statsDoc.groupA ?? 0,
                groupB: groupCounts['B'] ?? statsDoc.groupB ?? 0,
                groupC: groupCounts['C'] ?? statsDoc.groupC ?? 0,
                groupCounts,
                updatedAt: new Date().toISOString(),
              }),
            },
          });
        }
      }

      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to update student.' });
      }

      studentUpdateBus.emit(`student:${cleanId}`, nextStudent);
      return res.json({ success: true, student: nextStudent });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update student.' });
    }
  });

  app.post('/api/admin/students/:id/attendance', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const cleanId = String(req.params.id || '').trim();
      const { status, recordedBy = 'Admin' } = (req.body || {}) as {
        status?: 'present' | 'absent' | 'not_checked';
        recordedBy?: string;
      };
      if (!cleanId || !status || !['present', 'absent', 'not_checked'].includes(status)) {
        return res.status(400).json({ error: 'Invalid attendance payload.' });
      }

      const existing = await fetchFsDoc(`students/${encodeURIComponent(cleanId)}`);
      if (!existing) {
        return res.status(404).json({ error: 'Student not found.' });
      }

      const nowIso = new Date().toISOString();
      const nextStudent: Record<string, any> = { ...existing };
      delete nextStudent._docName;
      nextStudent.attendanceStatus = status;
      if (status !== 'not_checked') {
        nextStudent.attendanceTimestamp = nowIso;
        nextStudent.attendanceRecordedBy = String(recordedBy).slice(0, 80);
      } else {
        delete nextStudent.attendanceTimestamp;
        delete nextStudent.attendanceRecordedBy;
      }

      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        {
          update: {
            name: `${basePath}/students/${encodeURIComponent(cleanId)}`,
            fields: toFsFields(nextStudent),
          },
        },
      ];

      if (status !== 'not_checked') {
        const recordId = `${cleanId}_${Date.now()}`;
        writes.push({
          update: {
            name: `${basePath}/attendance/${encodeURIComponent(recordId)}`,
            fields: toFsFields({
              studentId: cleanId,
              status,
              timestamp: nowIso,
              recordedBy: String(recordedBy).slice(0, 80),
            }),
          },
        });
      }

      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to update attendance.' });
      }

      studentUpdateBus.emit(`student:${cleanId}`, nextStudent);
      return res.json({ success: true, student: nextStudent });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update attendance.' });
    }
  });

  app.delete('/api/admin/students/:id', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const cleanId = String(req.params.id || '').trim();
      if (!cleanId || /[/\\]/.test(cleanId)) {
        return res.status(400).json({ error: 'Student ID is required.' });
      }

      const [existing, attendanceDocs, statsDoc] = await Promise.all([
        fetchFsDoc(`students/${encodeURIComponent(cleanId)}`),
        listFsCollection('attendance'),
        fetchFsDoc('adminSettings/groupStats'),
      ]);

      const { basePath } = getFirestoreBase();
      const writes: any[] = [{ delete: `${basePath}/students/${encodeURIComponent(cleanId)}` }];

      for (const att of attendanceDocs) {
        if (String(att.studentId || '') === cleanId && att._docName) {
          writes.push({ delete: att._docName });
        }
      }

      if (existing?.group && statsDoc) {
        const grp = String(existing.group);
        const groupCounts: Record<string, number> = { ...(statsDoc.groupCounts || {}) };
        if (typeof groupCounts[grp] === 'number') {
          groupCounts[grp] = Math.max(0, groupCounts[grp] - 1);
        }
        writes.push({
          update: {
            name: `${basePath}/adminSettings/groupStats`,
            fields: toFsFields({
              ...statsDoc,
              groupA: groupCounts['A'] ?? statsDoc.groupA ?? 0,
              groupB: groupCounts['B'] ?? statsDoc.groupB ?? 0,
              groupC: groupCounts['C'] ?? statsDoc.groupC ?? 0,
              groupCounts,
              totalRegistered: Math.max(0, Number(statsDoc.totalRegistered || 1) - 1),
              updatedAt: new Date().toISOString(),
            }),
          },
        });
      }

      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to delete student.' });
      }

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete student.' });
    }
  });

  app.delete('/api/admin/data/reset', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const { password, confirmationPhrase } = (req.body || {}) as {
        password?: string;
        confirmationPhrase?: string;
      };
      const cleanPhrase = String(confirmationPhrase || '').trim();
      if (cleanPhrase !== 'DELETE ALL DATA' && cleanPhrase !== 'حذف جميع البيانات') {
        return res.status(400).json({ error: 'INVALID_CONFIRMATION_PHRASE', deletedCount: 0 });
      }
      const passCheck = await verifyAdminPasswordRaw(String(password || ''));
      if (!passCheck.valid) {
        return res.status(403).json({ error: 'INVALID_PASSWORD', deletedCount: 0 });
      }

      const [students, attendance] = await Promise.all([
        listFsCollection('students'),
        listFsCollection('attendance'),
      ]);

      const { basePath } = getFirestoreBase();
      const writes: any[] = [];
      let deletedCount = 0;

      for (const s of students) {
        if (s._docName) {
          writes.push({ delete: s._docName });
          deletedCount++;
        } else if (s.id) {
          writes.push({ delete: `${basePath}/students/${encodeURIComponent(String(s.id))}` });
          deletedCount++;
        }
      }
      for (const a of attendance) {
        if (a._docName) {
          writes.push({ delete: a._docName });
        }
      }
      writes.push({
        update: {
          name: `${basePath}/adminSettings/groupStats`,
          fields: toFsFields({
            groupA: 0,
            groupB: 0,
            groupC: 0,
            groupCounts: {},
            totalRegistered: 0,
            totalPresent: 0,
            totalAbsent: 0,
            updatedAt: new Date().toISOString(),
          }),
        },
      });

      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'DELETION_FAILED', deletedCount: 0 });
      }

      return res.json({ success: true, deletedCount });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'DELETION_FAILED', deletedCount: 0 });
    }
  });

  // -------------------------------------------------------------------------
  // Instructors (Teacher vs Young Instructor) CRUD
  // -------------------------------------------------------------------------
  app.get('/api/instructors', async (_req, res) => {
    try {
      const docs = await listFsCollection('instructors');
      const cleaned = docs
        .map((d) => {
          const c = { ...d };
          delete c._docName;
          return c;
        })
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      return res.json({ instructors: cleaned });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load instructors.' });
    }
  });

  app.post('/api/admin/instructors', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const body = (req.body || {}) as {
        id?: string;
        name?: string;
        nameEn?: string;
        role?: 'teacher' | 'young_instructor';
        specialty?: string;
        portalIdentifier?: string;
        portalPasscode?: string;
        portalEnabled?: boolean;
        active?: boolean;
      };

      const name = String(body.name || '').trim().slice(0, 120);
      if (!name) {
        return res.status(400).json({ error: 'Instructor name is required.' });
      }
      const role: 'teacher' | 'young_instructor' =
        body.role === 'young_instructor' ? 'young_instructor' : 'teacher';

      const id =
        String(body.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 70) ||
        `inst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

      const existing = await fetchFsDoc(`instructors/${encodeURIComponent(id)}`);
      const nowIso = new Date().toISOString();
      const portalIdentifier = String(
        body.portalIdentifier !== undefined ? body.portalIdentifier : existing?.portalIdentifier || ''
      )
        .trim()
        .slice(0, 80);
      const portalEnabled =
        typeof body.portalEnabled === 'boolean'
          ? body.portalEnabled
          : Boolean(existing?.portalEnabled);

      const profile = {
        id,
        name,
        nameEn: String(body.nameEn !== undefined ? body.nameEn : existing?.nameEn || '').trim().slice(0, 120),
        role,
        specialty: String(body.specialty !== undefined ? body.specialty : existing?.specialty || '').trim().slice(0, 160),
        portalIdentifier,
        portalEnabled,
        active: typeof body.active === 'boolean' ? body.active : existing?.active !== false,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        {
          update: {
            name: `${basePath}/instructors/${encodeURIComponent(id)}`,
            fields: toFsFields(profile),
          },
        },
      ];

      if (body.portalPasscode && String(body.portalPasscode).trim().length >= 4) {
        const accessDoc = (await fetchFsDoc('adminSettings/teacherAccess')) || {};
        const credentials = { ...(accessDoc.credentials || {}) };
        const salt = generateSalt();
        const passcodeHash = sha256WithSalt(String(body.portalPasscode).trim(), salt);
        credentials[id] = {
          instructorId: id,
          identifierLower: (portalIdentifier || id).toLowerCase(),
          salt,
          passcodeHash,
          updatedAt: nowIso,
        };
        writes.push({
          update: {
            name: `${basePath}/adminSettings/teacherAccess`,
            fields: toFsFields({ credentials, updatedAt: nowIso }),
          },
        });
      }

      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to save instructor.' });
      }
      return res.json({ success: true, instructor: profile });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save instructor.' });
    }
  });

  app.delete('/api/admin/instructors/:id', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const instId = String(req.params.id || '').trim();
      if (!instId || /[/\\]/.test(instId)) {
        return res.status(400).json({ error: 'Invalid instructor ID.' });
      }

      const { basePath } = getFirestoreBase();
      const writes: any[] = [{ delete: `${basePath}/instructors/${encodeURIComponent(instId)}` }];
      const accessDoc = await fetchFsDoc('adminSettings/teacherAccess');
      if (accessDoc?.credentials && accessDoc.credentials[instId]) {
        const credentials = { ...accessDoc.credentials };
        delete credentials[instId];
        writes.push({
          update: {
            name: `${basePath}/adminSettings/teacherAccess`,
            fields: toFsFields({ credentials, updatedAt: new Date().toISOString() }),
          },
        });
      }

      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to delete instructor.' });
      }
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete instructor.' });
    }
  });

  // -------------------------------------------------------------------------
  // Admin Schedule & Subjects Protected CRUD
  // -------------------------------------------------------------------------
  app.post('/api/admin/schedule/groups', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const g = (req.body || {}) as Record<string, any>;
      const id = String(g.id || '').trim();
      const name = String(g.name || '').trim();
      if (!id || !name) return res.status(400).json({ error: 'Group id and name are required.' });

      const payload = {
        id,
        name,
        color: g.color || 'cyan',
        order: Number.isFinite(Number(g.order)) ? Number(g.order) : 1,
        description: String(g.description || '').trim().slice(0, 200),
        updatedAt: new Date().toISOString(),
      };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/scheduleGroups/${encodeURIComponent(id)}`, fields: toFsFields(payload) } }],
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, group: payload });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save schedule group.' });
    }
  });

  app.put('/api/admin/schedule/groups/count', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const count = Math.min(12, Math.max(1, Math.floor(Number((req.body || {}).count) || 1)));
      const current = (await listFsCollection('scheduleGroups')).sort(
        (a, b) => Number(a.order || 0) - Number(b.order || 0)
      );
      const colors = ['amber', 'purple', 'emerald', 'cyan', 'rose', 'blue', 'indigo', 'teal'];
      const letters = 'ABCDEFGHIJKL';
      const nowIso = new Date().toISOString();
      const { basePath } = getFirestoreBase();
      const writes: any[] = [];

      if (count > current.length) {
        const usedIds = new Set(current.map((g) => String(g.id)));
        for (let i = current.length; i < count; i++) {
          let newId = letters[i] || `G${i + 1}`;
          if (usedIds.has(newId)) newId = `G${Date.now().toString(36).slice(-3)}_${i + 1}`;
          usedIds.add(newId);
          writes.push({
            update: {
              name: `${basePath}/scheduleGroups/${encodeURIComponent(newId)}`,
              fields: toFsFields({
                id: newId,
                name: newId,
                color: colors[i % colors.length],
                order: i + 1,
                description: `Group ${newId}`,
                updatedAt: nowIso,
              }),
            },
          });
        }
      } else if (count < current.length) {
        const removed = current.slice(count);
        for (const r of removed) {
          writes.push({ delete: `${basePath}/scheduleGroups/${encodeURIComponent(String(r.id))}` });
        }
      }

      if (writes.length > 0) {
        const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header('authorization'));
        if (!result.ok) return res.status(502).json({ error: result.error });
      }
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update group count.' });
    }
  });

  app.delete('/api/admin/schedule/groups/:id', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const groupId = String(req.params.id || '').trim();
      if (!groupId || /[/\\]/.test(groupId)) return res.status(400).json({ error: 'Invalid group ID.' });
      const sessions = await listFsCollection('scheduleSessions');
      const { basePath } = getFirestoreBase();
      const writes: any[] = [{ delete: `${basePath}/scheduleGroups/${encodeURIComponent(groupId)}` }];
      for (const s of sessions) {
        if (String(s.groupId) === groupId && s._docName) {
          writes.push({ delete: s._docName });
        }
      }
      const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header('authorization'));
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete schedule group.' });
    }
  });

  app.post('/api/admin/schedule/sessions', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const s = (req.body || {}) as Record<string, any>;
      const id = String(s.id || '').trim() || `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const cleanSession: Record<string, any> = {
        id,
        groupId: String(s.groupId || '').trim(),
        subject: String(s.subject || '').trim(),
        instructor: String(s.instructor || '').trim(),
        day: String(s.day || 'techvibe').trim(),
        startTime: String(s.startTime || '08:00').trim(),
        endTime: String(s.endTime || '09:00').trim(),
        notes: String(s.notes || '').trim(),
        isBreak: Boolean(s.isBreak),
        order: Number.isFinite(Number(s.order)) ? Number(s.order) : 0,
        createdAt: s.createdAt || nowIso,
        updatedAt: nowIso,
      };
      if (s.instructorId) cleanSession.instructorId = String(s.instructorId).trim();
      if (s.instructorRole === 'teacher' || s.instructorRole === 'young_instructor') {
        cleanSession.instructorRole = s.instructorRole;
      }
      if (s.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(String(s.sessionDate).trim())) {
        cleanSession.sessionDate = String(s.sessionDate).trim();
      }
      if (s.closeTime && /^\d{1,2}:\d{2}$/.test(String(s.closeTime).trim())) {
        cleanSession.closeTime = String(s.closeTime).trim();
      }

      if (!cleanSession.groupId || !cleanSession.subject) {
        return res.status(400).json({ error: 'Group and subject are required.' });
      }

      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        {
          update: {
            name: `${basePath}/scheduleSessions/${encodeURIComponent(id)}`,
            fields: toFsFields(cleanSession),
          },
        },
      ];

      // Automatically create or sync linked teacher evaluation config for non-break sessions
      const [allConfigs, controlDoc, countdownDoc, instructors] = await Promise.all([
        listFsCollection('feedbackConfigs'),
        fetchFsDoc('adminSettings/feedbackControl'),
        fetchFsDoc('adminSettings/countdownConfig'),
        listFsCollection('instructors'),
      ]);
      const linked = allConfigs.find((c) => String(c.sessionId || '') === id);
      if (!cleanSession.isBreak && s.syncFeedback !== false) {
        const eventCycleId = String(linked?.eventCycleId || controlDoc?.eventCycleId || 'cycle_2026_1');
        const configId = linked?.id
          ? String(linked.id)
          : `ws_${eventCycleId}_${id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60)}`.slice(0, 95);
        const resolved = resolveLiveWorkshopConfig(
          {
            ...(linked || {}),
            id: configId,
            eventCycleId,
            sessionId: id,
            groupId: cleanSession.groupId,
            workshopName: cleanSession.subject,
            workshopNameEn: linked?.workshopNameEn || resolveEnglishWorkshopName(cleanSession.subject, s.subjectEn),
            instructor: cleanSession.instructor,
            instructorId: cleanSession.instructorId,
            instructorRole: cleanSession.instructorRole,
            day: cleanSession.day,
            sessionDate: cleanSession.sessionDate,
            startTime: cleanSession.startTime,
            endTime: cleanSession.endTime,
            closeTime: cleanSession.closeTime,
            periodOrder: Number.isInteger(Number(linked?.periodOrder))
              ? Number(linked?.periodOrder)
              : Math.max(1, Number(cleanSession.order || 1)),
            maxScore: typeof linked?.maxScore === 'number' && linked.maxScore > 0 ? linked.maxScore : 10,
            enabled: typeof linked?.enabled === 'boolean' ? linked.enabled : true,
            createdAt: linked?.createdAt || nowIso,
            updatedAt: nowIso,
          },
          [cleanSession],
          instructors,
          controlDoc,
          countdownDoc
        );
        writes.push({
          update: {
            name: `${basePath}/feedbackConfigs/${encodeURIComponent(configId)}`,
            fields: toFsFields(resolved),
          },
        });
      }

      const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header('authorization'));
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, session: cleanSession });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save schedule session.' });
    }
  });

  app.delete('/api/admin/schedule/sessions/:id', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const sessId = String(req.params.id || '').trim();
      if (!sessId || /[/\\]/.test(sessId)) return res.status(400).json({ error: 'Invalid session ID.' });
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/scheduleSessions/${encodeURIComponent(sessId)}` }],
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete session.' });
    }
  });

  app.post('/api/admin/schedule/import', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const { entries, mode } = (req.body || {}) as {
        entries?: Array<Record<string, any>>;
        mode?: 'replace' | 'merge';
      };
      if (!Array.isArray(entries)) return res.status(400).json({ error: 'Entries array is required.' });

      const [existingGroups, existingSessions] = await Promise.all([
        listFsCollection('scheduleGroups'),
        listFsCollection('scheduleSessions'),
      ]);

      const { basePath } = getFirestoreBase();
      const writes: any[] = [];
      const nowIso = new Date().toISOString();
      const colors = ['amber', 'purple', 'emerald', 'cyan', 'rose', 'blue', 'indigo', 'teal'];

      if (mode === 'replace') {
        for (const s of existingSessions) {
          if (s._docName) writes.push({ delete: s._docName });
        }
      }

      const groupMap = new Map<string, string>();
      existingGroups.forEach((g) => {
        groupMap.set(String(g.id).trim().toLowerCase(), String(g.id));
        groupMap.set(String(g.name).trim().toLowerCase(), String(g.id));
      });

      let nextOrder = existingGroups.length + 1;
      for (const entry of entries) {
        const rawGrp = String(entry.groupName || '').trim() || 'A';
        const key = rawGrp.toLowerCase();
        let targetGroupId = groupMap.get(key);
        if (!targetGroupId) {
          targetGroupId = rawGrp.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24) || `G${nextOrder}`;
          if (groupMap.has(targetGroupId.toLowerCase())) {
            targetGroupId = `G${Date.now().toString(36).slice(-4)}_${nextOrder}`;
          }
          groupMap.set(key, targetGroupId);
          groupMap.set(targetGroupId.toLowerCase(), targetGroupId);
          writes.push({
            update: {
              name: `${basePath}/scheduleGroups/${encodeURIComponent(targetGroupId)}`,
              fields: toFsFields({
                id: targetGroupId,
                name: rawGrp,
                color: colors[(nextOrder - 1) % colors.length],
                order: nextOrder++,
                updatedAt: nowIso,
              }),
            },
          });
        }

        const sessId = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
        writes.push({
          update: {
            name: `${basePath}/scheduleSessions/${encodeURIComponent(sessId)}`,
            fields: toFsFields({
              id: sessId,
              groupId: targetGroupId,
              subject: String(entry.subject || '').trim() || 'Session',
              instructor: String(entry.instructor || '').trim(),
              day: String(entry.day || 'techvibe').trim(),
              startTime: String(entry.startTime || '09:00').trim(),
              endTime: String(entry.endTime || '10:00').trim(),
              notes: String(entry.notes || '').trim(),
              isBreak: Boolean(entry.isBreak),
              order: 100,
              createdAt: nowIso,
              updatedAt: nowIso,
            }),
          },
        });
      }

      const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header('authorization'));
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to apply imported schedule.' });
    }
  });

  app.post('/api/admin/subjects', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const subj = (req.body || {}) as Record<string, any>;
      const id = String(subj.id || '').trim() || `subj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const cleanSubj: Record<string, any> = {
        id,
        name: String(subj.name || '').trim(),
        nameEn: String(subj.nameEn || '').trim(),
        description: String(subj.description || '').trim(),
        descriptionEn: String(subj.descriptionEn || '').trim(),
        instructor: String(subj.instructor || '').trim(),
        lab: String(subj.lab || '').trim(),
        skills: Array.isArray(subj.skills) ? subj.skills.filter(Boolean).slice(0, 20) : [],
        tools: Array.isArray(subj.tools) ? subj.tools.filter(Boolean).slice(0, 20) : [],
        color: subj.color || 'cyan',
        icon: subj.icon || 'code',
        order: Number.isFinite(Number(subj.order)) ? Number(subj.order) : 1,
        createdAt: subj.createdAt || nowIso,
        updatedAt: nowIso,
      };
      if (!cleanSubj.name) return res.status(400).json({ error: 'Subject name is required.' });
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/subjects/${encodeURIComponent(id)}`, fields: toFsFields(cleanSubj) } }],
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, subject: cleanSubj });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save subject.' });
    }
  });

  app.delete('/api/admin/subjects/all', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const existing = await listFsCollection('subjects');
      const writes = existing.filter((d) => d._docName).map((d) => ({ delete: d._docName }));
      if (writes.length > 0) {
        const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header('authorization'));
        if (!result.ok) return res.status(502).json({ error: result.error });
      }
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to remove all subjects.' });
    }
  });

  app.post('/api/admin/subjects/replace', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const items = Array.isArray((req.body || {}).subjects) ? (req.body || {}).subjects : [];
      const existing = await listFsCollection('subjects');
      const { basePath } = getFirestoreBase();
      const nowIso = new Date().toISOString();
      const writes: any[] = existing.filter((d) => d._docName).map((d) => ({ delete: d._docName }));
      items.forEach((item: any, idx: number) => {
        const sid = String(item.id || `subj_${Date.now().toString(36)}_${idx}`);
        writes.push({
          update: {
            name: `${basePath}/subjects/${encodeURIComponent(sid)}`,
            fields: toFsFields({ ...item, id: sid, order: idx + 1, createdAt: item.createdAt || nowIso, updatedAt: nowIso }),
          },
        });
      });
      const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header('authorization'));
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to replace subjects.' });
    }
  });

  app.post('/api/admin/subjects/reorder', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const items = Array.isArray((req.body || {}).subjects) ? (req.body || {}).subjects : [];
      const { basePath } = getFirestoreBase();
      const nowIso = new Date().toISOString();
      const writes = items.map((s: any, idx: number) => {
        const copy = { ...s, order: idx + 1, updatedAt: nowIso };
        delete copy._docName;
        return {
          update: {
            name: `${basePath}/subjects/${encodeURIComponent(String(s.id))}`,
            fields: toFsFields(copy),
          },
        };
      });
      if (writes.length > 0) {
        const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header('authorization'));
        if (!result.ok) return res.status(502).json({ error: result.error });
      }
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to reorder subjects.' });
    }
  });

  app.delete('/api/admin/subjects/:id', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const subjId = String(req.params.id || '').trim();
      if (!subjId || /[/\\]/.test(subjId)) return res.status(400).json({ error: 'Invalid subject ID.' });
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/subjects/${encodeURIComponent(subjId)}` }],
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete subject.' });
    }
  });

  // -------------------------------------------------------------------------
  // Registration Config, Feedback Control, & Schedule Sync (Dynamic Start-Time)
  // -------------------------------------------------------------------------
  app.put('/api/admin/registration-config', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const body = req.body as {
        registrationOpen?: boolean;
        registrationDeadline?: string | null;
        activeCycleId?: string;
        eventName?: string;
        eventNameAr?: string;
      };

      const existing = (await fetchFsDoc('adminSettings/eventConfig')) || {};
      const updatedAt = new Date().toISOString();

      let deadlineStr: string | null =
        body.registrationDeadline === undefined
          ? existing.registrationDeadline ?? null
          : body.registrationDeadline;
      let deadlineMs: number | null =
        typeof existing.registrationDeadlineMs === 'number' ? existing.registrationDeadlineMs : null;

      if (body.registrationDeadline !== undefined) {
        if (body.registrationDeadline === null || body.registrationDeadline === '') {
          deadlineStr = null;
          deadlineMs = null;
        } else {
          const parsedMs = Date.parse(String(body.registrationDeadline));
          if (!Number.isFinite(parsedMs)) {
            return res.status(400).json({ error: 'Invalid registration deadline date/time.' });
          }
          deadlineStr = new Date(parsedMs).toISOString();
          deadlineMs = parsedMs;
        }
      }

      const nextConfig = {
        registrationOpen:
          typeof body.registrationOpen === 'boolean'
            ? body.registrationOpen
            : typeof existing.registrationOpen === 'boolean'
            ? existing.registrationOpen
            : true,
        registrationDeadline: deadlineStr,
        registrationDeadlineMs: deadlineMs,
        activeCycleId:
          (body.activeCycleId || '').trim() || existing.activeCycleId || 'cycle_2026_1',
        eventName: normalizeEventTitle(
          (body.eventName || '').trim() || existing.eventName || 'techvibe'
        ),
        eventNameAr: normalizeEventTitle(
          (body.eventNameAr || '').trim() || existing.eventNameAr || 'techvibe'
        ),
        updatedAt,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/adminSettings/eventConfig`, fields: toFsFields(nextConfig) } }],
        authCheck.proofHash,
        req.header('authorization')
      );

      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to update event config.' });
      }
      return res.json({ success: true, config: nextConfig });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update event config.' });
    }
  });

  app.put('/api/admin/feedback/control', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const body = req.body as {
        status?: 'enabled' | 'disabled' | 'closed';
        eventCycleId?: string;
        eventName?: string;
        eventNameAr?: string;
        eventDate?: string;
        timezoneOffsetMinutes?: number;
        requireAttendancePresent?: boolean;
        requireClosingDeadline?: boolean;
        evaluationQuestions?: any[];
      };

      const existing = (await fetchFsDoc('adminSettings/feedbackControl')) || {};
      const eventCfg = (await fetchFsDoc('adminSettings/eventConfig')) || {};
      const updatedAt = new Date().toISOString();

      const status =
        body.status === 'enabled' || body.status === 'disabled' || body.status === 'closed'
          ? body.status
          : existing.status || 'enabled';

      const eventDate =
        (body.eventDate || '').trim() || existing.eventDate || new Date().toISOString().slice(0, 10);

      const tzOffset =
        typeof body.timezoneOffsetMinutes === 'number' && Number.isFinite(body.timezoneOffsetMinutes)
          ? Math.trunc(body.timezoneOffsetMinutes)
          : typeof existing.timezoneOffsetMinutes === 'number'
          ? existing.timezoneOffsetMinutes
          : 120;

      const nextControl: Record<string, any> = {
        status,
        eventCycleId:
          (body.eventCycleId || '').trim() ||
          existing.eventCycleId ||
          eventCfg.activeCycleId ||
          'cycle_2026_1',
        eventName: normalizeEventTitle(
          (body.eventName || '').trim() || existing.eventName || eventCfg.eventName || 'techvibe'
        ),
        eventNameAr: normalizeEventTitle(
          (body.eventNameAr || '').trim() ||
            existing.eventNameAr ||
            eventCfg.eventNameAr ||
            'techvibe'
        ),
        eventDate,
        timezoneOffsetMinutes: tzOffset,
        requireAttendancePresent:
          typeof body.requireAttendancePresent === 'boolean'
            ? body.requireAttendancePresent
            : Boolean(existing.requireAttendancePresent),
        requireClosingDeadline:
          typeof body.requireClosingDeadline === 'boolean'
            ? body.requireClosingDeadline
            : Boolean(existing.requireClosingDeadline),
        evaluationQuestions:
          body.evaluationQuestions !== undefined
            ? sanitizeEvaluationQuestions(body.evaluationQuestions)
            : sanitizeEvaluationQuestions(existing.evaluationQuestions),
        updatedAt,
      };

      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        {
          update: {
            name: `${basePath}/adminSettings/feedbackControl`,
            fields: toFsFields(nextControl),
          },
        },
      ];

      // Recompute unlock/close timestamps on feedbackConfigs whenever schedule date, tz, or auto-close setting changes
      if (body.eventDate || body.timezoneOffsetMinutes !== undefined || body.requireClosingDeadline !== undefined) {
        const [configs, sessions, instructors] = await Promise.all([
          listFsCollection('feedbackConfigs'),
          listFsCollection('scheduleSessions'),
          listFsCollection('instructors'),
        ]);
        for (const cfg of configs) {
          const resolved = resolveLiveWorkshopConfig(cfg, sessions, instructors, nextControl, null);
          resolved.updatedAt = updatedAt;
          writes.push({
            update: {
              name: `${basePath}/feedbackConfigs/${encodeURIComponent(String(cfg.id))}`,
              fields: toFsFields(resolved),
            },
          });
        }
      }

      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to update feedback controls.' });
      }
      return res.json({ success: true, control: nextControl });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update feedback control.' });
    }
  });

  app.get('/api/admin/feedback/questions', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const existing = (await fetchFsDoc('adminSettings/feedbackControl')) || {};
      return res.json({
        questions: sanitizeEvaluationQuestions(existing.evaluationQuestions),
        requireClosingDeadline: Boolean(existing.requireClosingDeadline),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load evaluation questions.' });
    }
  });

  app.put('/api/admin/feedback/questions', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const existing = (await fetchFsDoc('adminSettings/feedbackControl')) || {};
      const cleaned = { ...existing };
      delete cleaned._docName;
      const questions = sanitizeEvaluationQuestions(req.body?.questions);
      const updatedAt = new Date().toISOString();
      const nextControl = {
        status: cleaned.status || 'enabled',
        eventCycleId: cleaned.eventCycleId || 'cycle_2026_1',
        eventName: cleaned.eventName || 'techvibe',
        eventNameAr: cleaned.eventNameAr || 'techvibe',
        eventDate: cleaned.eventDate || new Date().toISOString().slice(0, 10),
        timezoneOffsetMinutes: typeof cleaned.timezoneOffsetMinutes === 'number' ? cleaned.timezoneOffsetMinutes : 120,
        requireAttendancePresent: Boolean(cleaned.requireAttendancePresent),
        requireClosingDeadline:
          typeof req.body?.requireClosingDeadline === 'boolean'
            ? req.body.requireClosingDeadline
            : Boolean(cleaned.requireClosingDeadline),
        evaluationQuestions: questions,
        updatedAt,
      };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/adminSettings/feedbackControl`, fields: toFsFields(nextControl) } }],
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error || 'Failed to save questions.' });
      return res.json({ success: true, questions, control: nextControl });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save evaluation questions.' });
    }
  });

  app.post('/api/admin/feedback/sync-schedule', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const { eventDate: bodyDate, timezoneOffsetMinutes: bodyTz } = (req.body || {}) as {
        eventDate?: string;
        timezoneOffsetMinutes?: number;
      };

      const [controlDoc, countdownDoc, sessions, groups, subjects, instructors, existingConfigs, existingSubmissions] =
        await Promise.all([
          fetchFsDoc('adminSettings/feedbackControl'),
          fetchFsDoc('adminSettings/countdownConfig'),
          listFsCollection('scheduleSessions'),
          listFsCollection('scheduleGroups'),
          listFsCollection('subjects'),
          listFsCollection('instructors'),
          listFsCollection('feedbackConfigs'),
          listFsCollection('feedbackSubmissions'),
        ]);

      const eventCycleId = controlDoc?.eventCycleId || 'cycle_2026_1';
      let defaultDate = new Date().toISOString().slice(0, 10);
      if (countdownDoc?.year && countdownDoc?.month && countdownDoc?.day) {
        defaultDate = `${countdownDoc.year}-${String(countdownDoc.month).padStart(2, '0')}-${String(countdownDoc.day).padStart(2, '0')}`;
      }
      const eventDate = (bodyDate || '').trim() || controlDoc?.eventDate || defaultDate;
      const tzOffset =
        typeof bodyTz === 'number' && Number.isFinite(bodyTz)
          ? Math.trunc(bodyTz)
          : typeof controlDoc?.timezoneOffsetMinutes === 'number'
          ? controlDoc.timezoneOffsetMinutes
          : typeof countdownDoc?.timezoneOffsetMinutes === 'number'
          ? countdownDoc.timezoneOffsetMinutes
          : 120;

      const groupLookup = new Map<string, string>();
      const groupDisplayLookup = new Map<string, string>();
      for (const g of groups) {
        const gId = String(g.id || '').trim();
        const gName = String(g.name || gId).trim();
        if (!gId) continue;
        groupDisplayLookup.set(gId, gName || gId);
        groupLookup.set(gId.toLowerCase(), gId);
        if (gName) {
          groupLookup.set(gName.toLowerCase(), gId);
          groupLookup.set(normalizeGroupAlias(gName), gId);
        }
        groupLookup.set(normalizeGroupAlias(gId), gId);
      }

      const subjectLookup = new Map<string, { nameEn: string; instructor: string }>();
      for (const subj of subjects) {
        const sName = String(subj.name || '').trim().toLowerCase();
        const sNameEn = String(subj.nameEn || '').trim();
        const sInstr = String(subj.instructor || '').trim();
        if (sName) subjectLookup.set(sName, { nameEn: sNameEn, instructor: sInstr });
        if (sNameEn) subjectLookup.set(sNameEn.toLowerCase(), { nameEn: sNameEn, instructor: sInstr });
      }

      const nonBreakSessions = sessions.filter((s) => !s.isBreak && String(s.subject || '').trim());
      if (nonBreakSessions.length === 0) {
        return res.status(404).json({
          error: 'NO_SESSIONS_FOUND',
          message: 'No non-break workshop sessions were found in the active schedule.',
          stats: {
            uniqueWorkshopsDetected: 0,
            sessionsDetected: 0,
            syncedCount: 0,
            createdCount: 0,
            updatedCount: 0,
            groupsDetected: groups.length,
            detectedGroupNames: groups.map((g) => String(g.name || g.id)),
            failedCount: 0,
            failedRecords: [],
            syncedAt: new Date().toISOString(),
          },
        });
      }

      const slotsByDay = new Map<string, string[]>();
      for (const s of nonBreakSessions) {
        const dayKey = String(s.day || 'techvibe').trim();
        const timeSlot = `${String(s.startTime || '08:00').trim()}|${String(s.endTime || '09:00').trim()}`;
        if (!slotsByDay.has(dayKey)) slotsByDay.set(dayKey, []);
        const list = slotsByDay.get(dayKey)!;
        if (!list.includes(timeSlot)) list.push(timeSlot);
      }
      for (const [, list] of slotsByDay) {
        list.sort((a, b) => a.localeCompare(b));
      }

      const existingById = new Map<string, Record<string, any>>();
      const existingBySemantic = new Map<string, Record<string, any>>();
      for (const cfg of existingConfigs) {
        if (cfg.id) existingById.set(String(cfg.id), cfg);
        const cfgGroupCanon =
          groupLookup.get(String(cfg.groupId || '').trim().toLowerCase()) ||
          groupLookup.get(normalizeGroupAlias(String(cfg.groupId || ''))) ||
          String(cfg.groupId || '').trim().toLowerCase();
        const semKeyWithDay = `${cfg.eventCycleId || eventCycleId}|${cfgGroupCanon.toLowerCase()}|${String(cfg.day || '').trim().toLowerCase()}|${String(cfg.startTime || '')}|${String(cfg.workshopName || '').trim().toLowerCase()}`;
        if (!existingBySemantic.has(semKeyWithDay)) existingBySemantic.set(semKeyWithDay, cfg);
        const semKeyNoDay = `${cfg.eventCycleId || eventCycleId}|${cfgGroupCanon.toLowerCase()}|${String(cfg.startTime || '')}|${String(cfg.workshopName || '').trim().toLowerCase()}`;
        if (!existingBySemantic.has(semKeyNoDay)) existingBySemantic.set(semKeyNoDay, cfg);
      }

      const { basePath } = getFirestoreBase();
      const nowIso = new Date().toISOString();
      const writes: any[] = [];
      const syncedConfigs: any[] = [];
      const uniqueWorkshopNames = new Set<string>();
      const detectedGroupKeys = new Set<string>();
      const failedRecords: Array<{ id: string; reason: string }> = [];
      let createdCount = 0;
      let updatedCount = 0;

      if (!controlDoc) {
        writes.push({
          update: {
            name: `${basePath}/adminSettings/feedbackControl`,
            fields: toFsFields({
              status: 'enabled',
              eventCycleId,
              eventName: 'techvibe',
              eventNameAr: 'techvibe',
              eventDate,
              timezoneOffsetMinutes: tzOffset,
              requireAttendancePresent: false,
              updatedAt: nowIso,
            }),
          },
        });
      }

      const seenConfigIds = new Set<string>();
      const seenSemanticSessions = new Set<string>();

      for (const s of nonBreakSessions) {
        try {
          const workshopName = String(s.subject || '').trim();
          const dayStr = String(s.day || 'techvibe').trim();
          const startTime = String(s.startTime || '08:00').trim();
          const endTime = String(s.endTime || '09:00').trim();
          const sessionDate = s.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(String(s.sessionDate).trim())
            ? String(s.sessionDate).trim()
            : '';
          const rawGroup = String(s.groupId || '').trim();

          if (!rawGroup || !workshopName) {
            failedRecords.push({
              id: String(s.id || 'unknown'),
              reason: !rawGroup ? 'Missing group identifier' : 'Missing workshop name',
            });
            continue;
          }

          const canonicalGroupId =
            groupLookup.get(rawGroup.toLowerCase()) ||
            groupLookup.get(normalizeGroupAlias(rawGroup)) ||
            rawGroup;

          const dedupSessionKey = `${canonicalGroupId.toLowerCase()}|${dayStr.toLowerCase()}|${startTime}|${workshopName.toLowerCase()}`;
          if (seenSemanticSessions.has(dedupSessionKey)) continue;
          seenSemanticSessions.add(dedupSessionKey);

          detectedGroupKeys.add(groupDisplayLookup.get(canonicalGroupId) || canonicalGroupId);
          uniqueWorkshopNames.add(workshopName.toLowerCase());

          const daySlots = slotsByDay.get(dayStr) || [];
          const timeSlot = `${startTime}|${endTime}`;
          const periodOrder = Math.max(1, daySlots.indexOf(timeSlot) + 1);

          const cleanSessionId = String(s.id || `${canonicalGroupId}_${periodOrder}`)
            .replace(/[^a-zA-Z0-9_-]/g, '_')
            .slice(0, 60);
          const deterministicId = `ws_${eventCycleId}_${cleanSessionId}`.slice(0, 95);
          const semKeyWithDay = `${eventCycleId}|${canonicalGroupId.toLowerCase()}|${dayStr.toLowerCase()}|${startTime}|${workshopName.toLowerCase()}`;
          const semKeyNoDay = `${eventCycleId}|${canonicalGroupId.toLowerCase()}|${startTime}|${workshopName.toLowerCase()}`;

          const prev =
            existingById.get(deterministicId) ||
            existingBySemantic.get(semKeyWithDay) ||
            (s.id ? existingById.get(`ws_${eventCycleId}_${s.id}`) : undefined) ||
            existingBySemantic.get(semKeyNoDay);

          const finalId = prev?.id ? String(prev.id) : deterministicId;
          if (seenConfigIds.has(finalId)) continue;
          seenConfigIds.add(finalId);

          if (prev) updatedCount++;
          else createdCount++;

          const matchedSubj = subjectLookup.get(workshopName.toLowerCase());
          const resolvedEn =
            prev?.workshopNameEn || matchedSubj?.nameEn || resolveEnglishWorkshopName(workshopName, s.subjectEn);
          const rawInstructor =
            (s.instructor || prev?.instructor || matchedSubj?.instructor || '');
          const instInfo = resolveInstructorRoleAndMatch(
            String(rawInstructor),
            s.instructorId || prev?.instructorId,
            s.instructorRole || prev?.instructorRole,
            instructors
          );

          // Unlock dynamically at scheduled startTime (and compute closing deadline in Africa/Cairo)
          const effectiveAnchorDate = sessionDate || eventDate;
          const unlockTimestamp = parseEventDateAndTimeToUtcMs(effectiveAnchorDate, startTime, tzOffset);
          const closeTime = s.closeTime && /^\d{1,2}:\d{2}$/.test(String(s.closeTime).trim())
            ? String(s.closeTime).trim()
            : prev?.closeTime || '';
          let closeTimestamp: number | null = null;
          if (closeTime) {
            closeTimestamp = parseEventDateAndTimeToUtcMs(effectiveAnchorDate, closeTime, tzOffset);
            if (closeTimestamp <= unlockTimestamp) closeTimestamp += 24 * 60 * 60 * 1000;
          } else if (controlDoc?.requireClosingDeadline && endTime) {
            closeTimestamp = parseEventDateAndTimeToUtcMs(effectiveAnchorDate, endTime, tzOffset);
            if (closeTimestamp <= unlockTimestamp) closeTimestamp += 24 * 60 * 60 * 1000;
          }

          const payload: Record<string, any> = {
            id: finalId,
            eventCycleId,
            sessionId: String(s.id || ''),
            groupId: canonicalGroupId,
            workshopName,
            workshopNameEn: resolvedEn,
            instructor: instInfo.instructorName,
            instructorRole: instInfo.instructorRole,
            day: dayStr,
            startTime,
            endTime,
            periodOrder,
            maxScore: typeof prev?.maxScore === 'number' && prev.maxScore > 0 ? prev.maxScore : 10,
            unlockTimestamp,
            closeTimestamp,
            enabled: typeof prev?.enabled === 'boolean' ? prev.enabled : true,
            createdAt: prev?.createdAt || nowIso,
            updatedAt: nowIso,
          };
          if (closeTime) payload.closeTime = closeTime;
          if (instInfo.instructorId) payload.instructorId = instInfo.instructorId;
          if (sessionDate) payload.sessionDate = sessionDate;

          writes.push({
            update: {
              name: `${basePath}/feedbackConfigs/${encodeURIComponent(finalId)}`,
              fields: toFsFields(payload),
            },
          });
          syncedConfigs.push(payload);
        } catch (recErr: any) {
          failedRecords.push({
            id: String(s.id || 'unknown'),
            reason: recErr?.message || 'Unexpected record processing error',
          });
        }
      }

      const submittedConfigIds = new Set(existingSubmissions.map((sub) => String(sub.workshopConfigId || '')));
      for (const oldCfg of existingConfigs) {
        const oldId = String(oldCfg.id || '');
        if (!oldId || seenConfigIds.has(oldId)) continue;
        const oldCycle = String(oldCfg.eventCycleId || eventCycleId);
        if (oldCycle !== eventCycleId) continue;
        const isScheduleSynced =
          Boolean(String(oldCfg.sessionId || '').trim()) || oldId.startsWith(`ws_${eventCycleId}_seed_`);
        if (isScheduleSynced && !submittedConfigIds.has(oldId)) {
          writes.push({ delete: `${basePath}/feedbackConfigs/${encodeURIComponent(oldId)}` });
        }
      }

      if (syncedConfigs.length === 0) {
        return res.status(422).json({
          error: 'SYNC_PRODUCED_ZERO_RECORDS',
          message: 'Schedule sessions were found but none could be validated for synchronization.',
          stats: {
            uniqueWorkshopsDetected: uniqueWorkshopNames.size,
            sessionsDetected: nonBreakSessions.length,
            syncedCount: 0,
            createdCount: 0,
            updatedCount: 0,
            groupsDetected: detectedGroupKeys.size,
            detectedGroupNames: Array.from(detectedGroupKeys).sort(),
            failedCount: failedRecords.length,
            failedRecords,
            syncedAt: nowIso,
          },
        });
      }

      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to sync feedback configs.' });
      }

      return res.json({
        success: true,
        count: syncedConfigs.length,
        stats: {
          uniqueWorkshopsDetected: uniqueWorkshopNames.size,
          sessionsDetected: syncedConfigs.length,
          syncedCount: syncedConfigs.length,
          createdCount,
          updatedCount,
          groupsDetected: detectedGroupKeys.size,
          detectedGroupNames: Array.from(detectedGroupKeys).sort(),
          failedCount: failedRecords.length,
          failedRecords,
          syncedAt: nowIso,
        },
        configs: syncedConfigs,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to sync schedule workshops.' });
    }
  });

  app.put('/api/admin/feedback/config', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const body = req.body as Record<string, any>;
      const workshopName = String(body.workshopName || '').trim();
      const groupId = String(body.groupId || '').trim();
      const maxScore = Number(body.maxScore);
      const periodOrder = Number(body.periodOrder ?? 1);
      const startTime = String(body.startTime || '08:00').trim();
      const endTime = String(body.endTime || '09:00').trim();

      if (!workshopName || !groupId) {
        return res.status(400).json({ error: 'Workshop name and group ID are required.' });
      }
      if (!Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 1000) {
        return res.status(400).json({ error: 'Maximum score must be greater than 0 and <= 1000.' });
      }

      const [controlDoc, countdownDoc, instructors] = await Promise.all([
        fetchFsDoc('adminSettings/feedbackControl'),
        fetchFsDoc('adminSettings/countdownConfig'),
        listFsCollection('instructors'),
      ]);

      const eventCycleId =
        String(body.eventCycleId || '').trim() || controlDoc?.eventCycleId || 'cycle_2026_1';
      const nowIso = new Date().toISOString();

      const configId =
        String(body.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 95) ||
        `ws_${eventCycleId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

      const existing = await fetchFsDoc(`feedbackConfigs/${encodeURIComponent(configId)}`);
      const instInfo = resolveInstructorRoleAndMatch(
        String(body.instructor ?? existing?.instructor ?? ''),
        String(body.instructorId ?? existing?.instructorId ?? ''),
        String(body.instructorRole ?? existing?.instructorRole ?? ''),
        instructors
      );

      let defaultDate = controlDoc?.eventDate || new Date().toISOString().slice(0, 10);
      if (!controlDoc?.eventDate && countdownDoc?.year && countdownDoc?.month && countdownDoc?.day) {
        defaultDate = `${countdownDoc.year}-${String(countdownDoc.month).padStart(2, '0')}-${String(countdownDoc.day).padStart(2, '0')}`;
      }
      const sessionDate = body.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(String(body.sessionDate).trim())
        ? String(body.sessionDate).trim()
        : existing?.sessionDate || '';

      const tzOffset =
        typeof controlDoc?.timezoneOffsetMinutes === 'number' ? controlDoc.timezoneOffsetMinutes : 120;

      const computedUnlock = parseEventDateAndTimeToUtcMs(sessionDate || defaultDate, startTime, tzOffset);
      const unlockTimestamp =
        typeof body.unlockTimestamp === 'number' && Number.isFinite(body.unlockTimestamp) && body.unlockTimestamp >= 0
          ? body.unlockTimestamp
          : computedUnlock;

      const closeTime =
        body.closeTime !== undefined
          ? String(body.closeTime || '').trim()
          : String(existing?.closeTime || '').trim();
      let closeTimestamp: number | null =
        typeof body.closeTimestamp === 'number' && Number.isFinite(body.closeTimestamp)
          ? body.closeTimestamp
          : null;
      if (closeTimestamp === null && closeTime && /^\d{1,2}:\d{2}$/.test(closeTime)) {
        closeTimestamp = parseEventDateAndTimeToUtcMs(sessionDate || defaultDate, closeTime, tzOffset);
        if (closeTimestamp <= unlockTimestamp) closeTimestamp += 24 * 60 * 60 * 1000;
      } else if (closeTimestamp === null && controlDoc?.requireClosingDeadline && endTime) {
        closeTimestamp = parseEventDateAndTimeToUtcMs(sessionDate || defaultDate, endTime, tzOffset);
        if (closeTimestamp <= unlockTimestamp) closeTimestamp += 24 * 60 * 60 * 1000;
      }

      const payload: Record<string, any> = {
        id: configId,
        eventCycleId,
        sessionId: String(body.sessionId || existing?.sessionId || '').trim(),
        groupId,
        workshopName,
        workshopNameEn: String(body.workshopNameEn ?? existing?.workshopNameEn ?? '').trim(),
        instructor: instInfo.instructorName,
        instructorRole: instInfo.instructorRole,
        day: String(body.day || existing?.day || 'Day 1').trim(),
        startTime,
        endTime,
        periodOrder: Number.isInteger(periodOrder) && periodOrder >= 0 ? periodOrder : 1,
        maxScore: Math.round(maxScore * 100) / 100,
        unlockTimestamp,
        closeTimestamp,
        enabled: typeof body.enabled === 'boolean' ? body.enabled : true,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      if (closeTime) payload.closeTime = closeTime;
      if (instInfo.instructorId) payload.instructorId = instInfo.instructorId;
      if (sessionDate) payload.sessionDate = sessionDate;

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/feedbackConfigs/${encodeURIComponent(configId)}`, fields: toFsFields(payload) } }],
        authCheck.proofHash,
        req.header('authorization')
      );

      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to save workshop feedback configuration.' });
      }
      return res.json({ success: true, config: payload });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save feedback config.' });
    }
  });

  app.delete('/api/admin/feedback/config/:id', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const configId = (req.params.id || '').trim();
      if (!configId || /[/\\]/.test(configId)) {
        return res.status(400).json({ error: 'Invalid config ID.' });
      }

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/feedbackConfigs/${encodeURIComponent(configId)}` }],
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to delete feedback config.' });
      }
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete feedback config.' });
    }
  });

  app.post('/api/admin/feedback/workshop-engineer', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const body = (req.body || {}) as {
        workshopName?: string;
        workshopNameEn?: string;
        engineerName?: string;
        engineerId?: string;
        engineerRole?: 'teacher' | 'young_instructor';
        groupAssignments?: Array<{
          configId?: string;
          sessionId?: string;
          groupId: string;
          startTime?: string;
          endTime?: string;
          periodOrder?: number;
          enabled?: boolean;
        }>;
      };

      const targetName = String(body.workshopName || '').trim();
      const targetNameEn = String(body.workshopNameEn || '').trim();
      const engineerNameInput = String(body.engineerName || '').trim();
      if (!targetName) {
        return res.status(400).json({ error: 'Workshop name is required.' });
      }
      if (!engineerNameInput) {
        return res.status(400).json({ error: 'Engineer/instructor name is required.' });
      }

      const [controlDoc, countdownDoc, subjects, sessions, configs, instructors] = await Promise.all([
        fetchFsDoc('adminSettings/feedbackControl'),
        fetchFsDoc('adminSettings/countdownConfig'),
        listFsCollection('subjects'),
        listFsCollection('scheduleSessions'),
        listFsCollection('feedbackConfigs'),
        listFsCollection('instructors'),
      ]);

      const instInfo = resolveInstructorRoleAndMatch(
        engineerNameInput,
        body.engineerId,
        body.engineerRole,
        instructors
      );

      let defaultDate = controlDoc?.eventDate || new Date().toISOString().slice(0, 10);
      if (!controlDoc?.eventDate && countdownDoc?.year && countdownDoc?.month && countdownDoc?.day) {
        defaultDate = `${countdownDoc.year}-${String(countdownDoc.month).padStart(2, '0')}-${String(countdownDoc.day).padStart(2, '0')}`;
      }
      const tzOffset =
        typeof controlDoc?.timezoneOffsetMinutes === 'number' ? controlDoc.timezoneOffsetMinutes : 120;

      const normTarget = targetName.toLowerCase();
      const normTargetEn = targetNameEn.toLowerCase();
      const matchesWorkshop = (nameVal: unknown, nameEnVal?: unknown) => {
        const a = String(nameVal || '').trim().toLowerCase();
        const b = String(nameEnVal || '').trim().toLowerCase();
        return (
          (a && (a === normTarget || (normTargetEn && a === normTargetEn))) ||
          (b && (b === normTarget || (normTargetEn && b === normTargetEn)))
        );
      };

      const assignmentByConfigId = new Map<string, NonNullable<typeof body.groupAssignments>[number]>();
      const assignmentBySessionId = new Map<string, NonNullable<typeof body.groupAssignments>[number]>();
      if (Array.isArray(body.groupAssignments)) {
        for (const ga of body.groupAssignments) {
          if (ga.configId) assignmentByConfigId.set(String(ga.configId), ga);
          if (ga.sessionId) assignmentBySessionId.set(String(ga.sessionId), ga);
        }
      }

      const { basePath } = getFirestoreBase();
      const nowIso = new Date().toISOString();
      const writes: any[] = [];
      let updatedSubjects = 0;
      let updatedSessions = 0;
      let updatedConfigs = 0;

      for (const subj of subjects) {
        if (!matchesWorkshop(subj.name, subj.nameEn)) continue;
        const cleanSubj = { ...subj };
        delete cleanSubj._docName;
        const payload = {
          ...cleanSubj,
          instructor: instInfo.instructorName,
          updatedAt: nowIso,
        };
        writes.push({
          update: {
            name: `${basePath}/subjects/${encodeURIComponent(String(subj.id))}`,
            fields: toFsFields(payload),
          },
        });
        updatedSubjects++;
      }

      for (const sess of sessions) {
        if (sess.isBreak) continue;
        const sid = String(sess.id || '');
        const override = assignmentBySessionId.get(sid);
        if (!override && !matchesWorkshop(sess.subject, sess.subjectEn)) continue;
        const cleanSess = { ...sess };
        delete cleanSess._docName;
        const nextGroup = override?.groupId ? String(override.groupId).trim() : String(cleanSess.groupId || '');
        const nextStart = override?.startTime ? String(override.startTime).trim() : String(cleanSess.startTime || '08:00');
        const nextEnd = override?.endTime ? String(override.endTime).trim() : String(cleanSess.endTime || '09:00');
        const payload: Record<string, any> = {
          ...cleanSess,
          groupId: nextGroup,
          startTime: nextStart,
          endTime: nextEnd,
          instructor: instInfo.instructorName,
          instructorRole: instInfo.instructorRole,
          updatedAt: nowIso,
        };
        if (instInfo.instructorId) payload.instructorId = instInfo.instructorId;
        writes.push({
          update: {
            name: `${basePath}/scheduleSessions/${encodeURIComponent(sid)}`,
            fields: toFsFields(payload),
          },
        });
        updatedSessions++;
      }

      for (const cfg of configs) {
        const cid = String(cfg.id || '');
        const override =
          assignmentByConfigId.get(cid) ||
          (cfg.sessionId ? assignmentBySessionId.get(String(cfg.sessionId)) : undefined);
        if (!override && !matchesWorkshop(cfg.workshopName, cfg.workshopNameEn)) continue;
        const cleanCfg = { ...cfg };
        delete cleanCfg._docName;
        const nextGroup = override?.groupId ? String(override.groupId).trim() : String(cleanCfg.groupId || '');
        const nextStart = override?.startTime ? String(override.startTime).trim() : String(cleanCfg.startTime || '08:00');
        const nextEnd = override?.endTime ? String(override.endTime).trim() : String(cleanCfg.endTime || '09:00');
        const nextPeriod =
          typeof override?.periodOrder === 'number' && Number.isInteger(override.periodOrder)
            ? override.periodOrder
            : cleanCfg.periodOrder;
        const nextEnabled =
          typeof override?.enabled === 'boolean' ? override.enabled : cleanCfg.enabled;
        const dateAnchor = cleanCfg.sessionDate || defaultDate;
        const unlockTimestamp = parseEventDateAndTimeToUtcMs(dateAnchor, nextStart, tzOffset);
        const payload: Record<string, any> = {
          ...cleanCfg,
          groupId: nextGroup,
          startTime: nextStart,
          endTime: nextEnd,
          periodOrder: nextPeriod,
          enabled: nextEnabled,
          unlockTimestamp,
          instructor: instInfo.instructorName,
          instructorRole: instInfo.instructorRole,
          updatedAt: nowIso,
        };
        if (instInfo.instructorId) payload.instructorId = instInfo.instructorId;
        writes.push({
          update: {
            name: `${basePath}/feedbackConfigs/${encodeURIComponent(cid)}`,
            fields: toFsFields(payload),
          },
        });
        updatedConfigs++;
      }

      if (writes.length === 0) {
        return res.status(404).json({ error: 'No matching workshop records found to update.' });
      }

      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to propagate workshop engineer assignment.' });
      }

      return res.json({
        success: true,
        engineerName: instInfo.instructorName,
        engineerRole: instInfo.instructorRole,
        updatedSubjects,
        updatedSessions,
        updatedConfigs,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update workshop engineer.' });
    }
  });

  // Protected Admin Lists for Submissions, Certificates & Cycles
  app.get('/api/admin/feedback/submissions', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const docs = await listFsCollection('feedbackSubmissions');
      const cleaned = docs
        .map((d) => {
          const c = { ...d };
          delete c._docName;
          return c;
        })
        .sort((a, b) => Date.parse(String(b.submittedAt || '0')) - Date.parse(String(a.submittedAt || '0')));
      return res.json({ submissions: cleaned });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load submissions.' });
    }
  });

  app.get('/api/admin/certificates', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const docs = await listFsCollection('certificates');
      const cleaned = docs
        .map((d) => {
          const c = { ...d };
          delete c._docName;
          return c;
        })
        .sort((a, b) => Date.parse(String(b.issuedAt || '0')) - Date.parse(String(a.issuedAt || '0')));
      return res.json({ certificates: cleaned });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load certificates.' });
    }
  });

  app.get('/api/admin/event-cycles', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const docs = await listFsCollection('eventCycles');
      const cleaned = docs
        .map((d) => {
          const c = { ...d };
          delete c._docName;
          return c;
        })
        .sort((a, b) => Date.parse(String(b.archivedAt || '0')) - Date.parse(String(a.archivedAt || '0')));
      return res.json({ cycles: cleaned });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load event cycles.' });
    }
  });

  app.post('/api/admin/event-cycle/archive', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const { nextCycleName, nextEventName, nextEventNameAr, nextEventDate } = req.body as {
        nextCycleName?: string;
        nextEventName?: string;
        nextEventNameAr?: string;
        nextEventDate?: string;
      };

      const [students, attendance, feedbackSubs, certificates, eventCfg, feedbackCtrl] =
        await Promise.all([
          listFsCollection('students'),
          listFsCollection('attendance'),
          listFsCollection('feedbackSubmissions'),
          listFsCollection('certificates'),
          fetchFsDoc('adminSettings/eventConfig'),
          fetchFsDoc('adminSettings/feedbackControl'),
        ]);

      const currentCycleId =
        eventCfg?.activeCycleId || feedbackCtrl?.eventCycleId || 'cycle_2026_1';
      const nowIso = new Date().toISOString();
      const archiveId = `${currentCycleId}_${Date.now().toString(36)}`;

      const groupBreakdown: Record<string, number> = {};
      let present = 0;
      let absent = 0;
      for (const st of students) {
        const g = String(st.group || 'A');
        groupBreakdown[g] = (groupBreakdown[g] || 0) + 1;
        if (st.attendanceStatus === 'present') present++;
        if (st.attendanceStatus === 'absent') absent++;
      }

      const archiveSnapshot = {
        id: archiveId,
        cycleName: (nextCycleName || currentCycleId).trim(),
        eventName: normalizeEventTitle(eventCfg?.eventName || feedbackCtrl?.eventName || 'techvibe'),
        archivedAt: nowIso,
        totalRegistered: students.length,
        totalPresent: present,
        totalAbsent: absent,
        totalFeedbackSubmissions: feedbackSubs.filter(
          (f) => !f.eventCycleId || f.eventCycleId === currentCycleId
        ).length,
        totalCertificatesIssued: certificates.filter(
          (c) => !c.eventCycleId || c.eventCycleId === currentCycleId
        ).length,
        groupBreakdown,
      };

      const nextCycleId = `cycle_${Date.now().toString(36)}`;
      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        {
          update: {
            name: `${basePath}/eventCycles/${encodeURIComponent(archiveId)}`,
            fields: toFsFields(archiveSnapshot),
          },
        },
        {
          update: {
            name: `${basePath}/adminSettings/eventConfig`,
            fields: toFsFields({
              registrationOpen: true,
              registrationDeadline: null,
              registrationDeadlineMs: null,
              activeCycleId: nextCycleId,
              eventName: normalizeEventTitle((nextEventName || '').trim() || eventCfg?.eventName || 'techvibe'),
              eventNameAr: normalizeEventTitle((nextEventNameAr || '').trim() || eventCfg?.eventNameAr || 'techvibe'),
              updatedAt: nowIso,
            }),
          },
        },
        {
          update: {
            name: `${basePath}/adminSettings/feedbackControl`,
            fields: toFsFields({
              status: 'enabled',
              eventCycleId: nextCycleId,
              eventName: normalizeEventTitle((nextEventName || '').trim() || feedbackCtrl?.eventName || 'techvibe'),
              eventNameAr: normalizeEventTitle((nextEventNameAr || '').trim() || feedbackCtrl?.eventNameAr || 'techvibe'),
              eventDate: (nextEventDate || '').trim() || new Date().toISOString().slice(0, 10),
              timezoneOffsetMinutes: feedbackCtrl?.timezoneOffsetMinutes ?? 120,
              requireAttendancePresent: Boolean(feedbackCtrl?.requireAttendancePresent),
              updatedAt: nowIso,
            }),
          },
        },
        {
          update: {
            name: `${basePath}/adminSettings/groupStats`,
            fields: toFsFields({
              groupA: 0,
              groupB: 0,
              groupC: 0,
              groupCounts: {},
              totalRegistered: 0,
              totalPresent: 0,
              totalAbsent: 0,
              updatedAt: nowIso,
            }),
          },
        },
      ];

      for (const st of students) {
        if (st.id) writes.push({ delete: `${basePath}/students/${encodeURIComponent(String(st.id))}` });
      }
      for (const att of attendance) {
        if (att._docName) writes.push({ delete: att._docName });
      }

      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to archive event cycle.' });
      }

      return res.json({
        success: true,
        archive: archiveSnapshot,
        nextCycleId,
        preservedCertificates: certificates.length,
        preservedFeedbackSubmissions: feedbackSubs.length,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Event cycle archive failed.' });
    }
  });

  // -------------------------------------------------------------------------
  // Student Evaluations API (Live Group + Dynamic Start-Time Availability)
  // -------------------------------------------------------------------------
  app.get('/api/student/evaluations', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const cleanStudentId = String(req.query.studentId || '').trim();
      const cleanToken = String(req.query.token || '').trim();
      if (!cleanStudentId || !cleanToken) {
        return res.status(400).json({ error: 'MISSING_FIELDS' });
      }

      const [
        studentDoc,
        feedbackControl,
        eventConfigDoc,
        countdownDoc,
        allConfigs,
        allGroups,
        allSessions,
        allInstructors,
        allSubmissions,
        allCertificates,
      ] = await Promise.all([
        fetchFsDoc(`students/${encodeURIComponent(cleanStudentId)}`),
        fetchFsDoc('adminSettings/feedbackControl'),
        fetchFsDoc('adminSettings/eventConfig'),
        fetchFsDoc('adminSettings/countdownConfig'),
        listFsCollection('feedbackConfigs'),
        listFsCollection('scheduleGroups'),
        listFsCollection('scheduleSessions'),
        listFsCollection('instructors'),
        listFsCollection('feedbackSubmissions'),
        listFsCollection('certificates'),
      ]);

      if (!studentDoc || studentDoc.token !== cleanToken) {
        return res.status(403).json({ error: 'INVALID_STUDENT_CREDENTIALS' });
      }

      const eventCycleId = String(
        feedbackControl?.eventCycleId || eventConfigDoc?.activeCycleId || 'cycle_2026_1'
      );

      const rawRequiredConfigs = resolveRequiredConfigsForStudent(
        allConfigs,
        allGroups,
        String(studentDoc.group || ''),
        eventCycleId
      );

      const requiredConfigs = rawRequiredConfigs.map((cfg) =>
        resolveLiveWorkshopConfig(cfg, allSessions, allInstructors, feedbackControl, countdownDoc)
      );

      const studentSubs = allSubmissions
        .filter(
          (sub) =>
            String(sub.studentId || '').trim() === cleanStudentId &&
            sub.status === 'submitted' &&
            (!sub.eventCycleId || String(sub.eventCycleId) === eventCycleId)
        )
        .map((sub) => {
          const c = { ...sub };
          delete c._docName;
          return c;
        });

      const subIds = new Set(studentSubs.map((s) => String(s.workshopConfigId || '')));
      const completedCount = requiredConfigs.filter((c) => subIds.has(String(c.id || ''))).length;
      const requiredCount = requiredConfigs.length;
      const allCompleted = requiredCount > 0 && completedCount === requiredCount;
      const requirePresent = Boolean(feedbackControl?.requireAttendancePresent);
      const attendanceEligible = !requirePresent || studentDoc.attendanceStatus === 'present';

      const studentCerts = allCertificates
        .filter(
          (cert) =>
            String(cert.studentId || '').trim() === cleanStudentId &&
            (!cert.eventCycleId || String(cert.eventCycleId) === eventCycleId)
        )
        .map((cert) => {
          const c = { ...cert };
          delete c._docName;
          return c;
        });

      const cleanStudent = { ...studentDoc };
      delete cleanStudent._docName;
      const evaluationQuestions = sanitizeEvaluationQuestions(feedbackControl?.evaluationQuestions);

      return res.json({
        student: cleanStudent,
        feedbackControl: feedbackControl || null,
        evaluationQuestions,
        requiredConfigs,
        submissions: studentSubs,
        certificates: studentCerts,
        progress: {
          completedCount,
          requiredCount,
          allCompleted,
          attendanceEligible,
          certificateUnlocked: studentCerts.length > 0,
          certificate: studentCerts[0] || null,
        },
        timezone: 'Africa/Cairo',
        serverTime: Date.now(),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load student evaluations.' });
    }
  });

  // Student Feedback Submission (6-Criteria + Dynamic Start-Time Lock + Anti-Manipulation)
  app.post('/api/student/feedback/submit', async (req, res) => {
    try {
      const { studentId, studentToken, workshopConfigId, ratings, customRatings, comment } = req.body as {
        studentId?: string;
        studentToken?: string;
        workshopConfigId?: string;
        ratings?: {
          clarity?: number;
          subjectKnowledge?: number;
          communication?: number;
          organization?: number;
          questionHandling?: number;
          overallExperience?: number;
        };
        customRatings?: Record<string, number>;
        comment?: string;
      };

      const cleanStudentId = (studentId || '').trim();
      const cleanToken = (studentToken || '').trim();
      const cleanConfigId = (workshopConfigId || '').trim();

      if (!cleanStudentId || !cleanToken || !cleanConfigId) {
        return res.status(400).json({ error: 'MISSING_FIELDS' });
      }

      const [
        studentDoc,
        configDoc,
        feedbackControl,
        eventConfigDoc,
        countdownDoc,
        publishedTemplateDoc,
        proofHash,
        allConfigs,
        allGroups,
        allSessions,
        allInstructors,
        allSubmissions,
        allCertificates,
      ] = await Promise.all([
        fetchFsDoc(`students/${encodeURIComponent(cleanStudentId)}`),
        fetchFsDoc(`feedbackConfigs/${encodeURIComponent(cleanConfigId)}`),
        fetchFsDoc('adminSettings/feedbackControl'),
        fetchFsDoc('adminSettings/eventConfig'),
        fetchFsDoc('adminSettings/countdownConfig'),
        fetchFsDoc('adminSettings/certificatePublished'),
        getServerAdminProofHash(),
        listFsCollection('feedbackConfigs'),
        listFsCollection('scheduleGroups'),
        listFsCollection('scheduleSessions'),
        listFsCollection('instructors'),
        listFsCollection('feedbackSubmissions'),
        listFsCollection('certificates'),
      ]);

      if (!studentDoc || studentDoc.token !== cleanToken) {
        return res.status(403).json({ error: 'INVALID_STUDENT_CREDENTIALS' });
      }
      if (!proofHash) {
        return res.status(503).json({ error: 'SECURITY_UNAVAILABLE' });
      }
      if (feedbackControl && feedbackControl.status !== 'enabled') {
        return res.status(403).json({ error: 'FEEDBACK_CLOSED' });
      }
      if (!configDoc || configDoc.enabled === false) {
        return res.status(404).json({ error: 'WORKSHOP_FEEDBACK_UNAVAILABLE' });
      }

      const resolvedConfig = resolveLiveWorkshopConfig(
        configDoc,
        allSessions,
        allInstructors,
        feedbackControl,
        countdownDoc
      );

      // Verify student's LIVE Firestore group matches workshop's group
      const studentGroupKeys = buildStudentGroupKeys(String(studentDoc.group || ''), allGroups);
      const cfgGroupRaw = String(resolvedConfig.groupId || '').trim().toLowerCase();
      const cfgGroupAlias = normalizeGroupAlias(cfgGroupRaw);
      if (!studentGroupKeys.has(cfgGroupRaw) && !(cfgGroupAlias && studentGroupKeys.has(cfgGroupAlias))) {
        return res.status(403).json({ error: 'GROUP_MISMATCH' });
      }

      // Enforce dynamic start-time unlock & closing deadline (Africa/Cairo)
      const nowMs = Date.now();
      const unlockTs = Number(resolvedConfig.unlockTimestamp || 0);
      if (nowMs < unlockTs) {
        return res.status(403).json({
          error: 'WORKSHOP_NOT_UNLOCKED_YET',
          unlockTimestamp: unlockTs,
          serverTime: nowMs,
        });
      }
      const closeTs =
        typeof resolvedConfig.closeTimestamp === 'number' && Number.isFinite(resolvedConfig.closeTimestamp)
          ? resolvedConfig.closeTimestamp
          : null;
      if (closeTs !== null && (resolvedConfig.closeTime || feedbackControl?.requireClosingDeadline) && nowMs > closeTs) {
        return res.status(403).json({
          error: 'WORKSHOP_EVALUATION_CLOSED',
          closeTimestamp: closeTs,
          serverTime: nowMs,
        });
      }

      // Enforce single submission per (studentId, workshopConfigId)
      const submissionId = `fb_${cleanStudentId}_${cleanConfigId}`
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 95);
      const existingSub = await fetchFsDoc(`feedbackSubmissions/${encodeURIComponent(submissionId)}`);
      if (existingSub) {
        return res.status(409).json({ error: 'ALREADY_SUBMITTED', submission: existingSub });
      }

      // Validate configured evaluation questions (plus backward-compatible 6 criteria)
      const configuredQuestions = sanitizeEvaluationQuestions(feedbackControl?.evaluationQuestions);
      const enabledQuestions = configuredQuestions.filter((q) => q.enabled !== false);
      const mergedInput: Record<string, number> = {};
      if (ratings && typeof ratings === 'object') {
        for (const [k, v] of Object.entries(ratings)) {
          if (Number.isInteger(Number(v))) mergedInput[k] = Number(v);
        }
      }
      if (customRatings && typeof customRatings === 'object') {
        for (const [k, v] of Object.entries(customRatings)) {
          if (Number.isInteger(Number(v))) mergedInput[k] = Number(v);
        }
      }

      const answeredValues: number[] = [];
      const questionAnswers: Array<{ id: string; labelAr: string; labelEn: string; rating: number }> = [];
      const sanitizedCustomRatings: Record<string, number> = {};

      for (const q of enabledQuestions) {
        const val = Number(mergedInput[q.id] ?? (q.coreKey ? mergedInput[q.coreKey] : undefined));
        if (q.required && (!Number.isInteger(val) || val < 1 || val > 5)) {
          return res.status(400).json({ error: 'INVALID_RATINGS', questionId: q.id });
        }
        if (Number.isInteger(val) && val >= 1 && val <= 5) {
          answeredValues.push(val);
          sanitizedCustomRatings[q.id] = val;
          questionAnswers.push({
            id: q.id,
            labelAr: q.labelAr,
            labelEn: q.labelEn,
            rating: val,
          });
        }
      }

      if (answeredValues.length === 0) {
        return res.status(400).json({ error: 'INVALID_RATINGS' });
      }

      const fallbackAvg =
        Math.round((answeredValues.reduce((a, b) => a + b, 0) / answeredValues.length) * 100) / 100;
      const roundedFallback = Math.min(5, Math.max(1, Math.round(fallbackAvg)));
      const pickCore = (key: string) => {
        const v = Number(mergedInput[key]);
        return Number.isInteger(v) && v >= 1 && v <= 5 ? v : roundedFallback;
      };

      const rClarity = pickCore('clarity');
      const rKnowledge = pickCore('subjectKnowledge');
      const rComm = pickCore('communication');
      const rOrg = pickCore('organization');
      const rQuestions = pickCore('questionHandling');
      const rOverall = pickCore('overallExperience');

      const averageRating = fallbackAvg;

      // Completion-based certificate credit (independent of stars given so students stay honest!)
      const configuredMaxScore = Number(resolvedConfig.maxScore || 10);
      const cleanComment = (comment || '').trim().slice(0, 500);
      const computedScore = configuredMaxScore;

      const submittedAt = new Date().toISOString();
      const eventCycleId = String(
        resolvedConfig.eventCycleId ||
          feedbackControl?.eventCycleId ||
          eventConfigDoc?.activeCycleId ||
          'cycle_2026_1'
      );
      const eventName = normalizeEventTitle(
        feedbackControl?.eventName || eventConfigDoc?.eventName || 'techvibe'
      );

      const submissionPayload: Record<string, any> = {
        id: submissionId,
        eventCycleId,
        workshopConfigId: cleanConfigId,
        sessionId: String(resolvedConfig.sessionId || ''),
        workshopName: String(resolvedConfig.workshopName || ''),
        workshopNameEn: String(resolvedConfig.workshopNameEn || ''),
        instructor: String(resolvedConfig.instructor || ''),
        instructorRole: resolvedConfig.instructorRole || 'teacher',
        groupId: String(studentDoc.group),
        studentId: cleanStudentId,
        studentName: String(studentDoc.fullName),
        achievedScore: computedScore,
        maxScore: configuredMaxScore,
        averageRating,
        ratings: {
          clarity: rClarity,
          subjectKnowledge: rKnowledge,
          communication: rComm,
          organization: rOrg,
          questionHandling: rQuestions,
          overallExperience: rOverall,
        },
        customRatings: sanitizedCustomRatings,
        questionAnswers,
        comment: cleanComment,
        attendanceStatusAtSubmit: studentDoc.attendanceStatus || 'not_checked',
        status: 'submitted',
        submittedAt,
        certificateId: '',
      };
      if (resolvedConfig.instructorId) submissionPayload.instructorId = resolvedConfig.instructorId;
      if (resolvedConfig.sessionDate) submissionPayload.sessionDate = resolvedConfig.sessionDate;

      const requiredConfigs = resolveRequiredConfigsForStudent(
        allConfigs,
        allGroups,
        String(studentDoc.group || ''),
        eventCycleId
      );
      if (!requiredConfigs.some((c) => String(c.id) === cleanConfigId)) {
        requiredConfigs.push(resolvedConfig);
      }

      const studentCycleSubs = new Map<string, Record<string, any>>();
      for (const sub of allSubmissions) {
        if (
          String(sub.studentId || '').trim() === cleanStudentId &&
          sub.status === 'submitted' &&
          (!sub.eventCycleId || String(sub.eventCycleId) === eventCycleId)
        ) {
          studentCycleSubs.set(String(sub.workshopConfigId || ''), sub);
        }
      }
      studentCycleSubs.set(cleanConfigId, submissionPayload);

      const completedRequiredConfigs = requiredConfigs.filter((c) =>
        studentCycleSubs.has(String(c.id || ''))
      );
      const requiredCount = requiredConfigs.length;
      const completedCount = completedRequiredConfigs.length;
      const allCompleted = requiredCount > 0 && completedCount === requiredCount;

      const requirePresent = Boolean(feedbackControl?.requireAttendancePresent);
      const attendanceEligible = !requirePresent || studentDoc.attendanceStatus === 'present';

      const deterministicEventCertId = `cert_${eventCycleId}_${cleanStudentId}`
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 95);

      const existingEventCert =
        allCertificates.find(
          (c) =>
            String(c.studentId || '').trim() === cleanStudentId &&
            (!c.eventCycleId || String(c.eventCycleId) === eventCycleId)
        ) || (await fetchFsDoc(`certificates/${encodeURIComponent(deterministicEventCertId)}`));

      let generatedCertificate: any = existingEventCert || null;
      const { basePath } = getFirestoreBase();
      const writes: any[] = [];

      if (allCompleted && attendanceEligible) {
        const finalCertId = String(existingEventCert?.id || deterministicEventCertId);
        submissionPayload.certificateId = finalCertId;

        if (!existingEventCert) {
          const totalAchieved = completedRequiredConfigs.reduce((acc, cfg) => {
            const sub = studentCycleSubs.get(String(cfg.id || ''));
            return acc + Number(sub?.achievedScore || 0);
          }, 0);
          const totalMax = requiredConfigs.reduce((acc, cfg) => acc + Number(cfg.maxScore || 10), 0);

          const certCodeSuffix = cleanStudentId
            .replace(/[^A-Z0-9]/gi, '')
            .slice(-4)
            .toUpperCase()
            .padStart(4, '0');
          const cycleSuffix = eventCycleId
            .replace(/[^A-Z0-9]/gi, '')
            .slice(-4)
            .toUpperCase()
            .padStart(4, '0');
          const activeTemplate = sanitizeCertificateTemplate(
            publishedTemplateDoc,
            DEFAULT_CERTIFICATE_TEMPLATE
          );

          const certPayload = {
            id: finalCertId,
            certificateCode: `HV-CERT-${new Date().getFullYear()}-${certCodeSuffix}-${cycleSuffix}`,
            eventCycleId,
            workshopConfigId: 'ALL_WORKSHOPS',
            sourceSubmissionId: submissionId,
            studentId: cleanStudentId,
            studentName: String(studentDoc.fullName),
            groupId: String(studentDoc.group),
            eventName,
            workshopName: `All ${requiredCount} Required Workshops Completed`,
            instructor: 'Event Team',
            achievedScore: Math.round(totalAchieved * 100) / 100,
            maxScore: Math.round(totalMax * 100) / 100,
            issuedAt: submittedAt,
            signatories: activeTemplate.signatories,
            designSnapshot: activeTemplate,
          };

          generatedCertificate = certPayload;
          writes.push({
            update: {
              name: `${basePath}/certificates/${encodeURIComponent(finalCertId)}`,
              fields: toFsFields(certPayload),
            },
          });
        }
      }

      writes.unshift({
        update: {
          name: `${basePath}/feedbackSubmissions/${encodeURIComponent(submissionId)}`,
          fields: toFsFields(submissionPayload),
        },
      });

      const result = await commitWithAdminReceipt(writes, proofHash);
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'SUBMISSION_SAVE_FAILED' });
      }

      return res.json({
        success: true,
        submission: submissionPayload,
        progress: {
          completedCount,
          requiredCount,
          allCompleted,
          attendanceEligible,
          certificateUnlocked: Boolean(generatedCertificate),
        },
        certificate: generatedCertificate,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Feedback submission failed.' });
    }
  });

  app.post('/api/student/certificate/sync-eligibility', async (req, res) => {
    try {
      const { studentId, studentToken } = (req.body || {}) as {
        studentId?: string;
        studentToken?: string;
      };
      const cleanStudentId = (studentId || '').trim();
      const cleanToken = (studentToken || '').trim();
      if (!cleanStudentId || !cleanToken) {
        return res.status(400).json({ error: 'MISSING_FIELDS' });
      }

      const [
        studentDoc,
        feedbackControl,
        eventConfigDoc,
        publishedTemplateDoc,
        proofHash,
        allConfigs,
        allGroups,
        allSubmissions,
        allCertificates,
      ] = await Promise.all([
        fetchFsDoc(`students/${encodeURIComponent(cleanStudentId)}`),
        fetchFsDoc('adminSettings/feedbackControl'),
        fetchFsDoc('adminSettings/eventConfig'),
        fetchFsDoc('adminSettings/certificatePublished'),
        getServerAdminProofHash(),
        listFsCollection('feedbackConfigs'),
        listFsCollection('scheduleGroups'),
        listFsCollection('feedbackSubmissions'),
        listFsCollection('certificates'),
      ]);

      if (!studentDoc || studentDoc.token !== cleanToken) {
        return res.status(403).json({ error: 'INVALID_STUDENT_CREDENTIALS' });
      }

      const eventCycleId = String(
        feedbackControl?.eventCycleId || eventConfigDoc?.activeCycleId || 'cycle_2026_1'
      );
      const eventName = normalizeEventTitle(
        feedbackControl?.eventName || eventConfigDoc?.eventName || 'techvibe'
      );

      const requiredConfigs = resolveRequiredConfigsForStudent(
        allConfigs,
        allGroups,
        String(studentDoc.group || ''),
        eventCycleId
      );

      const studentCycleSubs = new Map<string, Record<string, any>>();
      for (const sub of allSubmissions) {
        if (
          String(sub.studentId || '').trim() === cleanStudentId &&
          sub.status === 'submitted' &&
          (!sub.eventCycleId || String(sub.eventCycleId) === eventCycleId)
        ) {
          studentCycleSubs.set(String(sub.workshopConfigId || ''), sub);
        }
      }

      const completedRequiredConfigs = requiredConfigs.filter((c) =>
        studentCycleSubs.has(String(c.id || ''))
      );
      const requiredCount = requiredConfigs.length;
      const completedCount = completedRequiredConfigs.length;
      const allCompleted = requiredCount > 0 && completedCount === requiredCount;
      const requirePresent = Boolean(feedbackControl?.requireAttendancePresent);
      const attendanceEligible = !requirePresent || studentDoc.attendanceStatus === 'present';

      const deterministicEventCertId = `cert_${eventCycleId}_${cleanStudentId}`
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 95);

      const existingEventCert =
        allCertificates.find(
          (c) =>
            String(c.studentId || '').trim() === cleanStudentId &&
            (!c.eventCycleId || String(c.eventCycleId) === eventCycleId)
        ) || (await fetchFsDoc(`certificates/${encodeURIComponent(deterministicEventCertId)}`));

      if (existingEventCert) {
        const cleanCert = { ...existingEventCert };
        delete cleanCert._docName;
        return res.json({
          success: true,
          progress: {
            completedCount,
            requiredCount,
            allCompleted,
            attendanceEligible,
            certificateUnlocked: true,
          },
          certificate: cleanCert,
        });
      }

      if (!allCompleted || !attendanceEligible || !proofHash) {
        return res.json({
          success: true,
          progress: {
            completedCount,
            requiredCount,
            allCompleted,
            attendanceEligible,
            certificateUnlocked: false,
          },
          certificate: null,
        });
      }

      const nowIso = new Date().toISOString();
      const totalAchieved = completedRequiredConfigs.reduce((acc, cfg) => {
        const sub = studentCycleSubs.get(String(cfg.id || ''));
        return acc + Number(sub?.achievedScore || 0);
      }, 0);
      const totalMax = requiredConfigs.reduce((acc, cfg) => acc + Number(cfg.maxScore || 10), 0);
      const latestSub = Array.from(studentCycleSubs.values()).sort(
        (a, b) => Date.parse(String(b.submittedAt || '0')) - Date.parse(String(a.submittedAt || '0'))
      )[0];

      const certCodeSuffix = cleanStudentId
        .replace(/[^A-Z0-9]/gi, '')
        .slice(-4)
        .toUpperCase()
        .padStart(4, '0');
      const cycleSuffix = eventCycleId
        .replace(/[^A-Z0-9]/gi, '')
        .slice(-4)
        .toUpperCase()
        .padStart(4, '0');
      const activeTemplate = sanitizeCertificateTemplate(
        publishedTemplateDoc,
        DEFAULT_CERTIFICATE_TEMPLATE
      );

      const certPayload = {
        id: deterministicEventCertId,
        certificateCode: `HV-CERT-${new Date().getFullYear()}-${certCodeSuffix}-${cycleSuffix}`,
        eventCycleId,
        workshopConfigId: 'ALL_WORKSHOPS',
        sourceSubmissionId: String(latestSub?.id || 'EVENT_COMPLETE'),
        studentId: cleanStudentId,
        studentName: String(studentDoc.fullName),
        groupId: String(studentDoc.group),
        eventName,
        workshopName: `All ${requiredCount} Required Workshops Completed`,
        instructor: 'Event Team',
        achievedScore: Math.round(totalAchieved * 100) / 100,
        maxScore: Math.round(totalMax * 100) / 100,
        issuedAt: nowIso,
        signatories: activeTemplate.signatories,
        designSnapshot: activeTemplate,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [
          {
            update: {
              name: `${basePath}/certificates/${encodeURIComponent(deterministicEventCertId)}`,
              fields: toFsFields(certPayload),
            },
          },
        ],
        proofHash
      );

      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'CERTIFICATE_ISSUE_FAILED' });
      }

      return res.json({
        success: true,
        progress: {
          completedCount,
          requiredCount,
          allCompleted: true,
          attendanceEligible: true,
          certificateUnlocked: true,
        },
        certificate: certPayload,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Certificate verification failed.' });
    }
  });

  // -------------------------------------------------------------------------
  // Real Evaluation Analytics API (RBAC: Admin Full / Teacher Scoped Only)
  // -------------------------------------------------------------------------
  app.get('/api/evaluations/analytics', async (req, res) => {
    try {
      const [adminCheck, teacherCheck] = await Promise.all([
        verifyAdminRequest(req),
        verifyTeacherRequest(req),
      ]);

      const requestedScope = String(req.query.scope || '').trim();
      let scope: 'admin' | 'teacher' | null = null;
      if (requestedScope === 'teacher' && teacherCheck.authorized) {
        scope = 'teacher';
      } else if (adminCheck.authorized) {
        scope = 'admin';
      } else if (teacherCheck.authorized) {
        scope = 'teacher';
      }

      if (!scope) {
        return res.status(401).json({ error: 'Unauthorized analytics request.' });
      }

      const [
        feedbackControl,
        countdownDoc,
        allConfigs,
        allSessions,
        allInstructors,
        allStudents,
        allGroups,
        allSubmissions,
      ] = await Promise.all([
        fetchFsDoc('adminSettings/feedbackControl'),
        fetchFsDoc('adminSettings/countdownConfig'),
        listFsCollection('feedbackConfigs'),
        listFsCollection('scheduleSessions'),
        listFsCollection('instructors'),
        listFsCollection('students'),
        listFsCollection('scheduleGroups'),
        listFsCollection('feedbackSubmissions'),
      ]);

      const cycleFilter = String(req.query.cycleId || '').trim();
      const groupFilter = String(req.query.groupId || 'ALL').trim();
      const roleFilter = String(req.query.role || 'ALL').trim();
      const instructorFilter = String(req.query.instructorId || 'ALL').trim();

      const activeCycleId = String(feedbackControl?.eventCycleId || 'cycle_2026_1');
      const targetCycle = cycleFilter === 'ALL' ? null : cycleFilter || activeCycleId;

      const resolvedConfigs = allConfigs
        .filter((c) => !targetCycle || !c.eventCycleId || String(c.eventCycleId) === targetCycle)
        .map((c) => resolveLiveWorkshopConfig(c, allSessions, allInstructors, feedbackControl, countdownDoc));

      const teacherProfile = scope === 'teacher' ? teacherCheck.instructor || null : null;
      const teacherNames = teacherProfile
        ? new Set(
            [teacherProfile.name, teacherProfile.nameEn]
              .filter(Boolean)
              .map((s) => String(s).trim().toLowerCase())
          )
        : new Set<string>();

      const matchesTeacherScope = (item: { instructorId?: string; instructor?: string }) => {
        if (scope !== 'teacher' || !teacherProfile) return true;
        if (item.instructorId && String(item.instructorId) === String(teacherProfile.id)) return true;
        const nameLower = String(item.instructor || '').trim().toLowerCase();
        return Boolean(nameLower && teacherNames.has(nameLower));
      };

      const filteredConfigs = resolvedConfigs.filter((cfg) => {
        if (!matchesTeacherScope(cfg)) return false;
        if (groupFilter !== 'ALL' && normalizeGroupAlias(String(cfg.groupId)) !== normalizeGroupAlias(groupFilter)) {
          return false;
        }
        if (roleFilter !== 'ALL' && cfg.instructorRole !== roleFilter) return false;
        if (instructorFilter !== 'ALL') {
          const instKey = String(cfg.instructorId || cfg.instructor || '').trim().toLowerCase();
          if (instKey !== instructorFilter.toLowerCase()) return false;
        }
        return true;
      });

      const studentById = new Map<string, Record<string, any>>();
      for (const st of allStudents) {
        studentById.set(String(st.id), st);
      }

      const configById = new Map<string, Record<string, any>>();
      for (const c of resolvedConfigs) {
        configById.set(String(c.id), c);
      }

      const cleanedSubmissions = allSubmissions
        .filter((sub) => !targetCycle || !sub.eventCycleId || String(sub.eventCycleId) === targetCycle)
        .map((sub): Record<string, any> => {
          const copy: Record<string, any> = { ...sub };
          delete copy._docName;
          const cfg = configById.get(String(copy.workshopConfigId || ''));
          const instInfo = resolveInstructorRoleAndMatch(
            String(copy.instructor || cfg?.instructor || ''),
            String(copy.instructorId || cfg?.instructorId || ''),
            String(copy.instructorRole || cfg?.instructorRole || ''),
            allInstructors
          );
          const ratings6 = normalizeRatings6(copy.ratings);
          const avg =
            typeof copy.averageRating === 'number' && copy.averageRating > 0
              ? copy.averageRating
              : computeAverageRatingFrom6(ratings6);
          const st = studentById.get(String(copy.studentId || ''));
          return {
            ...copy,
            instructor: instInfo.instructorName,
            instructorId: instInfo.instructorId,
            instructorRole: instInfo.instructorRole,
            ratings: ratings6,
            averageRating: avg,
            attendanceStatusAtSubmit: copy.attendanceStatusAtSubmit || st?.attendanceStatus || 'not_checked',
          };
        })
        .filter((sub) => {
          if (!matchesTeacherScope(sub)) return false;
          if (groupFilter !== 'ALL' && normalizeGroupAlias(String(sub.groupId)) !== normalizeGroupAlias(groupFilter)) {
            return false;
          }
          if (roleFilter !== 'ALL' && sub.instructorRole !== roleFilter) return false;
          if (instructorFilter !== 'ALL') {
            const instKey = String(sub.instructorId || sub.instructor || '').trim().toLowerCase();
            if (instKey !== instructorFilter.toLowerCase()) return false;
          }
          return true;
        })
        .sort((a, b) => Date.parse(String(b.submittedAt || '0')) - Date.parse(String(a.submittedAt || '0')));

      const emptyCriteria = () => ({
        clarity: 0,
        subjectKnowledge: 0,
        communication: 0,
        organization: 0,
        questionHandling: 0,
        overallExperience: 0,
      });

      const aggregateCriteria = (subs: any[]) => {
        if (subs.length === 0) return emptyCriteria();
        const sums = emptyCriteria();
        for (const s of subs) {
          sums.clarity += s.ratings.clarity;
          sums.subjectKnowledge += s.ratings.subjectKnowledge;
          sums.communication += s.ratings.communication;
          sums.organization += s.ratings.organization;
          sums.questionHandling += s.ratings.questionHandling;
          sums.overallExperience += s.ratings.overallExperience;
        }
        const n = subs.length;
        return {
          clarity: Math.round((sums.clarity / n) * 100) / 100,
          subjectKnowledge: Math.round((sums.subjectKnowledge / n) * 100) / 100,
          communication: Math.round((sums.communication / n) * 100) / 100,
          organization: Math.round((sums.organization / n) * 100) / 100,
          questionHandling: Math.round((sums.questionHandling / n) * 100) / 100,
          overallExperience: Math.round((sums.overallExperience / n) * 100) / 100,
        };
      };

      const computeDist = (subs: any[]) => {
        const dist: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
        for (const s of subs) {
          const star = Math.min(5, Math.max(1, Math.round(Number(s.averageRating || 0)))) as 1 | 2 | 3 | 4 | 5;
          if (star >= 1 && star <= 5) dist[star]++;
        }
        return dist;
      };

      const nowMs = Date.now();
      const byWorkshop = filteredConfigs.map((cfg) => {
        const cfgGroupKeys = buildStudentGroupKeys(String(cfg.groupId || ''), allGroups);
        const studentsInGroup = allStudents.filter((st) => {
          const g = String(st.group || '').trim().toLowerCase();
          return cfgGroupKeys.has(g) || cfgGroupKeys.has(normalizeGroupAlias(g));
        });
        const wsSubs = cleanedSubmissions.filter((s) => String(s.workshopConfigId) === String(cfg.id));
        const attendedSubmittedCount = wsSubs.filter(
          (s) => s.attendanceStatusAtSubmit === 'present'
        ).length;
        const avg =
          wsSubs.length > 0
            ? Math.round((wsSubs.reduce((acc, s) => acc + Number(s.averageRating || 0), 0) / wsSubs.length) * 100) / 100
            : 0;

        return {
          configId: String(cfg.id),
          workshopName: String(cfg.workshopName || ''),
          workshopNameEn: String(cfg.workshopNameEn || ''),
          groupId: String(cfg.groupId || ''),
          instructor: String(cfg.instructor || ''),
          instructorRole: cfg.instructorRole || 'teacher',
          day: String(cfg.day || ''),
          startTime: String(cfg.startTime || ''),
          endTime: String(cfg.endTime || ''),
          unlockTimestamp: Number(cfg.unlockTimestamp || 0),
          isUnlocked: nowMs >= Number(cfg.unlockTimestamp || 0),
          totalStudentsInGroup: studentsInGroup.length,
          submittedCount: wsSubs.length,
          pendingCount: Math.max(0, studentsInGroup.length - wsSubs.length),
          attendedSubmittedCount,
          unattendedSubmittedCount: Math.max(0, wsSubs.length - attendedSubmittedCount),
          averageRating: avg,
          criteriaAverages: aggregateCriteria(wsSubs),
        };
      });

      const instructorBuckets = new Map<
        string,
        {
          instructorKey: string;
          instructorId?: string;
          name: string;
          nameEn?: string;
          role: 'teacher' | 'young_instructor';
          workshops: Set<string>;
          subs: any[];
        }
      >();

      const upsertBucket = (
        name: string,
        instructorId: string | undefined,
        role: 'teacher' | 'young_instructor',
        workshopName?: string
      ) => {
        const cleanName = String(name || 'Unassigned').trim() || 'Unassigned';
        const key = (instructorId || cleanName).toLowerCase();
        if (!instructorBuckets.has(key)) {
          const matchedInst = allInstructors.find(
            (i) => String(i.id) === instructorId || String(i.name || '').trim().toLowerCase() === cleanName.toLowerCase()
          );
          instructorBuckets.set(key, {
            instructorKey: key,
            instructorId: instructorId || matchedInst?.id,
            name: matchedInst?.name || cleanName,
            nameEn: matchedInst?.nameEn || '',
            role: matchedInst?.role || role || 'teacher',
            workshops: new Set<string>(),
            subs: [],
          });
        }
        const bucket = instructorBuckets.get(key)!;
        if (workshopName) bucket.workshops.add(workshopName);
        return bucket;
      };

      for (const cfg of filteredConfigs) {
        upsertBucket(cfg.instructor, cfg.instructorId, cfg.instructorRole, cfg.workshopName);
      }
      for (const sub of cleanedSubmissions) {
        const b = upsertBucket(sub.instructor, sub.instructorId, sub.instructorRole, sub.workshopName);
        b.subs.push(sub);
      }

      const byInstructor = Array.from(instructorBuckets.values())
        .map((b) => {
          const avg =
            b.subs.length > 0
              ? Math.round((b.subs.reduce((acc, s) => acc + Number(s.averageRating || 0), 0) / b.subs.length) * 100) / 100
              : 0;
          return {
            instructorKey: b.instructorKey,
            instructorId: b.instructorId,
            name: b.name,
            nameEn: b.nameEn,
            role: b.role,
            totalReviews: b.subs.length,
            averageRating: avg,
            criteriaAverages: aggregateCriteria(b.subs),
            workshopsCount: b.workshops.size,
            workshops: Array.from(b.workshops),
            ratingDistribution: computeDist(b.subs),
          };
        })
        .sort((a, b) => b.totalReviews - a.totalReviews || b.averageRating - a.averageRating);

      const teacherSubs = cleanedSubmissions.filter((s) => s.instructorRole !== 'young_instructor');
      const youngSubs = cleanedSubmissions.filter((s) => s.instructorRole === 'young_instructor');
      const teachersAvg =
        teacherSubs.length > 0
          ? Math.round((teacherSubs.reduce((a, s) => a + Number(s.averageRating || 0), 0) / teacherSubs.length) * 100) / 100
          : 0;
      const youngAvg =
        youngSubs.length > 0
          ? Math.round((youngSubs.reduce((a, s) => a + Number(s.averageRating || 0), 0) / youngSubs.length) * 100) / 100
          : 0;

      const totalAssignedStudents = byWorkshop.reduce((acc, w) => acc + w.totalStudentsInGroup, 0);
      const totalSubmissions = cleanedSubmissions.length;
      const overallAverageRating =
        totalSubmissions > 0
          ? Math.round(
              (cleanedSubmissions.reduce((acc, s) => acc + Number(s.averageRating || 0), 0) / totalSubmissions) *
                100
            ) / 100
          : 0;
      const attendedSubmissions = cleanedSubmissions.filter(
        (s) => s.attendanceStatusAtSubmit === 'present'
      ).length;

      return res.json({
        scope,
        teacherProfile,
        summary: {
          totalSubmissions,
          overallAverageRating,
          totalAssignedStudents,
          completionRatePercent:
            totalAssignedStudents > 0 ? Math.min(100, Math.round((totalSubmissions / totalAssignedStudents) * 100)) : 0,
          attendedSubmissions,
          unattendedSubmissions: Math.max(0, totalSubmissions - attendedSubmissions),
          teachersAvgRating: teachersAvg,
          teachersReviewsCount: teacherSubs.length,
          teachersCount: byInstructor.filter((i) => i.role === 'teacher').length,
          youngInstructorsAvgRating: youngAvg,
          youngInstructorsReviewsCount: youngSubs.length,
          youngInstructorsCount: byInstructor.filter((i) => i.role === 'young_instructor').length,
        },
        criteriaAverages: aggregateCriteria(cleanedSubmissions),
        ratingDistribution: computeDist(cleanedSubmissions),
        byInstructor,
        byWorkshop,
        submissions: cleanedSubmissions.slice(0, 200),
        generatedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to compute analytics.' });
    }
  });

  // -------------------------------------------------------------------------
  // Backup & Recovery API (Export JSON + Safe Merge / Guarded Replace Restore + Snapshots)
  // -------------------------------------------------------------------------
  const BACKUP_COLLECTIONS = [
    'students',
    'attendance',
    'scheduleGroups',
    'scheduleSessions',
    'subjects',
    'instructors',
    'feedbackConfigs',
    'feedbackSubmissions',
    'certificates',
    'announcements',
    'eventCycles',
    'events',
    'eventApplications',
    'teamApplications',
    'teamMembers',
    'educationalVideos',
    'galleryEvents',
    'academyCourses',
    'academyGroups',
    'academyEnrollments',
    'academySessions',
    'academyNotifications',
    'academyGroupProgress',
    'departments',
    'positions',
    'careerEvents',
    'teamTasks',
    'pointsLedger',
    'promotionRequests',
    'users',
    'auditLogs',
    'pushNotifications',
  ];

  const BACKUP_SETTING_KEYS = [
    'eventConfig',
    'feedbackControl',
    'groupStats',
    'siteBranding',
    'countdownConfig',
    'certificateDraft',
    'certificatePublished',
    'platformConfig',
  ];

  function sanitizeBackupUserRecord(doc: Record<string, any>): Record<string, any> {
    const copy = { ...doc };
    delete copy._docName;
    delete copy.passwordHash;
    delete copy.passwordSalt;
    return copy;
  }

  app.get('/api/admin/backup/export', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const colResults = await Promise.all(
        BACKUP_COLLECTIONS.map((c) => listFsCollection(c).catch(() => []))
      );
      const settingResults = await Promise.all(
        BACKUP_SETTING_KEYS.map((k) => fetchFsDoc(`adminSettings/${k}`).catch(() => null))
      );

      const data: Record<string, any[]> = {};
      BACKUP_COLLECTIONS.forEach((name, idx) => {
        data[name] = colResults[idx].map((d) => {
          if (name === 'users') return sanitizeBackupUserRecord(d);
          const copy = { ...d };
          delete copy._docName;
          return copy;
        });
      });

      const adminSettings: Record<string, any> = {};
      BACKUP_SETTING_KEYS.forEach((k, idx) => {
        if (settingResults[idx]) {
          const copy = { ...settingResults[idx] };
          delete copy._docName;
          adminSettings[k] = copy;
        }
      });

      if (authCheck.proofHash) {
        void writeAuditEntry(
          authCheck.proofHash,
          {
            actorId: 'admin',
            actorName: 'Administrator',
            actorRole: 'admin',
            action: 'backup_export',
            targetType: 'backup',
            targetId: 'full_export',
            summary: `Exported full backup across ${BACKUP_COLLECTIONS.length} collections`,
          },
          req.header('authorization')
        );
      }

      return res.json({
        backupVersion: 2,
        exportedAt: new Date().toISOString(),
        projectId: firebaseConfig.projectId,
        collections: data,
        adminSettings,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Backup export failed.' });
    }
  });

  app.get('/api/admin/backup/snapshots', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const docs = await listFsCollection('backupSnapshots').catch(() => []);
      const snapshots = docs
        .map((d) => ({
          id: String(d.id || ''),
          label: String(d.label || 'Snapshot'),
          createdAt: String(d.createdAt || ''),
          totalRecords: Number(d.totalRecords || 0),
          collectionsSummary: d.collectionsSummary || {},
        }))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      return res.json({ snapshots });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to fetch snapshots.' });
    }
  });

  app.post('/api/admin/backup/snapshot', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const label = String((req.body || {}).label || 'Manual Safety Snapshot').trim().slice(0, 100);
      const colResults = await Promise.all(
        BACKUP_COLLECTIONS.map((c) => listFsCollection(c).catch(() => []))
      );
      const summary: Record<string, number> = {};
      let totalRecords = 0;
      BACKUP_COLLECTIONS.forEach((name, idx) => {
        summary[name] = colResults[idx].length;
        totalRecords += colResults[idx].length;
      });

      const snapId = `snap_${Date.now()}`;
      const snapshotDoc = {
        id: snapId,
        label,
        createdAt: new Date().toISOString(),
        totalRecords,
        collectionsSummary: summary,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/backupSnapshots/${snapId}`, fields: toFsFields(snapshotDoc) } }],
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to save safety snapshot.' });
      }
      void writeAuditEntry(
        authCheck.proofHash,
        {
          actorId: 'admin',
          actorName: 'Administrator',
          actorRole: 'admin',
          action: 'backup_snapshot_create',
          targetType: 'backupSnapshots',
          targetId: snapId,
          summary: `Created safety snapshot "${label}" (${totalRecords} records)`,
        },
        req.header('authorization')
      );
      return res.json({ success: true, snapshot: snapshotDoc });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to create snapshot.' });
    }
  });

  app.get('/api/admin/audit-logs', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const rawLogs = await listFsCollection('auditLogs').catch(() => []);
      const logs = rawLogs
        .map((d) => {
          const copy = { ...d };
          delete copy._docName;
          return copy;
        })
        .sort((a, b) => Date.parse(String(b.createdAt || '0')) - Date.parse(String(a.createdAt || '0')))
        .slice(0, 300);
      return res.json({ logs });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load audit logs.' });
    }
  });

  app.post('/api/admin/backup/restore', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const { backup, mode = 'merge', password, confirmationPhrase } = (req.body || {}) as {
        backup?: {
          collections?: Record<string, any[]>;
          adminSettings?: Record<string, any>;
        };
        mode?: 'merge' | 'replace';
        password?: string;
        confirmationPhrase?: string;
      };

      if (!backup || typeof backup !== 'object' || !backup.collections || typeof backup.collections !== 'object') {
        return res.status(400).json({ error: 'Invalid backup payload structure.' });
      }

      if (mode === 'replace') {
        if (String(confirmationPhrase || '').trim() !== 'RESTORE REPLACE ALL') {
          return res.status(400).json({ error: 'INVALID_CONFIRMATION_PHRASE' });
        }
        const passCheck = await verifyAdminPasswordRaw(String(password || ''));
        if (!passCheck.valid) {
          return res.status(403).json({ error: 'INVALID_PASSWORD' });
        }
      }

      const allowedCollections = new Set(BACKUP_COLLECTIONS.filter((c) => c !== 'users' && c !== 'auditLogs'));
      const allowedSettings = new Set(BACKUP_SETTING_KEYS);

      const { basePath } = getFirestoreBase();
      const writes: any[] = [];
      let restoredDocs = 0;

      if (mode === 'replace') {
        for (const colName of allowedCollections) {
          if (!Array.isArray(backup.collections[colName])) continue;
          const current = await listFsCollection(colName);
          for (const d of current) {
            if (d._docName) writes.push({ delete: d._docName });
          }
        }
      }

      for (const [colName, docs] of Object.entries(backup.collections)) {
        if (!allowedCollections.has(colName) || !Array.isArray(docs)) continue;
        for (const item of docs) {
          if (!item || typeof item !== 'object' || !item.id) continue;
          const cleanItem = { ...item };
          delete cleanItem._docName;
          writes.push({
            update: {
              name: `${basePath}/${colName}/${encodeURIComponent(String(cleanItem.id))}`,
              fields: toFsFields(cleanItem),
            },
          });
          restoredDocs++;
        }
      }

      if (backup.adminSettings && typeof backup.adminSettings === 'object') {
        for (const [k, docVal] of Object.entries(backup.adminSettings)) {
          if (!allowedSettings.has(k) || !docVal || typeof docVal !== 'object') continue;
          const cleanVal = { ...docVal };
          delete cleanVal._docName;
          delete cleanVal.id;
          writes.push({
            update: {
              name: `${basePath}/adminSettings/${k}`,
              fields: toFsFields(cleanVal),
            },
          });
          restoredDocs++;
        }
      }

      if (writes.length === 0) {
        return res.status(400).json({ error: 'Backup contained zero restorable records.' });
      }

      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Backup restore failed.' });
      }

      return res.json({ success: true, mode, restoredDocs });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Backup restore failed.' });
    }
  });

  // -------------------------------------------------------------------------
  // Certificate Templates, Homepage Branding, Countdown & Announcements
  // -------------------------------------------------------------------------
  app.put('/api/admin/certificate-template/draft', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const existing = await fetchFsDoc('adminSettings/certificateDraft');
      const nowIso = new Date().toISOString();
      const sanitized = {
        ...sanitizeCertificateTemplate(req.body, existing || DEFAULT_CERTIFICATE_TEMPLATE),
        id: 'draft',
        version: typeof existing?.version === 'number' ? existing.version : 1,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/adminSettings/certificateDraft`, fields: toFsFields(sanitized) } }],
        authCheck.proofHash,
        req.header('authorization')
      );

      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to save certificate draft.' });
      }
      return res.json({ success: true, template: sanitized });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save certificate draft.' });
    }
  });

  app.post('/api/admin/certificate-template/publish', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const [existingPub, existingDraft] = await Promise.all([
        fetchFsDoc('adminSettings/certificatePublished'),
        fetchFsDoc('adminSettings/certificateDraft'),
      ]);

      const nowIso = new Date().toISOString();
      const nextVersion = (typeof existingPub?.version === 'number' ? existingPub.version : 0) + 1;
      const baseFields = sanitizeCertificateTemplate(
        req.body && Object.keys(req.body).length > 0 ? req.body : existingDraft,
        existingPub || DEFAULT_CERTIFICATE_TEMPLATE
      );

      const publishedPayload = {
        ...baseFields,
        id: 'published',
        version: nextVersion,
        updatedAt: nowIso,
        publishedAt: nowIso,
      };
      const draftPayload = {
        ...baseFields,
        id: 'draft',
        version: nextVersion,
        updatedAt: nowIso,
        publishedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [
          { update: { name: `${basePath}/adminSettings/certificatePublished`, fields: toFsFields(publishedPayload) } },
          { update: { name: `${basePath}/adminSettings/certificateDraft`, fields: toFsFields(draftPayload) } },
        ],
        authCheck.proofHash,
        req.header('authorization')
      );

      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to publish certificate design.' });
      }
      return res.json({ success: true, template: publishedPayload });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to publish certificate design.' });
    }
  });

  app.post('/api/admin/certificate-template/reset', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const { target = 'both' } = (req.body || {}) as { target?: 'draft' | 'both' };
      const nowIso = new Date().toISOString();
      const { basePath } = getFirestoreBase();
      const draftPayload = {
        ...DEFAULT_CERTIFICATE_TEMPLATE,
        id: 'draft',
        version: 1,
        updatedAt: nowIso,
      };
      const writes: any[] = [
        { update: { name: `${basePath}/adminSettings/certificateDraft`, fields: toFsFields(draftPayload) } },
      ];

      if (target !== 'draft') {
        writes.push({
          update: {
            name: `${basePath}/adminSettings/certificatePublished`,
            fields: toFsFields({
              ...DEFAULT_CERTIFICATE_TEMPLATE,
              id: 'published',
              version: 1,
              updatedAt: nowIso,
              publishedAt: nowIso,
            }),
          },
        });
      }

      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to restore default design.' });
      }
      return res.json({ success: true, template: draftPayload });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to restore default design.' });
    }
  });

  app.post('/api/admin/certificates/regenerate', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const { confirmRegenerate } = (req.body || {}) as { confirmRegenerate?: boolean };
      if (confirmRegenerate !== true) {
        return res.status(400).json({ error: 'Explicit administrator confirmation is required.' });
      }

      const [publishedDoc, certs] = await Promise.all([
        fetchFsDoc('adminSettings/certificatePublished'),
        listFsCollection('certificates'),
      ]);

      const activeTemplate = sanitizeCertificateTemplate(publishedDoc, DEFAULT_CERTIFICATE_TEMPLATE);
      if (certs.length === 0) {
        return res.json({ success: true, regeneratedCount: 0 });
      }

      const { basePath } = getFirestoreBase();
      const writes: any[] = [];
      for (const cert of certs) {
        const cleanCert = { ...cert };
        delete cleanCert._docName;
        writes.push({
          update: {
            name: `${basePath}/certificates/${encodeURIComponent(String(cert.id))}`,
            fields: toFsFields({
              ...cleanCert,
              signatories: activeTemplate.signatories,
              designSnapshot: activeTemplate,
            }),
          },
        });
      }

      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header('authorization')
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to regenerate certificates.' });
      }
      return res.json({ success: true, regeneratedCount: writes.length });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to regenerate certificates.' });
    }
  });

  app.post('/api/admin/homepage-image', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const { homepageImageDataUrl, homepageImageMime } = req.body as {
        homepageImageDataUrl?: string;
        homepageImageMime?: string;
      };

      if (
        !homepageImageDataUrl ||
        typeof homepageImageDataUrl !== 'string' ||
        !/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(homepageImageDataUrl)
      ) {
        return res.status(400).json({ error: 'Invalid image payload.' });
      }

      if (homepageImageDataUrl.length > 900000) {
        return res.status(400).json({ error: 'Compressed image exceeds maximum allowed size.' });
      }

      const cleanMime = (homepageImageMime || 'image/webp').toLowerCase().trim();
      if (!ALLOWED_MIME_TYPES.has(cleanMime)) {
        return res.status(400).json({ error: 'Unsupported image MIME type.' });
      }

      const existingBranding = await fetchFsDoc('adminSettings/siteBranding');
      const updatedAt = new Date().toISOString();
      const nextFields: Record<string, any> = {
        homepageImageDataUrl,
        homepageImageMime: cleanMime,
        updatedAt,
      };
      if (typeof existingBranding?.subtitleEn === 'string') {
        nextFields.subtitleEn = existingBranding.subtitleEn;
      }
      if (typeof existingBranding?.subtitleAr === 'string') {
        nextFields.subtitleAr = existingBranding.subtitleAr;
      }
      if (typeof existingBranding?.subtitleEnabled === 'boolean') {
        nextFields.subtitleEnabled = existingBranding.subtitleEnabled;
      }

      const result = await commitAdminSetting(
        'siteBranding',
        toFsFields(nextFields),
        authCheck.proofHash,
        updatedAt,
        req.header('authorization')
      );

      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to persist homepage image.' });
      }
      return res.json({
        success: true,
        config: nextFields,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update homepage image.' });
    }
  });

  app.delete('/api/admin/homepage-image', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const existingBranding = await fetchFsDoc('adminSettings/siteBranding');
      const updatedAt = new Date().toISOString();
      const nextFields: Record<string, any> = {
        homepageImageDataUrl: null,
        homepageImageMime: null,
        updatedAt,
      };
      if (typeof existingBranding?.subtitleEn === 'string') {
        nextFields.subtitleEn = existingBranding.subtitleEn;
      }
      if (typeof existingBranding?.subtitleAr === 'string') {
        nextFields.subtitleAr = existingBranding.subtitleAr;
      }
      if (typeof existingBranding?.subtitleEnabled === 'boolean') {
        nextFields.subtitleEnabled = existingBranding.subtitleEnabled;
      }

      const result = await commitAdminSetting(
        'siteBranding',
        toFsFields(nextFields),
        authCheck.proofHash,
        updatedAt,
        req.header('authorization')
      );

      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to remove homepage image.' });
      }
      return res.json({ success: true, config: nextFields });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to remove homepage image.' });
    }
  });

  app.put('/api/admin/countdown', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const { enabled, year, month, day, hour, minute, targetTimestamp, timezoneOffsetMinutes } =
        req.body as Record<string, any>;

      if (typeof enabled !== 'boolean') {
        return res.status(400).json({ error: 'Invalid countdown enabled flag.' });
      }

      const numYear = Number(year);
      const numMonth = Number(month);
      const numDay = Number(day);
      const numHour = Number(hour);
      const numMinute = Number(minute);
      const numTarget = Number(targetTimestamp);
      const numTzOffset = Number.isFinite(Number(timezoneOffsetMinutes))
        ? Math.trunc(Number(timezoneOffsetMinutes))
        : 0;

      if (
        !Number.isInteger(numYear) || numYear < 2024 || numYear > 2100 ||
        !Number.isInteger(numMonth) || numMonth < 1 || numMonth > 12 ||
        !Number.isInteger(numDay) || numDay < 1 || numDay > 31 ||
        !Number.isInteger(numHour) || numHour < 0 || numHour > 23 ||
        !Number.isInteger(numMinute) || numMinute < 0 || numMinute > 59 ||
        !Number.isFinite(numTarget) || numTarget < 0
      ) {
        return res.status(400).json({ error: 'Invalid countdown date or time values.' });
      }

      const checkDate = new Date(Date.UTC(numYear, numMonth - 1, numDay));
      if (
        checkDate.getUTCFullYear() !== numYear ||
        checkDate.getUTCMonth() !== numMonth - 1 ||
        checkDate.getUTCDate() !== numDay
      ) {
        return res.status(400).json({ error: 'Invalid calendar day for the selected month/year.' });
      }

      const updatedAt = new Date().toISOString();
      const result = await commitAdminSetting(
        'countdownConfig',
        {
          enabled: { booleanValue: enabled },
          year: { integerValue: String(numYear) },
          month: { integerValue: String(numMonth) },
          day: { integerValue: String(numDay) },
          hour: { integerValue: String(numHour) },
          minute: { integerValue: String(numMinute) },
          targetTimestamp: { doubleValue: numTarget },
          timezoneOffsetMinutes: { integerValue: String(numTzOffset) },
          updatedAt: { stringValue: updatedAt },
        },
        authCheck.proofHash,
        updatedAt,
        req.header('authorization')
      );

      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to save countdown configuration.' });
      }
      return res.json({
        success: true,
        config: {
          enabled,
          year: numYear,
          month: numMonth,
          day: numDay,
          hour: numHour,
          minute: numMinute,
          targetTimestamp: numTarget,
          timezoneOffsetMinutes: numTzOffset,
          updatedAt,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save countdown configuration.' });
    }
  });

  app.get('/api/announcements', async (_req, res) => {
    try {
      const docs = await listFsCollection('announcements');
      const nowMs = Date.now();
      const cleaned = docs
        .map((d) => {
          const copy = { ...d };
          delete copy._docName;
          return copy;
        })
        .filter((d) => {
          if (d.enabled === false) return false;
          if (d.expiresAt) {
            const expMs = Date.parse(String(d.expiresAt));
            if (Number.isFinite(expMs) && expMs <= nowMs) return false;
          }
          return true;
        })
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      return res.json({ announcements: cleaned });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load announcements.' });
    }
  });

  app.post('/api/admin/announcements', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const body = req.body as Record<string, any>;
      const rawTitleAr = String(body.titleAr || '').trim();
      const rawTitleEn = String(body.titleEn || '').trim();
      const rawMsgAr = String(body.messageAr || '').trim();
      const rawMsgEn = String(body.messageEn || '').trim();

      const titleAr = (rawTitleAr || rawTitleEn).slice(0, 140);
      const titleEn = (rawTitleEn || rawTitleAr).slice(0, 140);
      const messageAr = (rawMsgAr || rawMsgEn).slice(0, 500);
      const messageEn = (rawMsgEn || rawMsgAr).slice(0, 500);

      if (!titleAr || !messageAr) {
        return res.status(400).json({ error: 'Announcement title and message are required.' });
      }

      const priority: 'normal' | 'important' | 'urgent' =
        body.priority === 'urgent' || body.priority === 'important' || body.priority === 'normal'
          ? body.priority
          : 'normal';
      const targetGroup = String(body.targetGroup || 'ALL').trim().slice(0, 40) || 'ALL';
      const enabled = typeof body.enabled === 'boolean' ? body.enabled : true;

      let expiresAt: string | null = null;
      if (body.expiresAt !== undefined && body.expiresAt !== null && String(body.expiresAt).trim() !== '') {
        const expMs = Date.parse(String(body.expiresAt));
        if (!Number.isFinite(expMs)) {
          return res.status(400).json({ error: 'Invalid expiration date/time.' });
        }
        expiresAt = new Date(expMs).toISOString();
      }

      const nowIso = new Date().toISOString();
      const id = `ann_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`.slice(0, 70);
      const payload = {
        id,
        titleAr,
        titleEn,
        messageAr,
        messageEn,
        priority,
        targetGroup,
        enabled,
        createdAt: nowIso,
        expiresAt,
        createdBy: 'Admin',
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/announcements/${encodeURIComponent(id)}`, fields: toFsFields(payload) } }],
        authCheck.proofHash,
        req.header('authorization')
      );

      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to publish announcement.' });
      }
      return res.status(201).json({ success: true, announcement: payload });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to publish announcement.' });
    }
  });

  app.patch('/api/admin/announcements/:id', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const annId = String(req.params.id || '').trim();
      if (!annId || annId.length > 80 || /[/\\]/.test(annId)) {
        return res.status(400).json({ error: 'Invalid announcement ID.' });
      }

      const existing = await fetchFsDoc(`announcements/${encodeURIComponent(annId)}`);
      if (!existing) {
        return res.status(404).json({ error: 'Announcement not found.' });
      }

      const body = req.body as Record<string, any>;
      const nextTitleAr =
        body.titleAr !== undefined
          ? String(body.titleAr).trim().slice(0, 140) || String(existing.titleAr)
          : String(existing.titleAr || '');
      const nextTitleEn =
        body.titleEn !== undefined
          ? String(body.titleEn).trim().slice(0, 140) || String(existing.titleEn)
          : String(existing.titleEn || '');
      const nextMsgAr =
        body.messageAr !== undefined
          ? String(body.messageAr).trim().slice(0, 500) || String(existing.messageAr)
          : String(existing.messageAr || '');
      const nextMsgEn =
        body.messageEn !== undefined
          ? String(body.messageEn).trim().slice(0, 500) || String(existing.messageEn)
          : String(existing.messageEn || '');

      const priority: 'normal' | 'important' | 'urgent' =
        body.priority === 'urgent' || body.priority === 'important' || body.priority === 'normal'
          ? body.priority
          : existing.priority === 'urgent' || existing.priority === 'important'
          ? existing.priority
          : 'normal';
      const targetGroup =
        body.targetGroup !== undefined
          ? String(body.targetGroup).trim().slice(0, 40) || 'ALL'
          : String(existing.targetGroup || 'ALL');
      const enabled = typeof body.enabled === 'boolean' ? body.enabled : Boolean(existing.enabled);

      let expiresAt: string | null = existing.expiresAt ?? null;
      if (body.expiresAt !== undefined) {
        if (body.expiresAt === null || String(body.expiresAt).trim() === '') {
          expiresAt = null;
        } else {
          const expMs = Date.parse(String(body.expiresAt));
          if (!Number.isFinite(expMs)) {
            return res.status(400).json({ error: 'Invalid expiration date/time.' });
          }
          expiresAt = new Date(expMs).toISOString();
        }
      }

      const updatedPayload = {
        id: annId,
        titleAr: nextTitleAr,
        titleEn: nextTitleEn,
        messageAr: nextMsgAr,
        messageEn: nextMsgEn,
        priority,
        targetGroup,
        enabled,
        createdAt: String(existing.createdAt || new Date().toISOString()),
        expiresAt,
        createdBy: String(existing.createdBy || 'Admin').slice(0, 80),
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/announcements/${encodeURIComponent(annId)}`, fields: toFsFields(updatedPayload) } }],
        authCheck.proofHash,
        req.header('authorization')
      );

      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to update announcement.' });
      }
      return res.json({ success: true, announcement: updatedPayload });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update announcement.' });
    }
  });

  app.delete('/api/admin/announcements/:id', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const annId = String(req.params.id || '').trim();
      if (!annId || annId.length > 80 || /[/\\]/.test(annId)) {
        return res.status(400).json({ error: 'Invalid announcement ID.' });
      }

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/announcements/${encodeURIComponent(annId)}` }],
        authCheck.proofHash,
        req.header('authorization')
      );

      if (!result.ok) {
        return res.status(502).json({ error: result.error || 'Failed to delete announcement.' });
      }
      return res.json({ success: true, deletedId: annId });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete announcement.' });
    }
  });

  app.post('/api/schedule/extract', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({
          error: 'Unauthorized administrator request. Please log in to the Admin Dashboard again.',
        });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: 'AI extraction service is not configured (missing GEMINI_API_KEY).',
        });
      }

      const { imageBase64, mimeType, existingGroupNames } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        existingGroupNames?: string[];
      };

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        return res.status(400).json({ error: 'Missing image data.' });
      }

      const cleanMime = (mimeType || '').toLowerCase().trim();
      if (!ALLOWED_MIME_TYPES.has(cleanMime)) {
        return res.status(400).json({ error: 'Unsupported image format. Please upload PNG, JPG, or WebP.' });
      }

      const pureBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      if (!pureBase64 || pureBase64.length > 14_000_000) {
        return res.status(400).json({ error: 'Image size exceeds the allowed limit (max ~10MB).' });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

      const knownGroupsHint =
        Array.isArray(existingGroupNames) && existingGroupNames.length > 0
          ? `Existing configured group names: ${existingGroupNames.join(', ')}. Match these names when the image refers to them (e.g. "Group A" -> "A" if "A" is configured), or create new clear group names (like D, E, or section name) if additional groups appear.`
          : 'Identify each distinct group/track/section name cleanly (e.g. A, B, C, D).';

      const prompt = `You are a timetable extraction engine. Carefully inspect this uploaded schedule/timetable image (which may contain Arabic, English, or bilingual text, tables, rows, or columns).
Extract every single class/workshop/session entry into structured JSON.
Rules:
1. ${knownGroupsHint}
2. If a session applies to all groups or multiple groups in the image, output an entry for each group it applies to. If no explicit group column exists, assign it to "${existingGroupNames?.[0] || 'A'}".
3. Normalize startTime and endTime to 24-hour HH:MM format when possible (e.g. "09:00", "14:30"), or preserve clear time strings if ambiguous.
4. Preserve Arabic or English text accurately for subject, instructor, day, and notes. If instructor or notes are not shown, return an empty string "".
5. Mark isBreak = true only for breaks/lunch/rest periods.
6. Add any helpful short warnings if parts of the image were blurry or uncertain.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: cleanMime === 'image/jpg' ? 'image/jpeg' : cleanMime,
                  data: pureBase64,
                },
              },
            ],
          },
        ],
        config: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedGroups: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              entries: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    groupName: { type: Type.STRING },
                    subject: { type: Type.STRING },
                    instructor: { type: Type.STRING },
                    day: { type: Type.STRING },
                    startTime: { type: Type.STRING },
                    endTime: { type: Type.STRING },
                    notes: { type: Type.STRING },
                    isBreak: { type: Type.BOOLEAN },
                  },
                  required: ['groupName', 'subject', 'day', 'startTime', 'endTime'],
                },
              },
              warnings: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['detectedGroups', 'entries'],
          },
        },
      });

      const rawText = response.text;
      if (!rawText) {
        return res.status(502).json({ error: 'AI service returned an empty extraction response.' });
      }

      const parsed = JSON.parse(rawText);
      return res.json({
        detectedGroups: Array.isArray(parsed.detectedGroups) ? parsed.detectedGroups : [],
        entries: Array.isArray(parsed.entries) ? parsed.entries : [],
        warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
      });
    } catch (err: any) {
      const status = err?.status || 500;
      const msg = err?.message || 'Failed to analyze timetable image.';
      console.error('Schedule extraction error:', msg);
      if (status === 429) {
        return res.status(429).json({ error: 'AI service is temporarily busy. Please try again in a moment.' });
      }
      return res.status(status >= 400 && status < 600 ? status : 500).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (path.extname(req.path || '')) {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        return res.status(404).type('text/plain').send('Not Found');
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Event server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
