import type express from 'express';
import crypto from 'node:crypto';
import { generateVAPIDKeys, sendNotification, setVapidDetails } from 'web-push';
import type { StaffActor } from './serverAuthRoutes.ts';
import {
  buildAuditLogDoc,
  decryptSecret,
  encryptSecret,
  sha256Hex,
} from './serverSecurity.ts';
import { sanitizeHttpUrl } from './serverUtils.ts';

export interface PushRouteDeps {
  resolveActor: (req: express.Request) => Promise<{
    authorized: boolean;
    actor?: StaffActor;
    proofHash?: string;
  }>;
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
  cryptoSeedSecret: string;
}

function cleanDoc(doc: Record<string, any>): Record<string, any> {
  const copy = { ...doc };
  delete copy._docName;
  return copy;
}

function isAdminRole(role?: string): boolean {
  return role === 'super_admin' || role === 'admin';
}

export function registerPushRoutes(app: express.Express, deps: PushRouteDeps) {
  const {
    resolveActor,
    verifyAdminRequest,
    getServerAdminProofHash,
    getFirestoreBase,
    fetchFsDoc,
    listFsCollection,
    commitWithAdminReceipt,
    toFsFields,
    writeAuditEntry,
    cryptoSeedSecret,
  } = deps;

  let cachedVapid: { publicKey: string; privateKey: string; subject: string } | null = null;

  async function ensureVapidKeys(): Promise<{
    publicKey: string;
    privateKey: string;
    subject: string;
  } | null> {
    const envPub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
    const envPriv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
    const subject = String(process.env.VAPID_SUBJECT || 'mailto:notifications@hacktivators.org').trim();
    if (envPub && envPriv) {
      cachedVapid = { publicKey: envPub, privateKey: envPriv, subject };
      return cachedVapid;
    }
    if (cachedVapid) return cachedVapid;

    const existing = await fetchFsDoc('adminSettings/pushConfig').catch(() => null);
    if (existing?.publicKey && existing?.privateKeyEncrypted) {
      const decrypted = decryptSecret(String(existing.privateKeyEncrypted), cryptoSeedSecret);
      if (decrypted) {
        cachedVapid = {
          publicKey: String(existing.publicKey),
          privateKey: decrypted,
          subject: String(existing.subject || subject),
        };
        return cachedVapid;
      }
    }

    const proofHash = await getServerAdminProofHash();
    if (!proofHash) return null;

    const generated = generateVAPIDKeys();
    const encryptedPriv = encryptSecret(generated.privateKey, cryptoSeedSecret);
    const nowIso = new Date().toISOString();
    const { basePath } = getFirestoreBase();
    const saved = await commitWithAdminReceipt(
      [
        {
          update: {
            name: `${basePath}/adminSettings/pushConfig`,
            fields: toFsFields({
              id: 'pushConfig',
              publicKey: generated.publicKey,
              privateKeyEncrypted: encryptedPriv,
              subject,
              createdAt: String(existing?.createdAt || nowIso),
              updatedAt: nowIso,
            }),
          },
        },
      ],
      proofHash
    );
    if (!saved.ok) return null;
    cachedVapid = { publicKey: generated.publicKey, privateKey: generated.privateKey, subject };
    return cachedVapid;
  }

  async function requireAdminActor(req: express.Request): Promise<{
    ok: boolean;
    proofHash?: string;
    actorId: string;
    actorName: string;
    actorRole: string;
  }> {
    const resolved = await resolveActor(req);
    if (resolved.authorized && resolved.actor && isAdminRole(resolved.actor.role)) {
      const proofHash = resolved.proofHash || (await getServerAdminProofHash()) || undefined;
      return {
        ok: Boolean(proofHash),
        proofHash,
        actorId: resolved.actor.userId,
        actorName: resolved.actor.displayName,
        actorRole: resolved.actor.role,
      };
    }
    const legacy = await verifyAdminRequest(req);
    if (legacy.authorized && legacy.proofHash) {
      return {
        ok: true,
        proofHash: legacy.proofHash,
        actorId: 'admin',
        actorName: 'Administrator',
        actorRole: 'admin',
      };
    }
    return { ok: false, actorId: '', actorName: '', actorRole: '' };
  }

  // -------------------------------------------------------------------------
  // Public VAPID Key + Device Subscription Management
  // -------------------------------------------------------------------------
  app.get('/api/push/vapid-public-key', async (_req, res) => {
    try {
      const keys = await ensureVapidKeys();
      if (!keys) {
        return res.status(503).json({ supported: false, error: 'Push VAPID configuration not ready.' });
      }
      return res.json({ supported: true, publicKey: keys.publicKey });
    } catch (err: any) {
      return res.status(500).json({ supported: false, error: err?.message || 'Failed to read VAPID key.' });
    }
  });

  app.post('/api/push/subscribe', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, any>;
      const sub = (body.subscription || body) as Record<string, any>;
      const endpoint = sanitizeHttpUrl(sub?.endpoint);
      const p256dh = String(sub?.keys?.p256dh || '').trim();
      const auth = String(sub?.keys?.auth || '').trim();
      if (!endpoint || !p256dh || !auth) {
        return res.status(400).json({ error: 'Valid PushSubscription (endpoint + keys) is required.' });
      }

      const proofHash = await getServerAdminProofHash();
      if (!proofHash) return res.status(503).json({ error: 'SECURITY_NOT_READY' });

      const resolved = await resolveActor(req).catch(() => ({ authorized: false as const, actor: undefined }));
      const actor = resolved.authorized ? resolved.actor : undefined;

      const subId = `sub_${sha256Hex(endpoint).slice(0, 32)}`;
      const existing = await fetchFsDoc(`pushSubscriptions/${encodeURIComponent(subId)}`).catch(() => null);
      const nowIso = new Date().toISOString();

      const prefs = (body.preferences || existing?.preferences || {}) as Record<string, any>;
      const normalizedPrefs = {
        announcements: prefs.announcements !== false,
        teamTasks: prefs.teamTasks !== false,
        tekvoryUpdates: prefs.tekvoryUpdates !== false,
        eventAlerts: prefs.eventAlerts !== false,
      };

      const platformHint = ['ios', 'android', 'desktop'].includes(String(body.platformHint))
        ? String(body.platformHint)
        : String(existing?.platformHint || 'desktop');

      const doc = {
        id: subId,
        endpoint,
        keys: { p256dh, auth },
        userId: actor?.userId || (body.userId ? String(body.userId).slice(0, 80) : existing?.userId ?? null),
        role: actor?.role || (body.role ? String(body.role).slice(0, 40) : existing?.role ?? 'guest'),
        departmentIds: actor?.departmentIds || (Array.isArray(existing?.departmentIds) ? existing.departmentIds : []),
        tekvoryGroupIds:
          actor?.tekvoryGroupIds ||
          (Array.isArray(body.tekvoryGroupIds)
            ? body.tekvoryGroupIds.map(String)
            : Array.isArray(existing?.tekvoryGroupIds)
            ? existing.tekvoryGroupIds
            : []),
        studentId: body.studentId ? String(body.studentId).slice(0, 80) : existing?.studentId ?? null,
        academyCode: body.academyCode ? String(body.academyCode).slice(0, 40) : existing?.academyCode ?? null,
        platformHint,
        preferences: normalizedPrefs,
        active: true,
        lastError: null,
        createdAt: String(existing?.createdAt || nowIso),
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/pushSubscriptions/${encodeURIComponent(subId)}`, fields: toFsFields(doc) } }],
        proofHash
      );
      if (!saved.ok) return res.status(502).json({ error: saved.error || 'Failed to save subscription.' });
      return res.json({ success: true, subscriptionId: subId, preferences: normalizedPrefs });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Push subscription failed.' });
    }
  });

  app.post('/api/push/unsubscribe', async (req, res) => {
    try {
      const endpoint = sanitizeHttpUrl(req.body?.endpoint);
      if (!endpoint) return res.status(400).json({ error: 'Valid endpoint is required.' });
      const proofHash = await getServerAdminProofHash();
      if (!proofHash) return res.status(503).json({ error: 'SECURITY_NOT_READY' });

      const subId = `sub_${sha256Hex(endpoint).slice(0, 32)}`;
      const existing = await fetchFsDoc(`pushSubscriptions/${encodeURIComponent(subId)}`).catch(() => null);
      if (!existing) return res.json({ success: true });

      const { basePath } = getFirestoreBase();
      await commitWithAdminReceipt(
        [
          {
            update: {
              name: `${basePath}/pushSubscriptions/${encodeURIComponent(subId)}`,
              fields: toFsFields({ ...cleanDoc(existing), active: false, updatedAt: new Date().toISOString() }),
            },
          },
        ],
        proofHash
      );
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Unsubscribe failed.' });
    }
  });

  app.patch('/api/push/preferences', async (req, res) => {
    try {
      const endpoint = sanitizeHttpUrl(req.body?.endpoint);
      if (!endpoint) return res.status(400).json({ error: 'Valid endpoint is required.' });
      const proofHash = await getServerAdminProofHash();
      if (!proofHash) return res.status(503).json({ error: 'SECURITY_NOT_READY' });

      const subId = `sub_${sha256Hex(endpoint).slice(0, 32)}`;
      const existing = await fetchFsDoc(`pushSubscriptions/${encodeURIComponent(subId)}`).catch(() => null);
      if (!existing) return res.status(404).json({ error: 'Subscription not registered.' });

      const prefs = (req.body?.preferences || {}) as Record<string, any>;
      const normalizedPrefs = {
        announcements: prefs.announcements !== false,
        teamTasks: prefs.teamTasks !== false,
        tekvoryUpdates: prefs.tekvoryUpdates !== false,
        eventAlerts: prefs.eventAlerts !== false,
      };
      const { basePath } = getFirestoreBase();
      await commitWithAdminReceipt(
        [
          {
            update: {
              name: `${basePath}/pushSubscriptions/${encodeURIComponent(subId)}`,
              fields: toFsFields({
                ...cleanDoc(existing),
                preferences: normalizedPrefs,
                updatedAt: new Date().toISOString(),
              }),
            },
          },
        ],
        proofHash
      );
      return res.json({ success: true, preferences: normalizedPrefs });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update preferences.' });
    }
  });

  // -------------------------------------------------------------------------
  // Admin Web Push Broadcast Center & Delivery Logs
  // -------------------------------------------------------------------------
  app.get('/api/admin/push/campaigns', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok) return res.status(401).json({ error: 'Unauthorized administrator request.' });

      const [campaigns, subscriptions] = await Promise.all([
        listFsCollection('pushNotifications').catch(() => []),
        listFsCollection('pushSubscriptions').catch(() => []),
      ]);

      const activeSubs = subscriptions.filter((s) => s.active !== false);
      const byPlatform = { ios: 0, android: 0, desktop: 0 };
      for (const s of activeSubs) {
        const p = s.platformHint;
        if (p === 'ios') byPlatform.ios++;
        else if (p === 'android') byPlatform.android++;
        else byPlatform.desktop++;
      }

      return res.json({
        campaigns: campaigns
          .map(cleanDoc)
          .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))),
        activeSubscribersCount: activeSubs.length,
        byPlatform,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load push campaigns.' });
    }
  });

  app.post('/api/admin/push/send', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }

      const vapid = await ensureVapidKeys();
      if (!vapid) {
        return res.status(503).json({ error: 'VAPID keys could not be initialized.' });
      }
      setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

      const body = (req.body || {}) as Record<string, any>;
      const titleAr = String(body.titleAr || body.titleEn || '').trim().slice(0, 120);
      const titleEn = String(body.titleEn || body.titleAr || '').trim().slice(0, 120);
      const bodyAr = String(body.bodyAr || body.bodyEn || '').trim().slice(0, 320);
      const bodyEn = String(body.bodyEn || body.bodyAr || '').trim().slice(0, 320);
      const audienceType = String(body.audienceType || 'all');
      const audienceTargetId = body.audienceTargetId ? String(body.audienceTargetId).trim() : null;
      const targetView = String(body.targetView || 'welcome').slice(0, 40);

      if (!titleAr || !bodyAr) {
        return res.status(400).json({ error: 'Notification title and message body are required.' });
      }

      const [subscriptions, academyEnrollments] = await Promise.all([
        listFsCollection('pushSubscriptions').catch(() => []),
        audienceType === 'tekvory_group' && audienceTargetId
          ? listFsCollection('academyEnrollments').catch(() => [])
          : Promise.resolve([]),
      ]);

      const groupEnrollCodes = new Set(
        academyEnrollments
          .filter((e) => String(e.groupId) === audienceTargetId && e.status === 'active')
          .map((e) => String(e.enrollmentCode || ''))
      );

      const targets = subscriptions
        .map(cleanDoc)
        .filter((sub) => sub.active !== false && sub.endpoint && sub.keys?.p256dh && sub.keys?.auth)
        .filter((sub) => {
          const role = String(sub.role || 'guest');
          const depts = Array.isArray(sub.departmentIds) ? sub.departmentIds.map(String) : [];
          const grpIds = Array.isArray(sub.tekvoryGroupIds) ? sub.tekvoryGroupIds.map(String) : [];

          switch (audienceType) {
            case 'team_members':
              return ['super_admin', 'admin', 'department_head', 'team_member'].includes(role);
            case 'department':
              return Boolean(audienceTargetId && depts.includes(audienceTargetId));
            case 'individual_member':
              return Boolean(audienceTargetId && sub.userId === audienceTargetId);
            case 'students':
              return Boolean(sub.studentId || role === 'student');
            case 'tekvory_group':
              return Boolean(
                audienceTargetId &&
                  (grpIds.includes(audienceTargetId) ||
                    (sub.academyCode && groupEnrollCodes.has(String(sub.academyCode))))
              );
            case 'event_applicants':
              return sub.preferences?.eventAlerts !== false;
            case 'role':
              return Boolean(audienceTargetId && role === audienceTargetId);
            case 'all':
            default:
              return sub.preferences?.announcements !== false;
          }
        });

      const campaignId = `push_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const nowIso = new Date().toISOString();

      let sentCount = 0;
      let failedCount = 0;
      let prunedCount = 0;
      const { basePath } = getFirestoreBase();
      const writes: any[] = [];

      const payloadString = JSON.stringify({
        title: titleAr,
        titleEn,
        body: bodyAr,
        bodyEn,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: campaignId,
        targetView,
        url: '/w',
        dir: 'rtl',
        campaignId,
      });

      await Promise.all(
        targets.map(async (sub) => {
          try {
            await sendNotification(
              {
                endpoint: String(sub.endpoint),
                keys: {
                  p256dh: String(sub.keys.p256dh),
                  auth: String(sub.keys.auth),
                },
              },
              payloadString
            );
            sentCount++;
          } catch (err: any) {
            const statusCode = Number(err?.statusCode || 0);
            if (statusCode === 404 || statusCode === 410) {
              prunedCount++;
              writes.push({
                update: {
                  name: `${basePath}/pushSubscriptions/${encodeURIComponent(String(sub.id))}`,
                  fields: toFsFields({
                    ...sub,
                    active: false,
                    lastError: `HTTP ${statusCode} Gone`,
                    updatedAt: nowIso,
                  }),
                },
              });
            } else {
              failedCount++;
            }
          }
        })
      );

      const campaignDoc = {
        id: campaignId,
        titleAr,
        titleEn,
        bodyAr,
        bodyEn,
        audienceType,
        audienceTargetId,
        targetView,
        sentCount,
        failedCount,
        prunedCount,
        matchedCount: targets.length,
        createdByName: admin.actorName,
        createdAt: nowIso,
      };

      const logId = `plog_${campaignId}`;
      const logDoc = {
        id: logId,
        campaignId,
        audienceType,
        audienceTargetId,
        matchedCount: targets.length,
        sentCount,
        failedCount,
        prunedCount,
        createdAt: nowIso,
      };

      writes.push(
        { update: { name: `${basePath}/pushNotifications/${encodeURIComponent(campaignId)}`, fields: toFsFields(campaignDoc) } },
        { update: { name: `${basePath}/pushDeliveryLogs/${encodeURIComponent(logId)}`, fields: toFsFields(logDoc) } }
      );

      await commitWithAdminReceipt(writes, admin.proofHash, req.header('authorization'));
      void writeAuditEntry(admin.proofHash, {
        actorId: admin.actorId,
        actorName: admin.actorName,
        actorRole: admin.actorRole,
        action: 'send_push_campaign',
        targetType: 'pushNotifications',
        targetId: campaignId,
        summary: `Broadcast push "${titleEn}" (${audienceType}): sent=${sentCount}, pruned=${prunedCount}, failed=${failedCount}`,
      });

      return res.json({ success: true, campaign: campaignDoc });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Push campaign dispatch failed.' });
    }
  });
}
