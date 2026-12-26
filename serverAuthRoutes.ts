import type express from 'express';
import crypto from 'node:crypto';
import {
  PlatformUserRole,
  STANDARD_SESSION_MAX_AGE_MS,
  TRUSTED_DEVICE_MAX_AGE_MS,
  buildAuditLogDoc,
  checkLoginRateLimit,
  clearLoginAttempts,
  createRateLimitMiddleware,
  generateTempPassword8,
  getClientIp,
  hashPasswordScrypt,
  normalizeBaseUsername,
  recordFailedLoginAttempt,
  resolveUniqueUsername,
  sanitizeCustomUsername,
  sha256Hex,
  verifyScryptPassword,
} from './serverSecurity.ts';

export const SESSION_COOKIE_NAME = 'hv_trusted_session';

const VALID_ROLES = new Set<PlatformUserRole>([
  'super_admin',
  'admin',
  'department_head',
  'team_member',
  'tekvory_supervisor',
  'teacher',
  'student',
]);

export interface StaffActor {
  kind: 'user' | 'legacy_admin';
  userId: string;
  username: string;
  displayName: string;
  role: PlatformUserRole;
  departmentIds: string[];
  tekvoryGroupIds: string[];
  teamMemberId?: string | null;
  sessionId?: string;
  isTrustedDevice?: boolean;
  userDoc?: Record<string, any>;
}

export interface AuthRouteDeps {
  verifyAdminRequest: (req: express.Request) => Promise<{ authorized: boolean; proofHash?: string }>;
  getServerAdminProofHash: () => Promise<string | null>;
  getFirestoreBase: () => { projectId: string; databaseId: string; apiKey: string; basePath: string };
  fetchFsDoc: (docRelPath: string) => Promise<Record<string, any> | null>;
  listFsCollection: (collectionId: string) => Promise<Record<string, any>[]>;
  commitWithAdminReceipt: (
    writes: any[],
    proofHash: string,
    authHeader?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  toFsFields: (obj: Record<string, any>) => Record<string, any>;
  writeAuditEntry: (
    proofHash: string,
    input: Parameters<typeof buildAuditLogDoc>[0],
    authHeader?: string
  ) => Promise<void>;
  issueAdminBridgeToken?: (role: PlatformUserRole) => Promise<{ adminToken: string; expiresAt: number } | null>;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: express.Request): boolean {
  const xfProto = String(req.header('x-forwarded-proto') || '').toLowerCase();
  return req.secure || xfProto.includes('https');
}

function setSessionCookie(res: express.Response, req: express.Request, token: string, maxAgeMs: number): void {
  const maxAgeSec = Math.max(60, Math.floor(maxAgeMs / 1000));
  const encoded = encodeURIComponent(token);
  if (isHttpsRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encoded}; HttpOnly; Path=/; Max-Age=${maxAgeSec}; SameSite=None; Secure; Partitioned`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encoded}; HttpOnly; Path=/; Max-Age=${maxAgeSec}; SameSite=Lax`
    );
  }
}

function clearSessionCookie(res: express.Response, req: express.Request): void {
  if (isHttpsRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0; SameSite=None; Secure; Partitioned`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`
    );
  }
}

export function sanitizeUserDoc(doc: Record<string, any>): Record<string, any> {
  return {
    id: String(doc.id || ''),
    username: String(doc.username || ''),
    displayNameAr: String(doc.displayNameAr || doc.displayNameEn || doc.username || ''),
    displayNameEn: String(doc.displayNameEn || doc.displayNameAr || doc.username || ''),
    email: doc.email ? String(doc.email) : '',
    phone: doc.phone ? String(doc.phone) : '',
    role: (VALID_ROLES.has(doc.role) ? doc.role : 'team_member') as PlatformUserRole,
    status: doc.status === 'disabled' ? 'disabled' : 'active',
    departmentIds: Array.isArray(doc.departmentIds) ? doc.departmentIds.map(String) : [],
    tekvoryGroupIds: Array.isArray(doc.tekvoryGroupIds) ? doc.tekvoryGroupIds.map(String) : [],
    teamMemberId: doc.teamMemberId ? String(doc.teamMemberId) : null,
    forcePasswordChange: Boolean(doc.forcePasswordChange),
    lastLoginAt: doc.lastLoginAt || null,
    createdAt: doc.createdAt || '',
    updatedAt: doc.updatedAt || '',
  };
}

function summarizeUserAgent(ua: string): string {
  const s = String(ua || '').trim();
  if (!s) return 'Unknown Browser';
  const os = s.includes('Android')
    ? 'Android'
    : s.includes('iPhone') || s.includes('iPad')
    ? 'iOS'
    : s.includes('Windows')
    ? 'Windows'
    : s.includes('Mac OS')
    ? 'macOS'
    : s.includes('Linux')
    ? 'Linux'
    : 'Device';
  const browser = s.includes('Edg/')
    ? 'Edge'
    : s.includes('Chrome/')
    ? 'Chrome'
    : s.includes('Firefox/')
    ? 'Firefox'
    : s.includes('Safari/')
    ? 'Safari'
    : 'Web Client';
  return `${browser} · ${os}`;
}

function maskIp(ip: string): string {
  const clean = String(ip || '').trim();
  if (!clean || clean === 'unknown') return 'hidden';
  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
  }
  return clean.slice(0, 10) + '***';
}

function passesCookieCsrfCheck(req: express.Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (req.header('x-hv-client') === '1' || req.header('x-requested-with')) {
    return true;
  }
  const origin = req.header('origin');
  const host = req.header('x-forwarded-host') || req.header('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function createUserSessionResolver(deps: Pick<AuthRouteDeps, 'fetchFsDoc' | 'listFsCollection'>) {
  return async function resolveUserSession(req: express.Request): Promise<{
    authorized: boolean;
    actor?: StaffActor;
    session?: Record<string, any>;
    viaCookieOnly?: boolean;
  }> {
    let rawToken = String(req.header('x-user-token') || '').trim();
    let viaCookieOnly = false;

    if (!rawToken) {
      const authHeader = String(req.header('authorization') || '').trim();
      if (authHeader.startsWith('Bearer hv_u_')) {
        rawToken = authHeader.slice(7).trim();
      }
    }

    if (!rawToken) {
      const cookies = parseCookies(req.header('cookie'));
      if (cookies[SESSION_COOKIE_NAME]) {
        rawToken = cookies[SESSION_COOKIE_NAME];
        viaCookieOnly = true;
      }
    }

    if (!rawToken || !rawToken.startsWith('hv_u_')) {
      return { authorized: false };
    }

    if (viaCookieOnly && !passesCookieCsrfCheck(req)) {
      return { authorized: false };
    }

    const tokenHash = sha256Hex(rawToken);
    const sessions = await deps.listFsCollection('userSessions').catch(() => []);
    const matched = sessions.find(
      (s) => s.tokenHash === tokenHash && s.revoked !== true
    );
    if (!matched) {
      return { authorized: false };
    }

    const expMs = Number(matched.expiresAtMs || 0);
    if (!expMs || Date.now() > expMs) {
      return { authorized: false };
    }

    const user = await deps.fetchFsDoc(`users/${encodeURIComponent(String(matched.userId))}`);
    if (!user || user.status !== 'active') {
      return { authorized: false };
    }

    const sanitized = sanitizeUserDoc(user);
    return {
      authorized: true,
      viaCookieOnly,
      session: matched,
      actor: {
        kind: 'user',
        userId: sanitized.id,
        username: sanitized.username,
        displayName: sanitized.displayNameAr || sanitized.displayNameEn || sanitized.username,
        role: sanitized.role,
        departmentIds: sanitized.departmentIds,
        tekvoryGroupIds: sanitized.tekvoryGroupIds,
        teamMemberId: sanitized.teamMemberId,
        sessionId: String(matched.id),
        isTrustedDevice: Boolean(matched.isTrustedDevice),
        userDoc: sanitized,
      },
    };
  };
}

export function registerAuthRoutes(
  app: express.Express,
  deps: AuthRouteDeps & {
    resolveActor: (req: express.Request) => Promise<{
      authorized: boolean;
      actor?: StaffActor;
      proofHash?: string;
    }>;
  }
) {
  const {
    verifyAdminRequest,
    getServerAdminProofHash,
    getFirestoreBase,
    fetchFsDoc,
    listFsCollection,
    commitWithAdminReceipt,
    toFsFields,
    writeAuditEntry,
    resolveActor,
    issueAdminBridgeToken,
  } = deps;

  const loginRateLimit = createRateLimitMiddleware(30, 60 * 1000);
  const resolveUserSession = createUserSessionResolver({ fetchFsDoc, listFsCollection });

  // -------------------------------------------------------------------------
  // Unified Staff / Team Member / Department Head / TEKVORY Supervisor Login
  // -------------------------------------------------------------------------
  app.post('/api/auth/login', loginRateLimit, async (req, res) => {
    try {
      const body = (req.body || {}) as {
        username?: string;
        password?: string;
        rememberDevice?: boolean;
        deviceLabel?: string;
      };
      const rawIdentifier = String(body.username || '').trim().toLowerCase();
      const rawPassword = String(body.password || '');
      const rememberDevice = Boolean(body.rememberDevice);

      if (!rawIdentifier || !rawPassword) {
        return res.status(400).json({
          success: false,
          error: 'MISSING_CREDENTIALS',
        });
      }

      const ip = getClientIp(req);
      const rateKey = `user_login:${ip}:${rawIdentifier.slice(0, 48)}`;
      const limit = checkLoginRateLimit(rateKey, 8, 15 * 60 * 1000);
      if (!limit.allowed) {
        return res.status(429).json({
          success: false,
          error: 'TOO_MANY_ATTEMPTS',
          retryAfterSec: limit.retryAfterSec,
        });
      }

      const users = await listFsCollection('users').catch(() => []);
      const user = users.find(
        (u) =>
          String(u.username || '').trim().toLowerCase() === rawIdentifier ||
          (u.email && String(u.email).trim().toLowerCase() === rawIdentifier)
      );

      if (
        !user ||
        user.status !== 'active' ||
        !user.passwordHash ||
        !user.passwordSalt ||
        !verifyScryptPassword(rawPassword, String(user.passwordHash), String(user.passwordSalt))
      ) {
        recordFailedLoginAttempt(rateKey, 15 * 60 * 1000, 8);
        return res.status(401).json({
          success: false,
          error: user?.status === 'disabled' ? 'ACCOUNT_DISABLED' : 'INVALID_CREDENTIALS',
        });
      }

      clearLoginAttempts(rateKey);

      const proofHash = await getServerAdminProofHash();
      if (!proofHash) {
        return res.status(503).json({ success: false, error: 'SECURITY_NOT_READY' });
      }

      const rawToken = `hv_u_${crypto.randomBytes(32).toString('base64url')}`;
      const tokenHash = sha256Hex(rawToken);
      const ttlMs = rememberDevice ? TRUSTED_DEVICE_MAX_AGE_MS : STANDARD_SESSION_MAX_AGE_MS;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expiresAtMs = nowMs + ttlMs;
      const expiresAtIso = new Date(expiresAtMs).toISOString();
      const sessionId = `sess_${nowMs}_${crypto.randomBytes(5).toString('hex')}`;
      const uaSummary = summarizeUserAgent(String(req.header('user-agent') || ''));
      const cleanLabel =
        String(body.deviceLabel || '').trim().slice(0, 80) || uaSummary;

      const sessionDoc = {
        id: sessionId,
        userId: String(user.id),
        tokenHash,
        deviceLabel: cleanLabel,
        userAgentSummary: uaSummary,
        ipMasked: maskIp(ip),
        isTrustedDevice: rememberDevice,
        revoked: false,
        createdAt: nowIso,
        lastSeenAt: nowIso,
        expiresAt: expiresAtIso,
        expiresAtMs,
      };

      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        {
          update: {
            name: `${basePath}/userSessions/${encodeURIComponent(sessionId)}`,
            fields: toFsFields(sessionDoc),
          },
        },
        {
          update: {
            name: `${basePath}/users/${encodeURIComponent(String(user.id))}`,
            fields: toFsFields({
              ...user,
              _docName: undefined,
              lastLoginAt: nowIso,
              updatedAt: nowIso,
            }),
          },
        },
      ];

      if (rememberDevice) {
        const deviceId = `td_${nowMs}_${crypto.randomBytes(5).toString('hex')}`;
        writes.push({
          update: {
            name: `${basePath}/trustedDevices/${encodeURIComponent(deviceId)}`,
            fields: toFsFields({
              id: deviceId,
              userId: String(user.id),
              sessionId,
              tokenHash,
              deviceLabel: cleanLabel,
              userAgentSummary: uaSummary,
              revoked: false,
              createdAt: nowIso,
              expiresAt: expiresAtIso,
              expiresAtMs,
            }),
          },
        });
      }

      // Clean unused _docName property on user payload before toFsFields
      const cleanUserCopy: Record<string, any> = { ...user, lastLoginAt: nowIso, updatedAt: nowIso };
      delete cleanUserCopy._docName;
      writes[1].update.fields = toFsFields(cleanUserCopy);

      const saved = await commitWithAdminReceipt(writes, proofHash);
      if (!saved.ok) {
        return res.status(502).json({ success: false, error: saved.error || 'SESSION_SAVE_FAILED' });
      }

      setSessionCookie(res, req, rawToken, ttlMs);

      const sanitized = sanitizeUserDoc(cleanUserCopy);
      void writeAuditEntry(proofHash, {
        actorId: sanitized.id,
        actorName: sanitized.displayNameEn || sanitized.username,
        actorRole: sanitized.role,
        action: 'user_login',
        targetType: 'session',
        targetId: sessionId,
        summary: `User ${sanitized.username} logged in (${rememberDevice ? 'trusted 90d' : 'standard 12h'})`,
      });

      const bridge =
        issueAdminBridgeToken && (sanitized.role === 'super_admin' || sanitized.role === 'admin')
          ? await issueAdminBridgeToken(sanitized.role)
          : null;

      return res.json({
        success: true,
        user: sanitized,
        accessToken: rawToken,
        sessionId,
        expiresAt: expiresAtMs,
        isTrustedDevice: rememberDevice,
        adminToken: bridge?.adminToken || null,
        adminExpiresAt: bridge?.expiresAt || null,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'LOGIN_FAILED' });
    }
  });

  // -------------------------------------------------------------------------
  // Current Session Inspection (/api/auth/me)
  // -------------------------------------------------------------------------
  app.get('/api/auth/me', async (req, res) => {
    try {
      const resolved = await resolveUserSession(req);
      if (resolved.authorized && resolved.actor?.userDoc) {
        const uRole = resolved.actor.userDoc.role as PlatformUserRole;
        const bridge =
          issueAdminBridgeToken && (uRole === 'super_admin' || uRole === 'admin')
            ? await issueAdminBridgeToken(uRole)
            : null;
        return res.json({
          authenticated: true,
          user: resolved.actor.userDoc,
          sessionId: resolved.actor.sessionId,
          isTrustedDevice: Boolean(resolved.actor.isTrustedDevice),
          expiresAt: Number(resolved.session?.expiresAtMs || 0),
          adminToken: bridge?.adminToken || null,
          adminExpiresAt: bridge?.expiresAt || null,
        });
      }
      const adminCheck = await verifyAdminRequest(req);
      if (adminCheck.authorized) {
        return res.json({
          authenticated: true,
          legacyAdmin: true,
          user: {
            id: 'admin',
            username: 'admin',
            displayNameAr: 'المسؤول العام',
            displayNameEn: 'Administrator',
            role: 'super_admin',
            status: 'active',
            departmentIds: [],
            tekvoryGroupIds: [],
            forcePasswordChange: false,
            createdAt: '',
            updatedAt: '',
          },
        });
      }
      return res.status(401).json({ authenticated: false });
    } catch (err: any) {
      return res.status(500).json({ authenticated: false, error: err?.message || 'AUTH_CHECK_FAILED' });
    }
  });

  // -------------------------------------------------------------------------
  // Voluntary Self-Service Password Change (NO forced reset!)
  // -------------------------------------------------------------------------
  app.post('/api/auth/change-password', async (req, res) => {
    try {
      const resolved = await resolveUserSession(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ success: false, error: 'UNAUTHORIZED' });
      }
      const { currentPassword, newPassword } = (req.body || {}) as {
        currentPassword?: string;
        newPassword?: string;
      };
      if (!currentPassword || !newPassword || String(newPassword).length < 6 || String(newPassword).length > 100) {
        return res.status(400).json({
          success: false,
          error: 'INVALID_PASSWORD_LENGTH',
        });
      }
      const user = await fetchFsDoc(`users/${encodeURIComponent(resolved.actor.userId)}`);
      if (
        !user ||
        !user.passwordHash ||
        !user.passwordSalt ||
        !verifyScryptPassword(String(currentPassword), String(user.passwordHash), String(user.passwordSalt))
      ) {
        return res.status(401).json({ success: false, error: 'WRONG_CURRENT_PASSWORD' });
      }

      const proofHash = await getServerAdminProofHash();
      if (!proofHash) {
        return res.status(503).json({ success: false, error: 'SECURITY_NOT_READY' });
      }

      const { hash, salt } = hashPasswordScrypt(String(newPassword));
      const cleanUser: Record<string, any> = {
        ...user,
        passwordHash: hash,
        passwordSalt: salt,
        forcePasswordChange: false,
        updatedAt: new Date().toISOString(),
      };
      delete cleanUser._docName;

      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/users/${encodeURIComponent(resolved.actor.userId)}`, fields: toFsFields(cleanUser) } }],
        proofHash
      );
      if (!saved.ok) {
        return res.status(502).json({ success: false, error: saved.error || 'PASSWORD_UPDATE_FAILED' });
      }

      void writeAuditEntry(proofHash, {
        actorId: resolved.actor.userId,
        actorName: resolved.actor.displayName,
        actorRole: resolved.actor.role,
        action: 'user_self_password_change',
        targetType: 'user',
        targetId: resolved.actor.userId,
        summary: `User ${resolved.actor.username} updated their own password voluntarily`,
      });

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'PASSWORD_CHANGE_FAILED' });
    }
  });

  // -------------------------------------------------------------------------
  // Active & Trusted Devices Management + Revocation
  // -------------------------------------------------------------------------
  app.get('/api/auth/sessions', async (req, res) => {
    try {
      const resolved = await resolveUserSession(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'UNAUTHORIZED' });
      }
      const allSessions = await listFsCollection('userSessions').catch(() => []);
      const now = Date.now();
      const mine = allSessions
        .filter(
          (s) =>
            s.userId === resolved.actor!.userId &&
            s.revoked !== true &&
            Number(s.expiresAtMs || 0) > now
        )
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .map((s) => ({
          id: String(s.id),
          deviceLabel: String(s.deviceLabel || s.userAgentSummary || 'Web Device'),
          userAgentSummary: String(s.userAgentSummary || ''),
          ipMasked: String(s.ipMasked || 'hidden'),
          isTrustedDevice: Boolean(s.isTrustedDevice),
          createdAt: String(s.createdAt || ''),
          lastSeenAt: String(s.lastSeenAt || s.createdAt || ''),
          expiresAt: String(s.expiresAt || ''),
          isCurrent: s.id === resolved.actor?.sessionId,
        }));

      return res.json({ sessions: mine });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'FAILED_LIST_SESSIONS' });
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    try {
      const resolved = await resolveUserSession(req);
      clearSessionCookie(res, req);

      if (resolved.authorized && resolved.session && resolved.actor) {
        const proofHash = await getServerAdminProofHash();
        if (proofHash) {
          const { basePath } = getFirestoreBase();
          const cleanSess: Record<string, any> = {
            ...resolved.session,
            revoked: true,
            revokedAt: new Date().toISOString(),
          };
          delete cleanSess._docName;
          const writes: any[] = [
            {
              update: {
                name: `${basePath}/userSessions/${encodeURIComponent(String(resolved.session.id))}`,
                fields: toFsFields(cleanSess),
              },
            },
          ];
          const trusted = await listFsCollection('trustedDevices').catch(() => []);
          for (const td of trusted) {
            if (td.sessionId === resolved.session.id && td.revoked !== true) {
              const cleanTd: Record<string, any> = { ...td, revoked: true };
              delete cleanTd._docName;
              writes.push({
                update: {
                  name: `${basePath}/trustedDevices/${encodeURIComponent(String(td.id))}`,
                  fields: toFsFields(cleanTd),
                },
              });
            }
          }
          await commitWithAdminReceipt(writes, proofHash).catch(() => null);
        }
      }

      return res.json({ success: true });
    } catch (err: any) {
      clearSessionCookie(res, req);
      return res.status(500).json({ success: false, error: err?.message || 'LOGOUT_FAILED' });
    }
  });

  app.post('/api/auth/logout-all', async (req, res) => {
    try {
      const resolved = await resolveUserSession(req);
      if (!resolved.authorized || !resolved.actor) {
        clearSessionCookie(res, req);
        return res.status(401).json({ success: false, error: 'UNAUTHORIZED' });
      }
      const proofHash = await getServerAdminProofHash();
      if (!proofHash) return res.status(503).json({ success: false, error: 'SECURITY_NOT_READY' });

      const { basePath } = getFirestoreBase();
      const [sessions, trusted] = await Promise.all([
        listFsCollection('userSessions').catch(() => []),
        listFsCollection('trustedDevices').catch(() => []),
      ]);
      const nowIso = new Date().toISOString();
      const writes: any[] = [];
      for (const s of sessions) {
        if (s.userId === resolved.actor.userId && s.revoked !== true) {
          const clean: Record<string, any> = { ...s, revoked: true, revokedAt: nowIso };
          delete clean._docName;
          writes.push({
            update: { name: `${basePath}/userSessions/${encodeURIComponent(String(s.id))}`, fields: toFsFields(clean) },
          });
        }
      }
      for (const td of trusted) {
        if (td.userId === resolved.actor.userId && td.revoked !== true) {
          const clean: Record<string, any> = { ...td, revoked: true };
          delete clean._docName;
          writes.push({
            update: { name: `${basePath}/trustedDevices/${encodeURIComponent(String(td.id))}`, fields: toFsFields(clean) },
          });
        }
      }
      if (writes.length > 0) {
        await commitWithAdminReceipt(writes, proofHash);
      }
      clearSessionCookie(res, req);

      void writeAuditEntry(proofHash, {
        actorId: resolved.actor.userId,
        actorName: resolved.actor.displayName,
        actorRole: resolved.actor.role,
        action: 'user_logout_all_devices',
        targetType: 'user',
        targetId: resolved.actor.userId,
        summary: `Revoked all active & trusted devices (${writes.length} records)`,
      });

      return res.json({ success: true, revokedCount: writes.length });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'LOGOUT_ALL_FAILED' });
    }
  });

  app.delete('/api/auth/sessions/:sessionId', async (req, res) => {
    try {
      const resolved = await resolveUserSession(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ success: false, error: 'UNAUTHORIZED' });
      }
      const targetId = String(req.params.sessionId || '').trim();
      const targetSess = await fetchFsDoc(`userSessions/${encodeURIComponent(targetId)}`);
      if (!targetSess || targetSess.userId !== resolved.actor.userId) {
        return res.status(404).json({ success: false, error: 'SESSION_NOT_FOUND' });
      }
      const proofHash = await getServerAdminProofHash();
      if (!proofHash) return res.status(503).json({ success: false, error: 'SECURITY_NOT_READY' });

      const cleanSess: Record<string, any> = {
        ...targetSess,
        revoked: true,
        revokedAt: new Date().toISOString(),
      };
      delete cleanSess._docName;
      const { basePath } = getFirestoreBase();
      await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/userSessions/${encodeURIComponent(targetId)}`, fields: toFsFields(cleanSess) } }],
        proofHash
      );

      if (targetId === resolved.actor.sessionId) {
        clearSessionCookie(res, req);
      }

      return res.json({ success: true, revokedSessionId: targetId });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'REVOKE_FAILED' });
    }
  });

  // -------------------------------------------------------------------------
  // Admin User Account Management (Requires super_admin / admin / legacy_admin)
  // -------------------------------------------------------------------------
  app.get('/api/admin/users', async (req, res) => {
    try {
      const auth = await resolveActor(req);
      const adminOk = auth.authorized && (auth.actor?.role === 'super_admin' || auth.actor?.role === 'admin');
      if (!adminOk) {
        const legacy = await verifyAdminRequest(req);
        if (!legacy.authorized) {
          return res.status(401).json({ error: 'Unauthorized administrator request.' });
        }
      }

      const rawUsers = await listFsCollection('users').catch(() => []);
      const users = rawUsers
        .map(sanitizeUserDoc)
        .sort((a, b) => a.displayNameEn.localeCompare(b.displayNameEn));
      return res.json({ users });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to fetch users.' });
    }
  });

  app.post('/api/admin/users', async (req, res) => {
    try {
      const auth = await resolveActor(req);
      const legacy = auth.authorized ? null : await verifyAdminRequest(req);
      const proofHash = auth.proofHash || legacy?.proofHash || (await getServerAdminProofHash());
      const isAllowed =
        (auth.authorized && (auth.actor?.role === 'super_admin' || auth.actor?.role === 'admin')) ||
        Boolean(legacy?.authorized);

      if (!isAllowed || !proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const body = (req.body || {}) as Record<string, any>;
      const displayNameEn = String(body.displayNameEn || '').trim().slice(0, 120);
      const displayNameAr = String(body.displayNameAr || displayNameEn || '').trim().slice(0, 120);
      if (!displayNameEn && !displayNameAr) {
        return res.status(400).json({ error: 'Display name is required.' });
      }

      const role: PlatformUserRole = VALID_ROLES.has(body.role) ? body.role : 'team_member';
      const existingUsers = await listFsCollection('users').catch(() => []);
      const takenUsernames = new Set(
        existingUsers.map((u) => String(u.username || '').trim().toLowerCase()).filter(Boolean)
      );

      let username = '';
      if (body.username && String(body.username).trim()) {
        const cleaned = sanitizeCustomUsername(String(body.username));
        if (cleaned.length < 3) {
          return res.status(400).json({ error: 'Custom username must be at least 3 valid characters.' });
        }
        if (takenUsernames.has(cleaned)) {
          return res.status(409).json({ error: 'USERNAME_TAKEN' });
        }
        username = cleaned;
      } else {
        const base = normalizeBaseUsername(displayNameEn || displayNameAr || 'member');
        username = resolveUniqueUsername(base, takenUsernames);
      }

      // Strictly 8 random alphanumeric characters with NO forced first-login password change
      const temporaryPassword = generateTempPassword8();
      const { hash, salt } = hashPasswordScrypt(temporaryPassword);

      const nowIso = new Date().toISOString();
      const userId = `usr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const newUserDoc = {
        id: userId,
        username,
        displayNameAr: displayNameAr || displayNameEn,
        displayNameEn: displayNameEn || displayNameAr,
        email: String(body.email || '').trim().slice(0, 140),
        phone: String(body.phone || '').trim().slice(0, 40),
        role,
        status: body.status === 'disabled' ? 'disabled' : 'active',
        departmentIds: Array.isArray(body.departmentIds) ? body.departmentIds.map(String) : [],
        tekvoryGroupIds: Array.isArray(body.tekvoryGroupIds) ? body.tekvoryGroupIds.map(String) : [],
        teamMemberId: body.teamMemberId ? String(body.teamMemberId).trim() : null,
        passwordHash: hash,
        passwordSalt: salt,
        forcePasswordChange: false,
        lastLoginAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        {
          update: {
            name: `${basePath}/users/${encodeURIComponent(userId)}`,
            fields: toFsFields(newUserDoc),
          },
        },
      ];

      // Optionally link existing teamMembers record seamlessly
      if (newUserDoc.teamMemberId) {
        const existingMember = await fetchFsDoc(`teamMembers/${encodeURIComponent(newUserDoc.teamMemberId)}`);
        if (existingMember) {
          const cleanMember: Record<string, any> = {
            ...existingMember,
            userId,
            username,
            updatedAt: nowIso,
          };
          delete cleanMember._docName;
          writes.push({
            update: {
              name: `${basePath}/teamMembers/${encodeURIComponent(newUserDoc.teamMemberId)}`,
              fields: toFsFields(cleanMember),
            },
          });
        }
      }

      const saved = await commitWithAdminReceipt(writes, proofHash, req.header('authorization'));
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to create user account.' });
      }

      const sanitized = sanitizeUserDoc(newUserDoc);
      void writeAuditEntry(
        proofHash,
        {
          actorId: auth.actor?.userId || 'admin',
          actorName: auth.actor?.displayName || 'Administrator',
          actorRole: auth.actor?.role || 'admin',
          action: 'admin_create_user',
          targetType: 'user',
          targetId: userId,
          summary: `Created account @${username} (${role})`,
          after: { id: userId, username, role, departmentIds: sanitized.departmentIds },
        },
        req.header('authorization')
      );

      return res.json({
        success: true,
        user: sanitized,
        temporaryPassword,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to create user account.' });
    }
  });

  app.patch('/api/admin/users/:id', async (req, res) => {
    try {
      const auth = await resolveActor(req);
      const legacy = auth.authorized ? null : await verifyAdminRequest(req);
      const proofHash = auth.proofHash || legacy?.proofHash || (await getServerAdminProofHash());
      const isAllowed =
        (auth.authorized && (auth.actor?.role === 'super_admin' || auth.actor?.role === 'admin')) ||
        Boolean(legacy?.authorized);

      if (!isAllowed || !proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const targetId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`users/${encodeURIComponent(targetId)}`);
      if (!existing) {
        return res.status(404).json({ error: 'User not found.' });
      }

      const body = (req.body || {}) as Record<string, any>;
      let nextUsername = String(existing.username || '');
      if (body.username !== undefined) {
        const cleaned = sanitizeCustomUsername(String(body.username));
        if (cleaned.length < 3) {
          return res.status(400).json({ error: 'Username must be at least 3 valid characters.' });
        }
        if (cleaned !== nextUsername) {
          const allUsers = await listFsCollection('users').catch(() => []);
          const duplicate = allUsers.some(
            (u) => u.id !== targetId && String(u.username || '').toLowerCase() === cleaned
          );
          if (duplicate) {
            return res.status(409).json({ error: 'USERNAME_TAKEN' });
          }
          nextUsername = cleaned;
        }
      }

      const nextStatus = body.status === 'disabled' ? 'disabled' : body.status === 'active' ? 'active' : existing.status;
      const nextRole = body.role && VALID_ROLES.has(body.role) ? body.role : existing.role;
      const nowIso = new Date().toISOString();

      const updatedDoc: Record<string, any> = {
        ...existing,
        username: nextUsername,
        displayNameAr:
          body.displayNameAr !== undefined ? String(body.displayNameAr).trim().slice(0, 120) : existing.displayNameAr,
        displayNameEn:
          body.displayNameEn !== undefined ? String(body.displayNameEn).trim().slice(0, 120) : existing.displayNameEn,
        email: body.email !== undefined ? String(body.email).trim().slice(0, 140) : existing.email,
        phone: body.phone !== undefined ? String(body.phone).trim().slice(0, 40) : existing.phone,
        role: nextRole,
        status: nextStatus,
        departmentIds:
          body.departmentIds !== undefined
            ? Array.isArray(body.departmentIds)
              ? body.departmentIds.map(String)
              : []
            : existing.departmentIds || [],
        tekvoryGroupIds:
          body.tekvoryGroupIds !== undefined
            ? Array.isArray(body.tekvoryGroupIds)
              ? body.tekvoryGroupIds.map(String)
              : []
            : existing.tekvoryGroupIds || [],
        teamMemberId:
          body.teamMemberId !== undefined
            ? body.teamMemberId
              ? String(body.teamMemberId)
              : null
            : existing.teamMemberId ?? null,
        updatedAt: nowIso,
      };
      delete updatedDoc._docName;

      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        {
          update: {
            name: `${basePath}/users/${encodeURIComponent(targetId)}`,
            fields: toFsFields(updatedDoc),
          },
        },
      ];

      // If account was disabled, immediately revoke all active sessions
      if (nextStatus === 'disabled' && existing.status !== 'disabled') {
        const sessions = await listFsCollection('userSessions').catch(() => []);
        for (const s of sessions) {
          if (s.userId === targetId && s.revoked !== true) {
            const cleanS: Record<string, any> = { ...s, revoked: true, revokedAt: nowIso };
            delete cleanS._docName;
            writes.push({
              update: {
                name: `${basePath}/userSessions/${encodeURIComponent(String(s.id))}`,
                fields: toFsFields(cleanS),
              },
            });
          }
        }
      }

      const saved = await commitWithAdminReceipt(writes, proofHash, req.header('authorization'));
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to update user.' });
      }

      const sanitized = sanitizeUserDoc(updatedDoc);
      void writeAuditEntry(
        proofHash,
        {
          actorId: auth.actor?.userId || 'admin',
          actorName: auth.actor?.displayName || 'Administrator',
          actorRole: auth.actor?.role || 'admin',
          action: 'admin_update_user',
          targetType: 'user',
          targetId,
          summary: `Updated account @${sanitized.username} (${sanitized.role}, ${sanitized.status})`,
          after: { role: sanitized.role, status: sanitized.status, departmentIds: sanitized.departmentIds },
        },
        req.header('authorization')
      );

      return res.json({ success: true, user: sanitized });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update user.' });
    }
  });

  app.post('/api/admin/users/:id/reset-password', async (req, res) => {
    try {
      const auth = await resolveActor(req);
      const legacy = auth.authorized ? null : await verifyAdminRequest(req);
      const proofHash = auth.proofHash || legacy?.proofHash || (await getServerAdminProofHash());
      const isAllowed =
        (auth.authorized && (auth.actor?.role === 'super_admin' || auth.actor?.role === 'admin')) ||
        Boolean(legacy?.authorized);

      if (!isAllowed || !proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const targetId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`users/${encodeURIComponent(targetId)}`);
      if (!existing) {
        return res.status(404).json({ error: 'User not found.' });
      }

      // Strictly 8 random alphanumeric characters with NO forced password change
      const temporaryPassword = generateTempPassword8();
      const { hash, salt } = hashPasswordScrypt(temporaryPassword);
      const nowIso = new Date().toISOString();

      const updatedDoc: Record<string, any> = {
        ...existing,
        passwordHash: hash,
        passwordSalt: salt,
        forcePasswordChange: false,
        updatedAt: nowIso,
      };
      delete updatedDoc._docName;

      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        {
          update: {
            name: `${basePath}/users/${encodeURIComponent(targetId)}`,
            fields: toFsFields(updatedDoc),
          },
        },
      ];

      // Revoke active sessions so old credentials/sessions cannot persist
      const sessions = await listFsCollection('userSessions').catch(() => []);
      for (const s of sessions) {
        if (s.userId === targetId && s.revoked !== true) {
          const cleanS: Record<string, any> = { ...s, revoked: true, revokedAt: nowIso };
          delete cleanS._docName;
          writes.push({
            update: {
              name: `${basePath}/userSessions/${encodeURIComponent(String(s.id))}`,
              fields: toFsFields(cleanS),
            },
          });
        }
      }

      const saved = await commitWithAdminReceipt(writes, proofHash, req.header('authorization'));
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to reset password.' });
      }

      void writeAuditEntry(
        proofHash,
        {
          actorId: auth.actor?.userId || 'admin',
          actorName: auth.actor?.displayName || 'Administrator',
          actorRole: auth.actor?.role || 'admin',
          action: 'admin_reset_user_password',
          targetType: 'user',
          targetId,
          summary: `Issued new 8-char password for @${existing.username} and revoked old sessions`,
        },
        req.header('authorization')
      );

      return res.json({
        success: true,
        temporaryPassword,
        user: sanitizeUserDoc(updatedDoc),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to reset password.' });
    }
  });

  app.get('/api/admin/users/:id/sessions', async (req, res) => {
    try {
      const auth = await resolveActor(req);
      const legacy = auth.authorized ? null : await verifyAdminRequest(req);
      const isAllowed =
        (auth.authorized && (auth.actor?.role === 'super_admin' || auth.actor?.role === 'admin')) ||
        Boolean(legacy?.authorized);

      if (!isAllowed) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const targetId = String(req.params.id || '').trim();
      const sessions = await listFsCollection('userSessions').catch(() => []);
      const now = Date.now();
      const active = sessions
        .filter((s) => s.userId === targetId && s.revoked !== true && Number(s.expiresAtMs || 0) > now)
        .map((s) => ({
          id: String(s.id),
          deviceLabel: String(s.deviceLabel || s.userAgentSummary || 'Device'),
          userAgentSummary: String(s.userAgentSummary || ''),
          ipMasked: String(s.ipMasked || 'hidden'),
          isTrustedDevice: Boolean(s.isTrustedDevice),
          createdAt: String(s.createdAt || ''),
          lastSeenAt: String(s.lastSeenAt || ''),
          expiresAt: String(s.expiresAt || ''),
        }));
      return res.json({ sessions: active });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to fetch sessions.' });
    }
  });

  app.delete('/api/admin/users/:id/sessions', async (req, res) => {
    try {
      const auth = await resolveActor(req);
      const legacy = auth.authorized ? null : await verifyAdminRequest(req);
      const proofHash = auth.proofHash || legacy?.proofHash || (await getServerAdminProofHash());
      const isAllowed =
        (auth.authorized && (auth.actor?.role === 'super_admin' || auth.actor?.role === 'admin')) ||
        Boolean(legacy?.authorized);

      if (!isAllowed || !proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const targetId = String(req.params.id || '').trim();
      const nowIso = new Date().toISOString();
      const { basePath } = getFirestoreBase();
      const [sessions, trusted] = await Promise.all([
        listFsCollection('userSessions').catch(() => []),
        listFsCollection('trustedDevices').catch(() => []),
      ]);
      const writes: any[] = [];
      for (const s of sessions) {
        if (s.userId === targetId && s.revoked !== true) {
          const clean: Record<string, any> = { ...s, revoked: true, revokedAt: nowIso };
          delete clean._docName;
          writes.push({
            update: { name: `${basePath}/userSessions/${encodeURIComponent(String(s.id))}`, fields: toFsFields(clean) },
          });
        }
      }
      for (const td of trusted) {
        if (td.userId === targetId && td.revoked !== true) {
          const clean: Record<string, any> = { ...td, revoked: true };
          delete clean._docName;
          writes.push({
            update: { name: `${basePath}/trustedDevices/${encodeURIComponent(String(td.id))}`, fields: toFsFields(clean) },
          });
        }
      }
      if (writes.length > 0) {
        await commitWithAdminReceipt(writes, proofHash, req.header('authorization'));
      }
      void writeAuditEntry(
        proofHash,
        {
          actorId: auth.actor?.userId || 'admin',
          actorName: auth.actor?.displayName || 'Administrator',
          actorRole: auth.actor?.role || 'admin',
          action: 'admin_revoke_user_sessions',
          targetType: 'user',
          targetId,
          summary: `Force-revoked all sessions for user ${targetId} (${writes.length} records)`,
        },
        req.header('authorization')
      );
      return res.json({ success: true, revokedCount: writes.length });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to revoke sessions.' });
    }
  });
}
