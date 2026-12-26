import type express from 'express';
import crypto from 'node:crypto';
import type { StaffActor } from './serverAuthRoutes.ts';
import type { buildAuditLogDoc } from './serverSecurity.ts';
import { isWindowOpenCairo, sanitizeHttpUrl } from './serverUtils.ts';

export interface TekvoryRouteDeps {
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
  normalizeE164Phone: (raw: string) => string;
  isValidE164Phone: (normalized: string) => boolean;
  phonesMatch: (a?: string | null, b?: string | null) => boolean;
}

function cleanDoc(doc: Record<string, any>): Record<string, any> {
  const copy = { ...doc };
  delete copy._docName;
  return copy;
}

function normalizeTekvoryBrand(val: unknown): string {
  const s = String(val || 'TEKVORY')
    .replace(/TEKVORY\s+Academy/gi, 'TEKVORY')
    .trim();
  return s || 'TEKVORY';
}

function isAdminRole(role?: string): boolean {
  return role === 'super_admin' || role === 'admin';
}

function isValidReceiptDataUrl(raw: unknown): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length <= 2_800_000) {
    return s;
  }
  return null;
}

function isEnrollmentConfirmedActive(enrollment: Record<string, any>): boolean {
  if (enrollment.status !== 'active') return false;
  const ps = enrollment.paymentStatus;
  if (!ps || ps === 'confirmed' || ps === 'not_required') return true;
  return false;
}

export function registerTekvoryRoutes(app: express.Express, deps: TekvoryRouteDeps) {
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
    normalizeE164Phone,
    isValidE164Phone,
    phonesMatch,
  } = deps;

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

  function computeGroupStats(
    groups: Record<string, any>[],
    enrollments: Record<string, any>[]
  ): Map<string, number> {
    const counts = new Map<string, number>();
    for (const enr of enrollments) {
      if (!enr.groupId) continue;
      if (enr.status === 'active' || enr.status === 'pending_verification' || enr.status === 'pending') {
        const k = String(enr.groupId);
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    for (const g of groups) {
      if (!counts.has(String(g.id))) counts.set(String(g.id), 0);
    }
    return counts;
  }

  // -------------------------------------------------------------------------
  // Public TEKVORY Courses + Dynamic Groups Overview (whatsappLink STRIPPED!)
  // -------------------------------------------------------------------------
  async function handlePublicOverview(_req: express.Request, res: express.Response) {
    try {
      const [platformDoc, courses, groups, enrollments] = await Promise.all([
        fetchFsDoc('adminSettings/platformConfig'),
        listFsCollection('academyCourses').catch(() => []),
        listFsCollection('academyGroups').catch(() => []),
        listFsCollection('academyEnrollments').catch(() => []),
      ]);
      const nowMs = Date.now();
      const cfg = platformDoc ? cleanDoc(platformDoc) : {};
      const counts = computeGroupStats(groups, enrollments);

      const publishedCourses = courses
        .map(cleanDoc)
        .filter((c) => Boolean(c.published))
        .map((c): Record<string, any> => ({
          ...c,
          effectiveRegistrationOpen:
            Boolean(c.active) &&
            isWindowOpenCairo(Boolean(c.registrationOpen), c.regOpenDate, c.regCloseDate, nowMs),
        }))
        .sort((a, b) => Date.parse(String(b.createdAt || '0')) - Date.parse(String(a.createdAt || '0')));

      const publishedCourseIds = new Set(publishedCourses.map((c) => String(c.id)));
      const publicGroups = groups
        .map(cleanDoc)
        .filter((g) => g.active !== false && publishedCourseIds.has(String(g.courseId)))
        .map((g) => {
          const enrolledCount = counts.get(String(g.id)) || 0;
          const cap = typeof g.capacity === 'number' && g.capacity > 0 ? g.capacity : null;
          const isFull = cap !== null && enrolledCount >= cap;
          return {
            id: String(g.id),
            courseId: String(g.courseId),
            nameAr: String(g.nameAr || ''),
            nameEn: String(g.nameEn || ''),
            scheduleSummary: String(g.scheduleSummary || ''),
            capacity: cap,
            enrolledCount,
            enrollmentStatus: isFull ? 'full' : g.enrollmentStatus || 'open',
            supervisorNames: Array.isArray(g.supervisorNames) ? g.supervisorNames : [],
            // CRITICAL: whatsappLink is NEVER exposed publicly
            instapayInfo: g.instapayInfo || {
              isFree: true,
              handleOrPhone: '',
              recipientName: '',
              amountEgp: 0,
              instructionsAr: '',
              instructionsEn: '',
            },
            active: g.active !== false,
            createdAt: String(g.createdAt || ''),
            updatedAt: String(g.updatedAt || ''),
          };
        });

      return res.json({
        academy: {
          active: isWindowOpenCairo(Boolean(cfg.academyEnabled), cfg.academyOpenAt, cfg.academyCloseAt, nowMs),
          nameAr: normalizeTekvoryBrand(cfg.academyNameAr),
          nameEn: normalizeTekvoryBrand(cfg.academyNameEn),
          logoUrl: cfg.academyLogoUrl || null,
        },
        courses: publishedCourses,
        groups: publicGroups,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load TEKVORY courses.' });
    }
  }

  app.get('/api/academy/courses', handlePublicOverview);
  app.get('/api/tekvory/overview', handlePublicOverview);

  // -------------------------------------------------------------------------
  // Student Enrollment + InstaPay Receipt Submission (NO Auto-Activation!)
  // -------------------------------------------------------------------------
  async function handleEnroll(req: express.Request, res: express.Response) {
    try {
      const body = (req.body || {}) as Record<string, any>;
      const courseId = String(body.courseId || '').trim();
      const groupId = body.groupId ? String(body.groupId).trim() : '';
      const fullName = String(body.fullName || '').trim().slice(0, 120);
      const phone = normalizeE164Phone(String(body.phone || ''));
      const parentPhone = body.parentPhone ? normalizeE164Phone(String(body.parentPhone)) : '';
      const stage = String(body.stage || '').trim().slice(0, 40);
      const grade = String(body.grade || '').trim().toUpperCase().slice(0, 20);
      const age = Number(body.age);

      if (!courseId || fullName.length < 2) return res.status(400).json({ error: 'INVALID_FIELDS' });
      if (!isValidE164Phone(phone)) return res.status(400).json({ error: 'INVALID_PHONE' });
      if (!Number.isInteger(age) || age < 4 || age > 60) return res.status(400).json({ error: 'INVALID_AGE' });

      const [courseDoc, allGroups, allEnrollments, proofHash] = await Promise.all([
        fetchFsDoc(`academyCourses/${encodeURIComponent(courseId)}`),
        listFsCollection('academyGroups').catch(() => []),
        listFsCollection('academyEnrollments').catch(() => []),
        getServerAdminProofHash(),
      ]);

      if (!proofHash) return res.status(503).json({ error: 'SECURITY_UNAVAILABLE' });
      if (!courseDoc || !courseDoc.published || !courseDoc.active) {
        return res.status(404).json({ error: 'COURSE_UNAVAILABLE' });
      }
      if (!isWindowOpenCairo(Boolean(courseDoc.registrationOpen), courseDoc.regOpenDate, courseDoc.regCloseDate)) {
        return res.status(403).json({ error: 'COURSE_REGISTRATION_CLOSED' });
      }

      const courseGroups = allGroups
        .map(cleanDoc)
        .filter((g) => String(g.courseId) === courseId && g.active !== false);

      let selectedGroup: Record<string, any> | null = null;
      if (groupId) {
        selectedGroup = courseGroups.find((g) => String(g.id) === groupId) || null;
        if (!selectedGroup) {
          return res.status(404).json({ error: 'GROUP_NOT_FOUND' });
        }
      } else if (courseGroups.length > 0) {
        return res.status(400).json({ error: 'GROUP_SELECTION_REQUIRED' });
      }

      if (selectedGroup) {
        if (selectedGroup.enrollmentStatus !== 'open') {
          return res.status(403).json({ error: 'GROUP_ENROLLMENT_CLOSED' });
        }
        const counts = computeGroupStats([selectedGroup], allEnrollments);
        const cap =
          typeof selectedGroup.capacity === 'number' && selectedGroup.capacity > 0
            ? selectedGroup.capacity
            : null;
        const currentCount = counts.get(String(selectedGroup.id)) || 0;
        if (cap !== null && currentCount >= cap) {
          return res.status(409).json({ error: 'GROUP_FULL' });
        }
      }

      const existingSame = allEnrollments.find(
        (e) =>
          String(e.courseId) === courseId &&
          (!groupId || String(e.groupId || '') === groupId) &&
          e.status !== 'removed' &&
          e.status !== 'rejected' &&
          phonesMatch(e.phone, phone)
      );
      if (existingSame) {
        const cleanExisting = cleanDoc(existingSame);
        // Never leak whatsappLink on duplicate response either
        return res.status(409).json({
          error: 'ALREADY_ENROLLED_IN_COURSE',
          enrollment: cleanExisting,
        });
      }

      const instapay = selectedGroup?.instapayInfo || { isFree: true, amountEgp: 0 };
      const isPaidGroup = Boolean(selectedGroup && !instapay.isFree && Number(instapay.amountEgp || 0) > 0);

      const paymentReference = String(body.paymentReference || '').trim().slice(0, 120);
      const paymentReceiptDataUrl = body.paymentReceiptDataUrl
        ? isValidReceiptDataUrl(body.paymentReceiptDataUrl)
        : null;

      if (body.paymentReceiptDataUrl && !paymentReceiptDataUrl) {
        return res.status(400).json({ error: 'INVALID_RECEIPT_IMAGE' });
      }

      if (isPaidGroup && (!paymentReceiptDataUrl || paymentReference.length < 3)) {
        return res.status(400).json({ error: 'RECEIPT_AND_REFERENCE_REQUIRED' });
      }

      const nowIso = new Date().toISOString();
      const enrollId = `enr_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const enrollmentCode = `TKV-${crypto.randomInt(100000, 999999)}`;
      const accessToken = `TKV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

      // CRITICAL: Paid enrollments ALWAYS enter pending_verification and NEVER auto-activate!
      const status = isPaidGroup ? 'pending_verification' : 'active';
      const paymentStatus = isPaidGroup ? 'submitted' : 'not_required';

      const payload = {
        id: enrollId,
        courseId,
        groupId: selectedGroup ? String(selectedGroup.id) : '',
        groupNameAr: selectedGroup ? String(selectedGroup.nameAr || '') : '',
        groupNameEn: selectedGroup ? String(selectedGroup.nameEn || '') : '',
        enrollmentCode,
        accessToken,
        fullName,
        phone,
        parentPhone,
        stage,
        grade,
        age,
        status,
        paymentStatus,
        paymentReference: paymentReference || '',
        paymentReceiptDataUrl: paymentReceiptDataUrl || null,
        paymentSubmittedAt: isPaidGroup ? nowIso : null,
        confirmedBy: null,
        confirmedAt: null,
        rejectionReason: null,
        enrolledAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/academyEnrollments/${encodeURIComponent(enrollId)}`, fields: toFsFields(payload) } }],
        proofHash
      );
      if (!result.ok) return res.status(502).json({ error: result.error });

      // Never return paymentReceiptDataUrl back needlessly in response if large, or keep concise
      return res.status(201).json({
        success: true,
        enrollment: { ...payload, paymentReceiptDataUrl: payload.paymentReceiptDataUrl ? '[uploaded]' : null },
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'TEKVORY enrollment failed.' });
    }
  }

  app.post('/api/academy/enroll', handleEnroll);
  app.post('/api/tekvory/enroll', handleEnroll);

  // -------------------------------------------------------------------------
  // Student TEKVORY Portal (WhatsApp link & Sessions STRICTLY locked behind confirmation!)
  // -------------------------------------------------------------------------
  app.post('/api/academy/my-portal', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, any>;
      const enrollmentCode = String(body.enrollmentCode || '').trim().toUpperCase();
      const accessToken = String(body.accessToken || '').trim().toUpperCase();
      const phoneInput = String(body.phone || '').trim();
      const phone = phoneInput ? normalizeE164Phone(phoneInput) : '';

      if (!accessToken) {
        return res.status(400).json({ error: 'ACCESS_TOKEN_REQUIRED' });
      }

      const [enrollments, courses, groups, sessions, notifications, progressDocs] = await Promise.all([
        listFsCollection('academyEnrollments').catch(() => []),
        listFsCollection('academyCourses').catch(() => []),
        listFsCollection('academyGroups').catch(() => []),
        listFsCollection('academySessions').catch(() => []),
        listFsCollection('academyNotifications').catch(() => []),
        listFsCollection('academyGroupProgress').catch(() => []),
      ]);

      const matchingEnrollments = enrollments
        .map(cleanDoc)
        .filter((e) => {
          if (e.status === 'removed') return false;
          if (String(e.accessToken || '').toUpperCase() !== accessToken) return false;
          if (enrollmentCode && String(e.enrollmentCode || '').toUpperCase() === enrollmentCode) return true;
          if (phone && phonesMatch(e.phone, phone)) return true;
          return false;
        });

      if (matchingEnrollments.length === 0) {
        return res.status(403).json({ error: 'INVALID_ACADEMY_CREDENTIALS' });
      }

      const studentPhone = matchingEnrollments[0].phone;
      const allStudentEnrollments = enrollments
        .map(cleanDoc)
        .filter(
          (e) =>
            e.status !== 'removed' &&
            (e.id === matchingEnrollments[0].id || (studentPhone && phonesMatch(e.phone, studentPhone)))
        );

      const confirmedEnrollments = allStudentEnrollments.filter(isEnrollmentConfirmedActive);
      const allEnrolledCourseIds = new Set(allStudentEnrollments.map((e) => String(e.courseId)));
      const confirmedCourseIds = new Set(confirmedEnrollments.map((e) => String(e.courseId)));
      const confirmedGroupIds = new Set(
        confirmedEnrollments.filter((e) => Boolean(e.groupId)).map((e) => String(e.groupId))
      );

      const enrolledCourses = courses
        .map(cleanDoc)
        .filter((c) => allEnrolledCourseIds.has(String(c.id)));

      // CRITICAL: Only expose group whatsappLink for confirmed active enrollments!
      const groupMap = new Map(groups.map((g) => [String(g.id), cleanDoc(g)]));
      const unlockedGroups = confirmedEnrollments
        .filter((e) => Boolean(e.groupId) && groupMap.has(String(e.groupId)))
        .map((e) => {
          const g = groupMap.get(String(e.groupId))!;
          return {
            id: String(g.id),
            courseId: String(g.courseId),
            nameAr: String(g.nameAr || ''),
            nameEn: String(g.nameEn || ''),
            scheduleSummary: String(g.scheduleSummary || ''),
            whatsappLink: sanitizeHttpUrl(g.whatsappLink) || '',
          };
        });

      // Strictly lock sessions & notifications behind confirmed active membership
      const courseSessions = sessions
        .map(cleanDoc)
        .filter((s) => {
          if (!confirmedCourseIds.has(String(s.courseId))) return false;
          if (s.groupId) return confirmedGroupIds.has(String(s.groupId));
          return true;
        })
        .sort((a, b) =>
          `${a.sessionDate || ''} ${a.startTime || ''}`.localeCompare(`${b.sessionDate || ''} ${b.startTime || ''}`)
        );

      const courseNotifications = notifications
        .map(cleanDoc)
        .filter((n) => {
          if (!confirmedCourseIds.has(String(n.courseId))) return false;
          if (n.groupId) return confirmedGroupIds.has(String(n.groupId));
          return true;
        })
        .sort((a, b) => Date.parse(String(b.createdAt || '0')) - Date.parse(String(a.createdAt || '0')));

      const enrollmentIds = new Set(confirmedEnrollments.map((e) => String(e.id)));
      const myProgress = progressDocs
        .map(cleanDoc)
        .filter((p) => enrollmentIds.has(String(p.enrollmentId)));

      const sanitizedEnrollments = allStudentEnrollments.map((e) => ({
        ...e,
        paymentReceiptDataUrl: e.paymentReceiptDataUrl ? '[uploaded]' : null,
      }));

      return res.json({
        enrollments: sanitizedEnrollments,
        courses: enrolledCourses,
        unlockedGroups,
        sessions: courseSessions,
        notifications: courseNotifications,
        progress: myProgress,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load TEKVORY student portal.' });
    }
  });

  // -------------------------------------------------------------------------
  // Admin TEKVORY Overview, Groups CRUD, Courses, Sessions & Manual Payment Verification
  // -------------------------------------------------------------------------
  app.get('/api/admin/academy/overview', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const [platformDoc, courses, groups, enrollments, sessions, notifications, users] = await Promise.all([
        fetchFsDoc('adminSettings/platformConfig'),
        listFsCollection('academyCourses').catch(() => []),
        listFsCollection('academyGroups').catch(() => []),
        listFsCollection('academyEnrollments').catch(() => []),
        listFsCollection('academySessions').catch(() => []),
        listFsCollection('academyNotifications').catch(() => []),
        listFsCollection('users').catch(() => []),
      ]);
      const cfg = platformDoc ? cleanDoc(platformDoc) : {};
      const counts = computeGroupStats(groups, enrollments);
      const userMap = new Map(users.map((u) => [String(u.id), cleanDoc(u)]));

      const enrichedGroups = groups.map(cleanDoc).map((g) => {
        const enrolledCount = counts.get(String(g.id)) || 0;
        const supIds = Array.isArray(g.supervisorUserIds) ? g.supervisorUserIds.map(String) : [];
        return {
          ...g,
          enrolledCount,
          supervisorUserIds: supIds,
          supervisorNames: supIds.map((id) => {
            const u = userMap.get(id);
            return u ? String(u.displayNameAr || u.displayNameEn || u.username) : id;
          }),
        };
      });

      const supervisors = users
        .map(cleanDoc)
        .filter((u) => u.status !== 'disabled' && u.role === 'tekvory_supervisor')
        .map((u) => ({
          id: String(u.id),
          username: String(u.username),
          displayNameAr: String(u.displayNameAr || u.username),
          displayNameEn: String(u.displayNameEn || u.username),
        }));

      return res.json({
        settings: {
          academyEnabled: Boolean(cfg.academyEnabled),
          academyOpenAt: cfg.academyOpenAt || null,
          academyCloseAt: cfg.academyCloseAt || null,
          academyNameAr: normalizeTekvoryBrand(cfg.academyNameAr),
          academyNameEn: normalizeTekvoryBrand(cfg.academyNameEn),
          academyLogoUrl: cfg.academyLogoUrl || null,
          academyLogoPath: cfg.academyLogoPath || null,
        },
        courses: courses
          .map(cleanDoc)
          .sort((a, b) => Date.parse(String(b.createdAt || '0')) - Date.parse(String(a.createdAt || '0'))),
        groups: enrichedGroups,
        supervisors,
        enrollments: enrollments
          .map(cleanDoc)
          .sort((a, b) => Date.parse(String(b.enrolledAt || '0')) - Date.parse(String(a.enrolledAt || '0'))),
        sessions: sessions
          .map(cleanDoc)
          .sort((a, b) => `${b.sessionDate || ''} ${b.startTime || ''}`.localeCompare(`${a.sessionDate || ''} ${a.startTime || ''}`)),
        notifications: notifications.map(cleanDoc),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load TEKVORY overview.' });
    }
  });

  app.post('/api/admin/tekvory/groups', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const body = (req.body || {}) as Record<string, any>;
      const courseId = String(body.courseId || '').trim();
      const nameAr = String(body.nameAr || body.nameEn || '').trim().slice(0, 160);
      const nameEn = String(body.nameEn || body.nameAr || '').trim().slice(0, 160);
      if (!courseId || !nameAr) {
        return res.status(400).json({ error: 'courseId and group name are required.' });
      }

      const id =
        String(body.id || '')
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 70) || `grp_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
      const existing = await fetchFsDoc(`academyGroups/${encodeURIComponent(id)}`);
      const nowIso = new Date().toISOString();

      const rawCap = body.capacity !== undefined ? Number(body.capacity) : existing?.capacity;
      const capacity = Number.isFinite(rawCap) && Number(rawCap) > 0 ? Math.round(Number(rawCap)) : null;

      const enrollmentStatus =
        body.enrollmentStatus === 'closed' || body.enrollmentStatus === 'full' ? body.enrollmentStatus : 'open';

      const whatsappLink = body.whatsappLink
        ? sanitizeHttpUrl(String(body.whatsappLink))
        : existing?.whatsappLink
        ? sanitizeHttpUrl(String(existing.whatsappLink))
        : '';

      const rawIp = (body.instapayInfo || {}) as Record<string, any>;
      const isFree =
        typeof rawIp.isFree === 'boolean' ? rawIp.isFree : Boolean(existing?.instapayInfo?.isFree ?? true);
      const instapayInfo = {
        isFree,
        handleOrPhone: String(rawIp.handleOrPhone ?? existing?.instapayInfo?.handleOrPhone ?? '').trim().slice(0, 120),
        recipientName: String(rawIp.recipientName ?? existing?.instapayInfo?.recipientName ?? '').trim().slice(0, 120),
        amountEgp: isFree ? 0 : Math.max(0, Number(rawIp.amountEgp ?? existing?.instapayInfo?.amountEgp ?? 0)),
        instructionsAr: String(rawIp.instructionsAr ?? existing?.instapayInfo?.instructionsAr ?? '').trim().slice(0, 500),
        instructionsEn: String(rawIp.instructionsEn ?? existing?.instapayInfo?.instructionsEn ?? '').trim().slice(0, 500),
      };

      const supervisorUserIds = Array.isArray(body.supervisorUserIds)
        ? body.supervisorUserIds.map(String).filter(Boolean)
        : Array.isArray(existing?.supervisorUserIds)
        ? existing.supervisorUserIds.map(String)
        : [];

      const doc = {
        id,
        courseId,
        nameAr,
        nameEn,
        scheduleSummary: String(body.scheduleSummary ?? existing?.scheduleSummary ?? '').trim().slice(0, 240),
        capacity,
        enrollmentStatus,
        supervisorUserIds,
        whatsappLink,
        instapayInfo,
        active: typeof body.active === 'boolean' ? body.active : existing?.active ?? true,
        createdAt: String(existing?.createdAt || nowIso),
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        { update: { name: `${basePath}/academyGroups/${encodeURIComponent(id)}`, fields: toFsFields(doc) } },
      ];

      // Also sync tekvoryGroupIds onto referenced supervisors so RBAC matches both directions
      const allUsers = await listFsCollection('users').catch(() => []);
      for (const u of allUsers) {
        if (u.role !== 'tekvory_supervisor') continue;
        const currentIds = Array.isArray(u.tekvoryGroupIds) ? u.tekvoryGroupIds.map(String) : [];
        const shouldHave = supervisorUserIds.includes(String(u.id));
        const hasNow = currentIds.includes(id);
        if (shouldHave && !hasNow) {
          writes.push({
            update: {
              name: `${basePath}/users/${encodeURIComponent(String(u.id))}`,
              fields: toFsFields({ ...cleanDoc(u), tekvoryGroupIds: [...currentIds, id], updatedAt: nowIso }),
            },
          });
        } else if (!shouldHave && hasNow) {
          writes.push({
            update: {
              name: `${basePath}/users/${encodeURIComponent(String(u.id))}`,
              fields: toFsFields({
                ...cleanDoc(u),
                tekvoryGroupIds: currentIds.filter((gid: string) => gid !== id),
                updatedAt: nowIso,
              }),
            },
          });
        }
      }

      const saved = await commitWithAdminReceipt(writes, admin.proofHash, req.header('authorization'));
      if (!saved.ok) return res.status(502).json({ error: saved.error || 'Failed to save TEKVORY group.' });

      void writeAuditEntry(admin.proofHash, {
        actorId: admin.actorId,
        actorName: admin.actorName,
        actorRole: admin.actorRole,
        action: existing ? 'update_tekvory_group' : 'create_tekvory_group',
        targetType: 'academyGroup',
        targetId: id,
        summary: `${existing ? 'Updated' : 'Created'} TEKVORY group "${nameEn}"`,
      });
      return res.json({ success: true, group: doc });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save TEKVORY group.' });
    }
  });

  app.delete('/api/admin/tekvory/groups/:id', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const id = String(req.params.id || '').trim();
      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ delete: `${basePath}/academyGroups/${encodeURIComponent(id)}` }],
        admin.proofHash,
        req.header('authorization')
      );
      if (!saved.ok) return res.status(502).json({ error: saved.error || 'Failed to delete group.' });
      return res.json({ success: true, deletedId: id });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete group.' });
    }
  });

  // Admin-ONLY Payment Verification Endpoint
  app.patch('/api/admin/tekvory/enrollments/:id/verify', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(403).json({ error: 'FORBIDDEN_ADMIN_ONLY_PAYMENT_CONFIRMATION' });
      }
      const enrollId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`academyEnrollments/${encodeURIComponent(enrollId)}`);
      if (!existing) return res.status(404).json({ error: 'Enrollment not found.' });

      const decision = req.body?.decision === 'reject' ? 'reject' : 'approve';
      const rejectionReason = String(req.body?.rejectionReason || '').trim().slice(0, 300);
      const nowIso = new Date().toISOString();

      const updated =
        decision === 'approve'
          ? {
              ...cleanDoc(existing),
              status: 'active',
              paymentStatus: 'confirmed',
              confirmedBy: admin.actorName,
              confirmedAt: nowIso,
              rejectionReason: null,
            }
          : {
              ...cleanDoc(existing),
              status: 'rejected',
              paymentStatus: 'rejected',
              confirmedBy: admin.actorName,
              confirmedAt: nowIso,
              rejectionReason: rejectionReason || 'Payment receipt could not be verified.',
            };

      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/academyEnrollments/${encodeURIComponent(enrollId)}`, fields: toFsFields(updated) } }],
        admin.proofHash,
        req.header('authorization')
      );
      if (!saved.ok) return res.status(502).json({ error: saved.error || 'Failed to update payment status.' });

      void writeAuditEntry(admin.proofHash, {
        actorId: admin.actorId,
        actorName: admin.actorName,
        actorRole: admin.actorRole,
        action: `tekvory_payment_${decision}`,
        targetType: 'academyEnrollment',
        targetId: enrollId,
        summary: `Admin ${decision}ed TEKVORY payment for ${existing.fullName} (${existing.enrollmentCode})`,
      });
      return res.json({ success: true, enrollment: updated });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Payment verification failed.' });
    }
  });

  app.post('/api/admin/academy/courses', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const body = (req.body || {}) as Record<string, any>;
      const id =
        String(body.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 70) ||
        `crs_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
      const existing = await fetchFsDoc(`academyCourses/${encodeURIComponent(id)}`);
      const nameAr = String(body.nameAr || body.nameEn || '').trim().slice(0, 160);
      const nameEn = String(body.nameEn || body.nameAr || '').trim().slice(0, 160);
      if (!nameAr) return res.status(400).json({ error: 'Course name is required.' });

      const nowIso = new Date().toISOString();
      const payload = {
        id,
        nameAr,
        nameEn,
        descriptionAr: String(body.descriptionAr || '').trim().slice(0, 2000),
        descriptionEn: String(body.descriptionEn || '').trim().slice(0, 2000),
        instructor: String(body.instructor || '').trim().slice(0, 120),
        published: typeof body.published === 'boolean' ? body.published : true,
        active: typeof body.active === 'boolean' ? body.active : true,
        registrationOpen: typeof body.registrationOpen === 'boolean' ? body.registrationOpen : true,
        regOpenDate: body.regOpenDate ? String(body.regOpenDate).trim() : null,
        regCloseDate: body.regCloseDate ? String(body.regCloseDate).trim() : null,
        startDate: body.startDate ? String(body.startDate).trim() : null,
        endDate: body.endDate ? String(body.endDate).trim() : null,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/academyCourses/${encodeURIComponent(id)}`, fields: toFsFields(payload) } }],
        admin.proofHash,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, course: payload });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save course.' });
    }
  });

  app.delete('/api/admin/academy/courses/:id', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const courseId = String(req.params.id || '').trim();
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/academyCourses/${encodeURIComponent(courseId)}` }],
        admin.proofHash,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete course.' });
    }
  });

  app.patch('/api/admin/academy/enrollments/:id', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const enrollId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`academyEnrollments/${encodeURIComponent(enrollId)}`);
      if (!existing) return res.status(404).json({ error: 'Enrollment not found.' });
      const validStatuses = ['active', 'pending', 'pending_verification', 'rejected', 'removed'];
      const status = validStatuses.includes(String(req.body?.status)) ? String(req.body.status) : existing.status;
      const updated = {
        ...cleanDoc(existing),
        status,
        paymentStatus: status === 'active' ? 'confirmed' : status === 'rejected' ? 'rejected' : existing.paymentStatus,
      };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/academyEnrollments/${encodeURIComponent(enrollId)}`, fields: toFsFields(updated) } }],
        admin.proofHash,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, enrollment: updated });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update enrollment.' });
    }
  });

  app.delete('/api/admin/academy/enrollments/:id', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const enrollId = String(req.params.id || '').trim();
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/academyEnrollments/${encodeURIComponent(enrollId)}` }],
        admin.proofHash,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to remove enrollment.' });
    }
  });

  app.post('/api/admin/academy/sessions', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const body = (req.body || {}) as Record<string, any>;
      const id =
        String(body.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 70) ||
        `acs_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
      const existing = await fetchFsDoc(`academySessions/${encodeURIComponent(id)}`);

      const courseId = String(body.courseId || '').trim();
      const groupId = body.groupId ? String(body.groupId).trim() : '';
      const courseDoc = courseId ? await fetchFsDoc(`academyCourses/${encodeURIComponent(courseId)}`) : null;
      if (!courseDoc) return res.status(404).json({ error: 'Target TEKVORY course not found.' });

      const titleAr = String(body.titleAr || body.titleEn || '').trim().slice(0, 160);
      const titleEn = String(body.titleEn || body.titleAr || '').trim().slice(0, 160);
      const sessionDate = String(body.sessionDate || '').trim().slice(0, 20);
      const startTime = String(body.startTime || '').trim().slice(0, 20);
      const endTime = String(body.endTime || '').trim().slice(0, 20);
      const meetingLink = sanitizeHttpUrl(body.meetingLink);
      const instructions = String(body.instructions || '').trim().slice(0, 1000);
      const sendNotification = body.sendNotification !== false;

      if (!titleAr || !sessionDate || !startTime || !endTime || !meetingLink) {
        return res.status(400).json({ error: 'Title, date, start/end times, and a valid meeting URL are required.' });
      }

      const nowIso = new Date().toISOString();
      const sessionPayload = {
        id,
        courseId,
        groupId: groupId || null,
        titleAr,
        titleEn,
        sessionDate,
        startTime,
        endTime,
        meetingLink,
        instructions,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        { update: { name: `${basePath}/academySessions/${encodeURIComponent(id)}`, fields: toFsFields(sessionPayload) } },
      ];

      let createdNotification: Record<string, any> | null = null;
      if (sendNotification) {
        const notifId = `acn_${id}`.slice(0, 75);
        createdNotification = {
          id: notifId,
          courseId,
          groupId: groupId || null,
          sessionId: id,
          titleAr: `جلسة أونلاين: ${titleAr} (${courseDoc.nameAr})`,
          titleEn: `Online Session: ${titleEn} (${courseDoc.nameEn})`,
          messageAr: `الموعد: ${sessionDate} (${startTime} - ${endTime})${instructions ? ` · ${instructions}` : ''}`,
          messageEn: `Schedule: ${sessionDate} (${startTime} - ${endTime})${instructions ? ` · ${instructions}` : ''}`,
          meetingLink,
          sessionDate,
          startTime,
          endTime,
          createdAt: nowIso,
        };
        writes.push({
          update: { name: `${basePath}/academyNotifications/${encodeURIComponent(notifId)}`, fields: toFsFields(createdNotification) },
        });
      }

      const result = await commitWithAdminReceipt(writes, admin.proofHash, req.header('authorization'));
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, session: sessionPayload, notification: createdNotification });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save TEKVORY session.' });
    }
  });

  app.delete('/api/admin/academy/sessions/:id', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const sessId = String(req.params.id || '').trim();
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [
          { delete: `${basePath}/academySessions/${encodeURIComponent(sessId)}` },
          { delete: `${basePath}/academyNotifications/${encodeURIComponent(`acn_${sessId}`)}` },
        ],
        admin.proofHash,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete session.' });
    }
  });

  // -------------------------------------------------------------------------
  // Strictly Group-Scoped TEKVORY Supervisor Portal
  // -------------------------------------------------------------------------
  function isSupervisorAuthorizedForGroup(actor: StaffActor, group: Record<string, any>): boolean {
    if (isAdminRole(actor.role)) return true;
    if (actor.role !== 'tekvory_supervisor') return false;
    const gSups = Array.isArray(group.supervisorUserIds) ? group.supervisorUserIds.map(String) : [];
    return gSups.includes(actor.userId) || actor.tekvoryGroupIds.includes(String(group.id));
  }

  app.get('/api/tekvory/supervisor/groups', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const actor = resolved.actor;
      if (!isAdminRole(actor.role) && actor.role !== 'tekvory_supervisor') {
        return res.status(403).json({ error: 'FORBIDDEN_SUPERVISOR_PORTAL' });
      }

      const [groups, courses, enrollments, sessions, progressDocs, notifications] = await Promise.all([
        listFsCollection('academyGroups').catch(() => []),
        listFsCollection('academyCourses').catch(() => []),
        listFsCollection('academyEnrollments').catch(() => []),
        listFsCollection('academySessions').catch(() => []),
        listFsCollection('academyGroupProgress').catch(() => []),
        listFsCollection('academyNotifications').catch(() => []),
      ]);

      const courseMap = new Map(courses.map((c) => [String(c.id), cleanDoc(c)]));
      const assignedGroups = groups
        .map(cleanDoc)
        .filter((g) => isSupervisorAuthorizedForGroup(actor, g));
      const assignedGroupIds = new Set(assignedGroups.map((g) => String(g.id)));
      const assignedCourseIds = new Set(assignedGroups.map((g) => String(g.courseId)));

      // Strip accessToken, receipt images, paymentReference from Supervisor view!
      const students = enrollments
        .map(cleanDoc)
        .filter((e) => e.groupId && assignedGroupIds.has(String(e.groupId)) && isEnrollmentConfirmedActive(e))
        .map((e) => ({
          id: String(e.id),
          courseId: String(e.courseId),
          groupId: String(e.groupId),
          enrollmentCode: String(e.enrollmentCode || ''),
          fullName: String(e.fullName || ''),
          phone: String(e.phone || ''),
          stage: e.stage || '',
          grade: e.grade || '',
          enrolledAt: e.enrolledAt || '',
        }));

      const groupSessions = sessions
        .map(cleanDoc)
        .filter((s) => (s.groupId ? assignedGroupIds.has(String(s.groupId)) : assignedCourseIds.has(String(s.courseId))));

      const progress = progressDocs
        .map(cleanDoc)
        .filter((p) => assignedGroupIds.has(String(p.groupId)));

      const groupNotices = notifications
        .map(cleanDoc)
        .filter((n) => n.groupId && assignedGroupIds.has(String(n.groupId)));

      return res.json({
        groups: assignedGroups.map((g) => ({
          id: g.id,
          courseId: g.courseId,
          courseNameAr: courseMap.get(String(g.courseId))?.nameAr || g.courseId,
          courseNameEn: courseMap.get(String(g.courseId))?.nameEn || g.courseId,
          nameAr: g.nameAr,
          nameEn: g.nameEn,
          scheduleSummary: g.scheduleSummary || '',
          capacity: g.capacity ?? null,
          enrollmentStatus: g.enrollmentStatus || 'open',
          activeCount: students.filter((s) => s.groupId === g.id).length,
        })),
        students,
        sessions: groupSessions,
        progress,
        announcements: groupNotices,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load supervisor groups.' });
    }
  });

  app.post('/api/tekvory/supervisor/progress', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const actor = resolved.actor;
      const body = (req.body || {}) as Record<string, any>;
      const groupId = String(body.groupId || '').trim();
      const enrollmentId = String(body.enrollmentId || '').trim();
      if (!groupId || !enrollmentId) {
        return res.status(400).json({ error: 'groupId and enrollmentId are required.' });
      }

      const [groupDoc, enrollDoc] = await Promise.all([
        fetchFsDoc(`academyGroups/${encodeURIComponent(groupId)}`),
        fetchFsDoc(`academyEnrollments/${encodeURIComponent(enrollmentId)}`),
      ]);
      if (!groupDoc || !isSupervisorAuthorizedForGroup(actor, cleanDoc(groupDoc))) {
        return res.status(403).json({ error: 'FORBIDDEN_OUTSIDE_SUPERVISOR_GROUP' });
      }
      if (!enrollDoc || String(enrollDoc.groupId) !== groupId || !isEnrollmentConfirmedActive(enrollDoc)) {
        return res.status(404).json({ error: 'Confirmed student not found in this group.' });
      }

      const proofHash = resolved.proofHash || (await getServerAdminProofHash());
      if (!proofHash) return res.status(503).json({ error: 'SECURITY_NOT_READY' });

      const attendancePercent = Math.min(100, Math.max(0, Math.round(Number(body.attendancePercent ?? 100))));
      const completedSessions = Math.max(0, Math.round(Number(body.completedSessions ?? 0)));
      const notes = String(body.notes || '').trim().slice(0, 600);
      const id = `prog_${enrollmentId}`;
      const nowIso = new Date().toISOString();

      const doc = {
        id,
        groupId,
        enrollmentId,
        studentName: String(enrollDoc.fullName || ''),
        attendancePercent,
        completedSessions,
        notes,
        updatedBy: actor.displayName,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/academyGroupProgress/${encodeURIComponent(id)}`, fields: toFsFields(doc) } }],
        proofHash,
        req.header('authorization')
      );
      if (!saved.ok) return res.status(502).json({ error: saved.error || 'Failed to save progress.' });
      return res.json({ success: true, progress: doc });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save student progress.' });
    }
  });

  app.post('/api/tekvory/supervisor/announcements', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const actor = resolved.actor;
      const body = (req.body || {}) as Record<string, any>;
      const groupId = String(body.groupId || '').trim();
      const titleAr = String(body.titleAr || body.titleEn || '').trim().slice(0, 160);
      const titleEn = String(body.titleEn || body.titleAr || '').trim().slice(0, 160);
      const messageAr = String(body.messageAr || body.messageEn || '').trim().slice(0, 800);
      const messageEn = String(body.messageEn || body.messageAr || '').trim().slice(0, 800);

      if (!groupId || !titleAr || !messageAr) {
        return res.status(400).json({ error: 'groupId, title, and message are required.' });
      }

      const groupDoc = await fetchFsDoc(`academyGroups/${encodeURIComponent(groupId)}`);
      if (!groupDoc || !isSupervisorAuthorizedForGroup(actor, cleanDoc(groupDoc))) {
        return res.status(403).json({ error: 'FORBIDDEN_OUTSIDE_SUPERVISOR_GROUP' });
      }

      const proofHash = resolved.proofHash || (await getServerAdminProofHash());
      if (!proofHash) return res.status(503).json({ error: 'SECURITY_NOT_READY' });

      const id = `acn_sup_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
      const nowIso = new Date().toISOString();
      const doc = {
        id,
        courseId: String(groupDoc.courseId),
        groupId,
        titleAr,
        titleEn,
        messageAr,
        messageEn,
        createdBy: actor.displayName,
        createdAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/academyNotifications/${encodeURIComponent(id)}`, fields: toFsFields(doc) } }],
        proofHash,
        req.header('authorization')
      );
      if (!saved.ok) return res.status(502).json({ error: saved.error || 'Failed to publish group announcement.' });
      return res.json({ success: true, announcement: doc });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to publish group announcement.' });
    }
  });
}
