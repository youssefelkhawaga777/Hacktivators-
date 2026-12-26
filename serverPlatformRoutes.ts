import type express from 'express';
import crypto from 'node:crypto';
import {
  CAIRO_TIMEZONE,
  CANONICAL_GRADES,
  VALID_GRADE_CODES,
  getStageForGrade,
  isWindowOpenCairo,
  parseCairoScheduleDateTime,
  sanitizeHttpUrl,
} from './serverUtils.ts';

export interface PlatformRouteDeps {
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
  normalizeE164Phone: (raw: string) => string;
  isValidE164Phone: (normalized: string) => boolean;
  phonesMatch: (a?: string | null, b?: string | null) => boolean;
}

const DEFAULT_PLATFORM_CONFIG = {
  groupInviteLink: '',
  groupInviteEnabled: false,
  membershipOpen: false,
  membershipOpenAt: null as string | null,
  membershipCloseAt: null as string | null,
  membershipTitleAr: 'الانضمام إلى فريق Hacktivators',
  membershipTitleEn: 'Join Hacktivators',
  membershipDescAr: 'قدّم للانضمام إلى فريق التنظيم والتدريب والتقنية في Hacktivators.',
  membershipDescEn: 'Apply to join the Hacktivators organizing, mentoring, and technical team.',
  competitionEnabled: false,
  competitionNameAr: '',
  competitionNameEn: '',
  competitionUrl: '',
  competitionStartAt: null as string | null,
  competitionEndAt: null as string | null,
  academyEnabled: false,
  academyOpenAt: null as string | null,
  academyCloseAt: null as string | null,
  academyNameAr: 'TEKVORY',
  academyNameEn: 'TEKVORY',
  academyLogoUrl: null as string | null,
  academyLogoPath: null as string | null,
  updatedAt: '',
};

function normalizeTekvoryName(val: unknown): string {
  const s = String(val || 'TEKVORY')
    .replace(/TEKVORY\s+Academy/gi, 'TEKVORY')
    .trim();
  return s || 'TEKVORY';
}

function cleanDoc(doc: Record<string, any>): Record<string, any> {
  const copy: Record<string, any> = { ...doc };
  delete copy._docName;
  return copy;
}

function sanitizeMediaOrHttpUrl(rawUrl: unknown): string {
  const s = String(rawUrl || '').trim();
  if (/^\/api\/media\/photo\/[a-zA-Z0-9_-]{3,80}$/.test(s)) {
    return s;
  }
  return sanitizeHttpUrl(s);
}

function isGoogleDriveHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'drive.google.com' || h === 'docs.google.com';
}

function extractGoogleDriveFileIdServer(rawUrl: string): { isDrive: boolean; fileId: string | null; isFolder?: boolean } {
  try {
    const u = new URL(rawUrl);
    if (!isGoogleDriveHost(u.hostname)) return { isDrive: false, fileId: null };
    if (u.pathname.includes('/folders/')) return { isDrive: true, fileId: null, isFolder: true };
    const m = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,120})/);
    if (m && m[1]) return { isDrive: true, fileId: m[1] };
    const qId = u.searchParams.get('id');
    if (qId && /^[a-zA-Z0-9_-]{10,120}$/.test(qId)) return { isDrive: true, fileId: qId };
    return { isDrive: true, fileId: null };
  } catch {
    return { isDrive: false, fileId: null };
  }
}

async function probeGoogleDriveAccess(fileId: string): Promise<'accessible' | 'permission_required' | 'not_found' | 'unknown'> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`, {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; HacktivatorsMediaCheck/1.0)',
      },
    });
    if (res.status === 404) return 'not_found';
    if (res.status === 401 || res.status === 403) return 'permission_required';
    const location = res.headers.get('location') || '';
    if (res.status >= 300 && res.status < 400 && location.includes('accounts.google.com')) {
      return 'permission_required';
    }
    if (res.status === 200) {
      const html = (await res.text()).slice(0, 6000);
      if (
        html.includes('accounts.google.com/ServiceLogin') ||
        html.includes('You need access') ||
        html.includes('Request access')
      ) {
        return 'permission_required';
      }
      return 'accessible';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  } finally {
    clearTimeout(timer);
  }
}

export function evaluateEventStatus(evt: Record<string, any>, nowMs: number = Date.now()) {
  const manualStatus = String(evt.status || 'draft');
  const startMs = parseCairoScheduleDateTime(evt.startDate, false);
  const endMs = parseCairoScheduleDateTime(evt.endDate, true);

  let effectiveStatus = manualStatus;
  if (manualStatus === 'archived' || manualStatus === 'inactive' || manualStatus === 'draft') {
    effectiveStatus = manualStatus;
  } else if (manualStatus === 'active') {
    if (endMs !== null && nowMs > endMs) {
      effectiveStatus = 'inactive';
    } else if (startMs !== null && nowMs < startMs) {
      effectiveStatus = 'upcoming';
    } else {
      effectiveStatus = 'active';
    }
  }

  const canAcceptByStatus = manualStatus === 'active' && (endMs === null || nowMs <= endMs);
  const effectiveApplicationsOpen =
    canAcceptByStatus &&
    isWindowOpenCairo(Boolean(evt.applicationsEnabled), evt.appOpenDate, evt.appCloseDate, nowMs);

  return {
    effectiveStatus,
    effectiveApplicationsOpen,
  };
}

export function resolveDynamicIdentity(params: {
  platformCfg: Record<string, any>;
  events: Record<string, any>[];
  nowMs?: number;
}) {
  const nowMs = params.nowMs ?? Date.now();
  const cfg = { ...DEFAULT_PLATFORM_CONFIG, ...params.platformCfg };

  const competitionActive =
    Boolean(cfg.competitionEnabled) &&
    Boolean(sanitizeHttpUrl(cfg.competitionUrl)) &&
    isWindowOpenCairo(true, cfg.competitionStartAt, cfg.competitionEndAt, nowMs);

  const activePhysicalEvent =
    params.events.find((e) => {
      if (e.status !== 'active') return false;
      const startMs = parseCairoScheduleDateTime(e.startDate, false);
      const endMs = parseCairoScheduleDateTime(e.endDate, true);
      if (startMs !== null && nowMs < startMs) return false;
      if (endMs !== null && nowMs > endMs) return false;
      return true;
    }) || null;

  const membershipOpenNow = isWindowOpenCairo(
    Boolean(cfg.membershipOpen),
    cfg.membershipOpenAt,
    cfg.membershipCloseAt,
    nowMs
  );

  const academyActiveNow = isWindowOpenCairo(
    Boolean(cfg.academyEnabled),
    cfg.academyOpenAt,
    cfg.academyCloseAt,
    nowMs
  );

  // Precedence while allowing simultaneous portal access:
  // Competition (when active) -> Physical Event (when active during window) -> Join Hacktivators (when open) -> TEKVORY Academy (when active) -> Normal Hacktivators
  if (competitionActive && (cfg.competitionNameEn || cfg.competitionNameAr)) {
    return {
      mode: 'competition' as const,
      nameEn: String(cfg.competitionNameEn || cfg.competitionNameAr).trim() || 'Hacktivators',
      nameAr: String(cfg.competitionNameAr || cfg.competitionNameEn).trim() || 'Hacktivators',
      competitionActive: true,
      membershipOpenNow,
      academyActiveNow,
      activeEventId: activePhysicalEvent ? String(activePhysicalEvent.id) : null,
    };
  }

  if (activePhysicalEvent) {
    return {
      mode: 'event' as const,
      nameEn: String(activePhysicalEvent.nameEn || activePhysicalEvent.nameAr || 'Hacktivators').trim(),
      nameAr: String(activePhysicalEvent.nameAr || activePhysicalEvent.nameEn || 'Hacktivators').trim(),
      competitionActive: false,
      membershipOpenNow,
      academyActiveNow,
      activeEventId: String(activePhysicalEvent.id),
    };
  }

  if (membershipOpenNow) {
    return {
      mode: 'membership' as const,
      nameEn: 'Join Hacktivators',
      nameAr: 'انضم إلى Hacktivators',
      competitionActive: false,
      membershipOpenNow: true,
      academyActiveNow,
      activeEventId: null,
    };
  }

  if (academyActiveNow) {
    return {
      mode: 'academy' as const,
      nameEn: normalizeTekvoryName(cfg.academyNameEn),
      nameAr: normalizeTekvoryName(cfg.academyNameAr),
      competitionActive: false,
      membershipOpenNow: false,
      academyActiveNow: true,
      activeEventId: null,
    };
  }

  return {
    mode: 'normal' as const,
    nameEn: 'Hacktivators',
    nameAr: 'هاكتيفيتورز',
    competitionActive: false,
    membershipOpenNow: false,
    academyActiveNow: false,
    activeEventId: null,
  };
}

export function registerPlatformRoutes(app: express.Express, deps: PlatformRouteDeps) {
  const {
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
  } = deps;

  async function requireAdminProof(req: express.Request, res: express.Response) {
    const authCheck = await verifyAdminRequest(req);
    if (!authCheck.authorized || !authCheck.proofHash) {
      res.status(401).json({ error: 'Unauthorized administrator request.' });
      return null;
    }
    return authCheck;
  }

  // -------------------------------------------------------------------------
  // 1. Live Platform State & Dynamic Identity
  // -------------------------------------------------------------------------
  app.get('/api/platform/state', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const [platformDoc, events, courses] = await Promise.all([
        fetchFsDoc('adminSettings/platformConfig'),
        listFsCollection('events'),
        listFsCollection('academyCourses'),
      ]);

      const nowMs = Date.now();
      const cfg = { ...DEFAULT_PLATFORM_CONFIG, ...(platformDoc || {}) };
      const cleanedEvents: Array<Record<string, any>> = events.map(cleanDoc).map((e): Record<string, any> => ({
        ...e,
        ...evaluateEventStatus(e, nowMs),
      }));

      const activeIdentity = resolveDynamicIdentity({
        platformCfg: cfg,
        events: cleanedEvents,
        nowMs,
      });

      const competitionUrl = sanitizeHttpUrl(cfg.competitionUrl);
      const competitionActive =
        Boolean(cfg.competitionEnabled) &&
        Boolean(competitionUrl) &&
        isWindowOpenCairo(true, cfg.competitionStartAt, cfg.competitionEndAt, nowMs);

      const openMembership = isWindowOpenCairo(
        Boolean(cfg.membershipOpen),
        cfg.membershipOpenAt,
        cfg.membershipCloseAt,
        nowMs
      );

      const academyActive = isWindowOpenCairo(
        Boolean(cfg.academyEnabled),
        cfg.academyOpenAt,
        cfg.academyCloseAt,
        nowMs
      );

      const openEvents = cleanedEvents.filter((e) => e.effectiveApplicationsOpen);
      const openEventsCount = openEvents.length;
      const openEventId =
        activeIdentity.activeEventId &&
        openEvents.some((e) => String(e.id) === activeIdentity.activeEventId)
          ? activeIdentity.activeEventId
          : openEvents[0]
          ? String(openEvents[0].id)
          : null;
      const runningPhysicalEvent =
        cleanedEvents.find((e) => {
          if (e.status !== 'active') return false;
          const startMs = parseCairoScheduleDateTime(e.startDate, false);
          const endMs = parseCairoScheduleDateTime(e.endDate, true);
          if (startMs !== null && nowMs < startMs) return false;
          if (endMs !== null && nowMs > endMs) return false;
          return true;
        }) || null;

      const activeUpcomingEvent =
        runningPhysicalEvent ||
        cleanedEvents.find((e) => {
          if (e.status !== 'active') return false;
          const endMs = parseCairoScheduleDateTime(e.endDate, true);
          if (endMs !== null && nowMs > endMs) return false;
          return Boolean(e.effectiveApplicationsOpen || e.startDate || e.endDate);
        }) ||
        null;

      const publishedCoursesCount = courses.filter((c) => c.published && c.active).length;

      return res.json({
        timezone: CAIRO_TIMEZONE,
        serverTime: nowMs,
        activeIdentity,
        hasRunningEvent: Boolean(runningPhysicalEvent),
        runningEvent: runningPhysicalEvent
          ? {
              id: String(runningPhysicalEvent.id),
              nameAr: String(runningPhysicalEvent.nameAr || runningPhysicalEvent.nameEn || ''),
              nameEn: String(runningPhysicalEvent.nameEn || runningPhysicalEvent.nameAr || ''),
            }
          : null,
        activeEvent: activeUpcomingEvent
          ? {
              id: String(activeUpcomingEvent.id),
              nameAr: String(activeUpcomingEvent.nameAr || activeUpcomingEvent.nameEn || ''),
              nameEn: String(activeUpcomingEvent.nameEn || activeUpcomingEvent.nameAr || ''),
              descriptionAr: String(activeUpcomingEvent.descriptionAr || ''),
              descriptionEn: String(activeUpcomingEvent.descriptionEn || ''),
              locationAr: String(activeUpcomingEvent.locationAr || ''),
              locationEn: String(activeUpcomingEvent.locationEn || ''),
              startDate: activeUpcomingEvent.startDate || null,
              endDate: activeUpcomingEvent.endDate || null,
              appOpenDate: activeUpcomingEvent.appOpenDate || null,
              appCloseDate: activeUpcomingEvent.appCloseDate || null,
              effectiveStatus: String(activeUpcomingEvent.effectiveStatus || activeUpcomingEvent.status || 'active'),
              effectiveApplicationsOpen: Boolean(activeUpcomingEvent.effectiveApplicationsOpen),
            }
          : null,
        openEventId,
        membership: {
          open: openMembership,
          manualOpen: Boolean(cfg.membershipOpen),
          openAt: cfg.membershipOpenAt || null,
          closeAt: cfg.membershipCloseAt || null,
          titleAr: cfg.membershipTitleAr,
          titleEn: cfg.membershipTitleEn,
          descAr: cfg.membershipDescAr,
          descEn: cfg.membershipDescEn,
        },
        competition: {
          active: competitionActive,
          enabled: Boolean(cfg.competitionEnabled),
          nameAr: cfg.competitionNameAr || '',
          nameEn: cfg.competitionNameEn || '',
          url: competitionActive ? competitionUrl : '',
          startAt: cfg.competitionStartAt || null,
          endAt: cfg.competitionEndAt || null,
        },
        academy: {
          active: academyActive,
          enabled: Boolean(cfg.academyEnabled),
          openAt: cfg.academyOpenAt || null,
          closeAt: cfg.academyCloseAt || null,
          nameAr: normalizeTekvoryName(cfg.academyNameAr),
          nameEn: normalizeTekvoryName(cfg.academyNameEn),
          logoUrl: cfg.academyLogoUrl || null,
          publishedCoursesCount,
        },
        groupInvite: {
          enabled: Boolean(cfg.groupInviteEnabled && sanitizeHttpUrl(cfg.groupInviteLink)),
          link:
            cfg.groupInviteEnabled && sanitizeHttpUrl(cfg.groupInviteLink)
              ? sanitizeHttpUrl(cfg.groupInviteLink)
              : '',
        },
        openEventsCount,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to resolve platform state.' });
    }
  });

  app.get('/api/admin/platform/settings', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const doc = await fetchFsDoc('adminSettings/platformConfig');
      return res.json({
        config: { ...DEFAULT_PLATFORM_CONFIG, ...(doc ? cleanDoc(doc) : {}) },
        timezone: CAIRO_TIMEZONE,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load platform settings.' });
    }
  });

  app.put('/api/admin/platform/settings', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const existing = (await fetchFsDoc('adminSettings/platformConfig')) || {};
      const body = (req.body || {}) as Record<string, any>;
      const nowIso = new Date().toISOString();

      let nextInviteLink =
        body.groupInviteLink !== undefined
          ? String(body.groupInviteLink || '').trim()
          : String(existing.groupInviteLink || '');
      if (nextInviteLink && !sanitizeHttpUrl(nextInviteLink)) {
        return res.status(400).json({ error: 'INVALID_INVITE_URL' });
      }
      nextInviteLink = nextInviteLink ? sanitizeHttpUrl(nextInviteLink) : '';

      let nextCompetitionUrl =
        body.competitionUrl !== undefined
          ? String(body.competitionUrl || '').trim()
          : String(existing.competitionUrl || '');
      if (nextCompetitionUrl && !sanitizeHttpUrl(nextCompetitionUrl)) {
        return res.status(400).json({ error: 'INVALID_COMPETITION_URL' });
      }
      nextCompetitionUrl = nextCompetitionUrl ? sanitizeHttpUrl(nextCompetitionUrl) : '';

      const nextCfg = {
        ...DEFAULT_PLATFORM_CONFIG,
        ...cleanDoc(existing),
        groupInviteLink: nextInviteLink,
        groupInviteEnabled:
          typeof body.groupInviteEnabled === 'boolean'
            ? body.groupInviteEnabled
            : Boolean(existing.groupInviteEnabled),
        membershipOpen:
          typeof body.membershipOpen === 'boolean'
            ? body.membershipOpen
            : Boolean(existing.membershipOpen),
        membershipOpenAt:
          body.membershipOpenAt !== undefined
            ? body.membershipOpenAt
              ? String(body.membershipOpenAt).trim()
              : null
            : existing.membershipOpenAt ?? null,
        membershipCloseAt:
          body.membershipCloseAt !== undefined
            ? body.membershipCloseAt
              ? String(body.membershipCloseAt).trim()
              : null
            : existing.membershipCloseAt ?? null,
        membershipTitleAr:
          body.membershipTitleAr !== undefined
            ? String(body.membershipTitleAr).trim().slice(0, 160) || DEFAULT_PLATFORM_CONFIG.membershipTitleAr
            : existing.membershipTitleAr || DEFAULT_PLATFORM_CONFIG.membershipTitleAr,
        membershipTitleEn:
          body.membershipTitleEn !== undefined
            ? String(body.membershipTitleEn).trim().slice(0, 160) || DEFAULT_PLATFORM_CONFIG.membershipTitleEn
            : existing.membershipTitleEn || DEFAULT_PLATFORM_CONFIG.membershipTitleEn,
        membershipDescAr:
          body.membershipDescAr !== undefined
            ? String(body.membershipDescAr).trim().slice(0, 1000) || DEFAULT_PLATFORM_CONFIG.membershipDescAr
            : existing.membershipDescAr || DEFAULT_PLATFORM_CONFIG.membershipDescAr,
        membershipDescEn:
          body.membershipDescEn !== undefined
            ? String(body.membershipDescEn).trim().slice(0, 1000) || DEFAULT_PLATFORM_CONFIG.membershipDescEn
            : existing.membershipDescEn || DEFAULT_PLATFORM_CONFIG.membershipDescEn,
        competitionEnabled:
          typeof body.competitionEnabled === 'boolean'
            ? body.competitionEnabled
            : Boolean(existing.competitionEnabled),
        competitionNameAr:
          body.competitionNameAr !== undefined
            ? String(body.competitionNameAr).trim().slice(0, 160)
            : existing.competitionNameAr || '',
        competitionNameEn:
          body.competitionNameEn !== undefined
            ? String(body.competitionNameEn).trim().slice(0, 160)
            : existing.competitionNameEn || '',
        competitionUrl: nextCompetitionUrl,
        competitionStartAt:
          body.competitionStartAt !== undefined
            ? body.competitionStartAt
              ? String(body.competitionStartAt).trim()
              : null
            : existing.competitionStartAt ?? null,
        competitionEndAt:
          body.competitionEndAt !== undefined
            ? body.competitionEndAt
              ? String(body.competitionEndAt).trim()
              : null
            : existing.competitionEndAt ?? null,
        academyEnabled:
          typeof body.academyEnabled === 'boolean'
            ? body.academyEnabled
            : Boolean(existing.academyEnabled),
        academyOpenAt:
          body.academyOpenAt !== undefined
            ? body.academyOpenAt
              ? String(body.academyOpenAt).trim()
              : null
            : existing.academyOpenAt ?? null,
        academyCloseAt:
          body.academyCloseAt !== undefined
            ? body.academyCloseAt
              ? String(body.academyCloseAt).trim()
              : null
            : existing.academyCloseAt ?? null,
        academyNameAr:
          body.academyNameAr !== undefined
            ? normalizeTekvoryName(body.academyNameAr).slice(0, 160)
            : normalizeTekvoryName(existing.academyNameAr),
        academyNameEn:
          body.academyNameEn !== undefined
            ? normalizeTekvoryName(body.academyNameEn).slice(0, 160)
            : normalizeTekvoryName(existing.academyNameEn),
        academyLogoUrl:
          body.academyLogoUrl !== undefined
            ? body.academyLogoUrl
              ? sanitizeHttpUrl(body.academyLogoUrl) || (String(body.academyLogoUrl).startsWith('data:image/') ? String(body.academyLogoUrl).slice(0, 900000) : null)
              : null
            : existing.academyLogoUrl ?? null,
        academyLogoPath:
          body.academyLogoPath !== undefined
            ? body.academyLogoPath
              ? String(body.academyLogoPath).trim().slice(0, 300)
              : null
            : existing.academyLogoPath ?? null,
        updatedAt: nowIso,
      };

      if (nextCfg.competitionEnabled && !nextCfg.competitionUrl) {
        return res.status(400).json({ error: 'Competition URL is required when competition mode is enabled.' });
      }

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [
          {
            update: {
              name: `${basePath}/adminSettings/platformConfig`,
              fields: toFsFields(nextCfg),
            },
          },
        ],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error || 'Failed to save platform settings.' });
      return res.json({ success: true, config: nextCfg });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save platform settings.' });
    }
  });

  // -------------------------------------------------------------------------
  // 2. Team Membership Application (/api/membership/* & /api/admin/membership/*)
  // -------------------------------------------------------------------------
  app.post('/api/membership/apply', async (req, res) => {
    try {
      const [platformDoc, existingApps, proofHash] = await Promise.all([
        fetchFsDoc('adminSettings/platformConfig'),
        listFsCollection('teamApplications'),
        getServerAdminProofHash(),
      ]);
      if (!proofHash) return res.status(503).json({ error: 'SECURITY_UNAVAILABLE' });

      const cfg = { ...DEFAULT_PLATFORM_CONFIG, ...(platformDoc || {}) };
      if (!isWindowOpenCairo(Boolean(cfg.membershipOpen), cfg.membershipOpenAt, cfg.membershipCloseAt)) {
        return res.status(403).json({ error: 'MEMBERSHIP_CLOSED' });
      }

      const body = (req.body || {}) as Record<string, any>;
      const fullName = String(body.fullName || '').trim().slice(0, 120);
      const phone = normalizeE164Phone(String(body.phone || ''));
      const email = String(body.email || '').trim().slice(0, 160);
      const stage = String(body.stage || '').trim().slice(0, 40);
      const grade = String(body.grade || '').trim().slice(0, 40);
      const age = Number(body.age);
      const roleInterest = String(body.roleInterest || '').trim().slice(0, 160);
      const skills = String(body.skills || '').trim().slice(0, 1000);
      const motivation = String(body.motivation || '').trim().slice(0, 1500);

      if (fullName.length < 2) return res.status(400).json({ error: 'INVALID_NAME' });
      if (!isValidE164Phone(phone)) return res.status(400).json({ error: 'INVALID_PHONE' });
      if (!Number.isInteger(age) || age < 8 || age > 60) return res.status(400).json({ error: 'INVALID_AGE' });
      if (!roleInterest) return res.status(400).json({ error: 'ROLE_INTEREST_REQUIRED' });

      const dup = existingApps.find((a) => phonesMatch(a.phone, phone));
      if (dup) return res.status(409).json({ error: 'DUPLICATE_MEMBERSHIP_APPLICATION' });

      const nowIso = new Date().toISOString();
      const id = `tapp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const payload = {
        id,
        fullName,
        phone,
        email,
        stage,
        grade,
        age,
        roleInterest,
        skills,
        motivation,
        status: 'pending',
        interviewed: false,
        interviewedAt: null,
        interviewedBy: null,
        acceptedMemberId: null,
        acceptedAt: null,
        interviewSchedule: null,
        adminNotes: '',
        submittedAt: nowIso,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/teamApplications/${encodeURIComponent(id)}`, fields: toFsFields(payload) } }],
        proofHash
      );
      if (!result.ok) return res.status(502).json({ error: result.error || 'Failed to submit membership application.' });
      return res.status(201).json({ success: true, application: payload });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to submit membership application.' });
    }
  });

  function mapRoleInterestToTeamRole(roleInterest: string): { roleAr: string; roleEn: string } {
    const clean = String(roleInterest || '').trim().slice(0, 160);
    const map: Record<string, { roleAr: string; roleEn: string }> = {
      'Technical / Programming': { roleAr: 'التقني والبرمجة', roleEn: 'Technical / Programming' },
      'Media & Design': { roleAr: 'الميديا والتصميم', roleEn: 'Media & Design' },
      'Organization & Operations': { roleAr: 'التنظيم والإدارة', roleEn: 'Organization & Operations' },
      'PR & Marketing': { roleAr: 'العلاقات العامة والتسويق', roleEn: 'PR & Marketing' },
      'Instructor / Mentor': { roleAr: 'مدرب / مرشد طلابي', roleEn: 'Instructor / Mentor' },
    };
    return map[clean] || { roleAr: clean || 'عضو فريق', roleEn: clean || 'Team Member' };
  }

  async function executeAcceptApplication(
    appId: string,
    proofHash: string,
    authHeader?: string
  ): Promise<{ ok: boolean; statusCode?: number; error?: string; application?: Record<string, any>; member?: Record<string, any> }> {
    const existing = await fetchFsDoc(`teamApplications/${encodeURIComponent(appId)}`);
    if (!existing) return { ok: false, statusCode: 404, error: 'Application not found.' };

    const cleanedApp = cleanDoc(existing);
    const members = (await listFsCollection('teamMembers')).map(cleanDoc);
    const safeSuffix = appId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 56);
    const deterministicMemberId = `tm_app_${safeSuffix}`;

    const existingMember =
      members.find(
        (m) =>
          (cleanedApp.acceptedMemberId && m.id === cleanedApp.acceptedMemberId) ||
          String(m.sourceApplicationId || '') === appId ||
          m.id === deterministicMemberId
      ) || null;

    const nowIso = new Date().toISOString();
    const maxOrder = members.reduce((max, m) => Math.max(max, Number(m.order || 0)), 0);
    const mappedRole = mapRoleInterestToTeamRole(String(cleanedApp.roleInterest || ''));
    const memberId = existingMember?.id || deterministicMemberId;
    const memberPayload = {
      id: memberId,
      nameAr: String(existingMember?.nameAr || cleanedApp.fullName || '').trim().slice(0, 120),
      nameEn: String(existingMember?.nameEn || cleanedApp.fullName || '').trim().slice(0, 120),
      roleAr: String(existingMember?.roleAr || mappedRole.roleAr).trim().slice(0, 160),
      roleEn: String(existingMember?.roleEn || mappedRole.roleEn).trim().slice(0, 160),
      isLeader: typeof existingMember?.isLeader === 'boolean' ? existingMember.isLeader : false,
      isDepartmentHead: typeof existingMember?.isDepartmentHead === 'boolean' ? existingMember.isDepartmentHead : false,
      departmentAr: existingMember?.departmentAr ? String(existingMember.departmentAr).slice(0, 120) : '',
      departmentEn: existingMember?.departmentEn ? String(existingMember.departmentEn).slice(0, 120) : '',
      sourceApplicationId: appId,
      order: existingMember && Number.isFinite(Number(existingMember.order)) ? Number(existingMember.order) : maxOrder + 1,
      createdAt: existingMember?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const updatedApp = {
      ...cleanedApp,
      status: cleanedApp.status === 'second_stage_interview' ? 'second_stage_interview' : 'accepted',
      acceptedMemberId: memberId,
      acceptedAt: cleanedApp.acceptedAt || nowIso,
      updatedAt: nowIso,
    };

    const { basePath } = getFirestoreBase();
    const result = await commitWithAdminReceipt(
      [
        { update: { name: `${basePath}/teamApplications/${encodeURIComponent(appId)}`, fields: toFsFields(updatedApp) } },
        { update: { name: `${basePath}/teamMembers/${encodeURIComponent(memberId)}`, fields: toFsFields(memberPayload) } },
      ],
      proofHash,
      authHeader
    );
    if (!result.ok) return { ok: false, statusCode: 502, error: result.error || 'Failed to accept application.' };
    return { ok: true, application: updatedApp, member: memberPayload };
  }

  async function executeRejectAndDeleteApplication(
    appId: string,
    proofHash: string,
    authHeader?: string
  ): Promise<{ ok: boolean; statusCode?: number; error?: string; removedMemberIds: string[] }> {
    const [existing, rawMembers] = await Promise.all([
      fetchFsDoc(`teamApplications/${encodeURIComponent(appId)}`),
      listFsCollection('teamMembers'),
    ]);

    const { basePath } = getFirestoreBase();
    const writes: Array<Record<string, any>> = [
      { delete: `${basePath}/teamApplications/${encodeURIComponent(appId)}` },
    ];
    const safeSuffix = appId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 56);
    const deterministicMemberId = `tm_app_${safeSuffix}`;
    const acceptedMemberId = existing?.acceptedMemberId ? String(existing.acceptedMemberId) : '';

    const removedMemberIds: string[] = [];
    for (const m of rawMembers.map(cleanDoc)) {
      if (
        (acceptedMemberId && m.id === acceptedMemberId) ||
        String(m.sourceApplicationId || '') === appId ||
        m.id === deterministicMemberId
      ) {
        removedMemberIds.push(String(m.id));
        writes.push({ delete: `${basePath}/teamMembers/${encodeURIComponent(String(m.id))}` });
      }
    }

    const result = await commitWithAdminReceipt(writes, proofHash, authHeader);
    if (!result.ok) {
      return { ok: false, statusCode: 502, error: result.error || 'Failed to reject application.', removedMemberIds: [] };
    }
    return { ok: true, removedMemberIds };
  }

  app.get('/api/admin/membership/applications', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const docs = await listFsCollection('teamApplications');
      const cleaned = docs
        .map(cleanDoc)
        .sort((a, b) => Date.parse(String(b.submittedAt || '0')) - Date.parse(String(a.submittedAt || '0')));
      return res.json({ applications: cleaned });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load membership applications.' });
    }
  });

  app.post('/api/admin/membership/applications/:id/accept', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || '').trim();
      const outcome = await executeAcceptApplication(appId, auth.proofHash!, req.header('authorization'));
      if (!outcome.ok) return res.status(outcome.statusCode || 500).json({ error: outcome.error });
      return res.json({ success: true, application: outcome.application, member: outcome.member });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to accept application.' });
    }
  });

  app.post('/api/admin/membership/applications/:id/reject', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || '').trim();
      const outcome = await executeRejectAndDeleteApplication(appId, auth.proofHash!, req.header('authorization'));
      if (!outcome.ok) return res.status(outcome.statusCode || 500).json({ error: outcome.error });
      return res.json({ success: true, deletedId: appId, removedMemberIds: outcome.removedMemberIds });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to reject application.' });
    }
  });

  app.patch('/api/admin/membership/applications/:id/interview', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`teamApplications/${encodeURIComponent(appId)}`);
      if (!existing) return res.status(404).json({ error: 'Application not found.' });

      const body = (req.body || {}) as Record<string, any>;
      const interviewed = typeof body.interviewed === 'boolean' ? body.interviewed : true;
      const interviewerName = String(body.interviewerName || '').trim().slice(0, 120);
      const nowIso = new Date().toISOString();

      const updated = {
        ...cleanDoc(existing),
        interviewed,
        interviewedAt: interviewed ? nowIso : null,
        interviewedBy: interviewed ? interviewerName || 'Authorized Interviewer' : null,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/teamApplications/${encodeURIComponent(appId)}`, fields: toFsFields(updated) } }],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, application: updated });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update interview status.' });
    }
  });

  app.put('/api/admin/membership/applications/:id/schedule-interview', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`teamApplications/${encodeURIComponent(appId)}`);
      if (!existing) return res.status(404).json({ error: 'Application not found.' });

      const cleanedApp = cleanDoc(existing);
      if (cleanedApp.status === 'rejected') {
        return res.status(400).json({
          error: 'APPLICANT_REJECTED',
          message: 'Rejected applications cannot be scheduled for an interview.',
        });
      }

      const body = (req.body || {}) as Record<string, any>;
      const day = Number(body.day);
      const month = Number(body.month);
      const year = Number(body.year);
      const rawTime = String(body.time || '').trim();
      const meetingUrl = sanitizeHttpUrl(body.meetingUrl);
      const interviewerNameRaw =
        body.interviewerName !== undefined ? String(body.interviewerName || '').trim().slice(0, 120) : '';
      const interviewerName = interviewerNameRaw || null;

      if (!Number.isInteger(day) || day < 1 || day > 31) {
        return res.status(400).json({ error: 'Invalid interview day (1-31).' });
      }
      if (!Number.isInteger(month) || month < 1 || month > 12) {
        return res.status(400).json({ error: 'Invalid interview month (1-12).' });
      }
      if (!Number.isInteger(year) || year < 2024 || year > 2050) {
        return res.status(400).json({ error: 'Invalid interview year (2024-2050).' });
      }
      const checkDate = new Date(Date.UTC(year, month - 1, day));
      if (
        checkDate.getUTCFullYear() !== year ||
        checkDate.getUTCMonth() !== month - 1 ||
        checkDate.getUTCDate() !== day
      ) {
        return res.status(400).json({ error: 'Invalid calendar date for the selected month/year.' });
      }
      if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(rawTime)) {
        return res.status(400).json({ error: 'Invalid interview time format (expected HH:MM).' });
      }
      let validHost = false;
      try {
        if (meetingUrl) {
          const parsedUrl = new URL(meetingUrl);
          validHost = Boolean(parsedUrl.hostname && parsedUrl.hostname.includes('.'));
        }
      } catch {
        validHost = false;
      }
      if (!meetingUrl || !validHost || meetingUrl.length > 600) {
        return res.status(400).json({ error: 'Please provide a valid http(s) meeting URL (Google Meet, Zoom, etc.).' });
      }

      const rawCountryCode = String(body.whatsappCountryCode || '').trim();
      const whatsappCountryCode = rawCountryCode && /^\+\d{1,4}$/.test(rawCountryCode) ? rawCountryCode : null;
      const rawWaPhone = String(body.whatsappPhone || '').trim();
      let whatsappPhone: string | null = null;
      if (rawWaPhone) {
        const normalizedWa = rawWaPhone.startsWith('+') ? rawWaPhone.replace(/[^\d+]/g, '') : normalizeE164Phone(rawWaPhone);
        if (!/^\+[1-9]\d{6,14}$/.test(normalizedWa)) {
          return res.status(400).json({ error: 'Invalid international WhatsApp phone number.' });
        }
        whatsappPhone = normalizedWa;
      }

      const nowIso = new Date().toISOString();
      const time = rawTime.length === 4 ? `0${rawTime}` : rawTime;
      const updated = {
        ...cleanedApp,
        status: 'second_stage_interview',
        interviewSchedule: {
          day,
          month,
          year,
          time,
          meetingUrl,
          interviewerName,
          whatsappCountryCode,
          whatsappPhone,
          scheduledAt: cleanedApp.interviewSchedule?.scheduledAt || nowIso,
          updatedAt: nowIso,
        },
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/teamApplications/${encodeURIComponent(appId)}`, fields: toFsFields(updated) } }],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error || 'Failed to schedule interview.' });
      return res.json({ success: true, application: updated });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to schedule interview.' });
    }
  });

  app.patch('/api/admin/membership/applications/:id', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || '').trim();
      const body = (req.body || {}) as Record<string, any>;

      if (body.status === 'accepted') {
        const outcome = await executeAcceptApplication(appId, auth.proofHash!, req.header('authorization'));
        if (!outcome.ok) return res.status(outcome.statusCode || 500).json({ error: outcome.error });
        return res.json({ success: true, application: outcome.application, member: outcome.member });
      }
      if (body.status === 'rejected') {
        const outcome = await executeRejectAndDeleteApplication(appId, auth.proofHash!, req.header('authorization'));
        if (!outcome.ok) return res.status(outcome.statusCode || 500).json({ error: outcome.error });
        return res.json({ success: true, deleted: true, deletedId: appId, removedMemberIds: outcome.removedMemberIds });
      }

      const existing = await fetchFsDoc(`teamApplications/${encodeURIComponent(appId)}`);
      if (!existing) return res.status(404).json({ error: 'Application not found.' });

      const status = body.status === 'pending' ? 'pending' : existing.status;
      const adminNotes =
        body.adminNotes !== undefined ? String(body.adminNotes || '').trim().slice(0, 500) : existing.adminNotes || '';
      const updated = { ...cleanDoc(existing), status, adminNotes, updatedAt: new Date().toISOString() };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/teamApplications/${encodeURIComponent(appId)}`, fields: toFsFields(updated) } }],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, application: updated });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update application.' });
    }
  });

  app.delete('/api/admin/membership/applications/:id', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || '').trim();
      const outcome = await executeRejectAndDeleteApplication(appId, auth.proofHash!, req.header('authorization'));
      if (!outcome.ok) return res.status(outcome.statusCode || 500).json({ error: outcome.error });
      return res.json({ success: true, deletedId: appId, removedMemberIds: outcome.removedMemberIds });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete application.' });
    }
  });

  // -------------------------------------------------------------------------
  // 3. Events Management & Eligible-Grade Applications
  // -------------------------------------------------------------------------
  app.get('/api/events', async (_req, res) => {
    try {
      const docs = await listFsCollection('events');
      const nowMs = Date.now();
      const publicEvents = docs
        .map(cleanDoc)
        .filter((e) => e.status === 'active')
        .map((e): Record<string, any> => ({ ...e, ...evaluateEventStatus(e, nowMs) }))
        .sort((a, b) => Date.parse(String(b.createdAt || '0')) - Date.parse(String(a.createdAt || '0')));
      return res.json({ events: publicEvents, grades: CANONICAL_GRADES, serverTime: nowMs });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load events.' });
    }
  });

  app.post('/api/events/:id/apply', async (req, res) => {
    try {
      const eventId = String(req.params.id || '').trim();
      const [eventDoc, allApps, proofHash] = await Promise.all([
        fetchFsDoc(`events/${encodeURIComponent(eventId)}`),
        listFsCollection('eventApplications'),
        getServerAdminProofHash(),
      ]);
      if (!proofHash) return res.status(503).json({ error: 'SECURITY_UNAVAILABLE' });
      if (!eventDoc) return res.status(404).json({ error: 'EVENT_NOT_FOUND' });

      const evalState = evaluateEventStatus(eventDoc, Date.now());
      if (!evalState.effectiveApplicationsOpen) {
        return res.status(403).json({ error: 'EVENT_APPLICATIONS_CLOSED' });
      }

      const body = (req.body || {}) as Record<string, any>;
      const fullName = String(body.fullName || '').trim().slice(0, 120);
      const rawStudentPhone = String(body.studentPhone || '').trim();
      const studentPhone = rawStudentPhone ? normalizeE164Phone(rawStudentPhone) : '';
      const parentPhone = normalizeE164Phone(String(body.parentPhone || ''));
      const age = Number(body.age);
      const grade = String(body.grade || '').trim().toUpperCase();
      const classroom = String(body.classroom || '').trim().slice(0, 40);
      const notes = String(body.notes || '').trim().slice(0, 500);

      if (fullName.length < 2) return res.status(400).json({ error: 'INVALID_NAME' });
      if (rawStudentPhone && !isValidE164Phone(studentPhone)) return res.status(400).json({ error: 'INVALID_STUDENT_PHONE' });
      if (!isValidE164Phone(parentPhone)) return res.status(400).json({ error: 'INVALID_PARENT_PHONE' });
      if (!Number.isInteger(age) || age < 4 || age > 30) return res.status(400).json({ error: 'INVALID_AGE' });
      if (!VALID_GRADE_CODES.has(grade)) return res.status(400).json({ error: 'INVALID_GRADE' });

      const eligible: string[] = Array.isArray(eventDoc.eligibleGrades)
        ? eventDoc.eligibleGrades.map((g: any) => String(g).toUpperCase())
        : [];
      if (!eligible.includes(grade)) {
        return res.status(403).json({ error: 'GRADE_NOT_ELIGIBLE', eligibleGrades: eligible });
      }

      const stage = getStageForGrade(grade)!;
      const dup = allApps.find(
        (a) =>
          String(a.eventId) === eventId &&
          ((studentPhone && a.studentPhone && phonesMatch(a.studentPhone, studentPhone)) ||
            (phonesMatch(a.parentPhone, parentPhone) &&
              String(a.fullName || '').trim().toLowerCase() === fullName.toLowerCase()))
      );
      if (dup) return res.status(409).json({ error: 'DUPLICATE_EVENT_APPLICATION' });

      const nowIso = new Date().toISOString();
      const appId = `eapp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const payload = {
        id: appId,
        eventId,
        eventNameAr: String(eventDoc.nameAr || ''),
        eventNameEn: String(eventDoc.nameEn || ''),
        fullName,
        studentPhone,
        parentPhone,
        age,
        stage,
        grade,
        classroom,
        notes,
        status: 'pending',
        submittedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/eventApplications/${encodeURIComponent(appId)}`, fields: toFsFields(payload) } }],
        proofHash
      );
      if (!result.ok) return res.status(502).json({ error: result.error || 'Failed to submit event application.' });
      return res.status(201).json({ success: true, application: payload });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to submit event application.' });
    }
  });

  app.get('/api/admin/events', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const [docs, apps] = await Promise.all([listFsCollection('events'), listFsCollection('eventApplications')]);
      const nowMs = Date.now();
      const counts = new Map<string, number>();
      for (const a of apps) {
        const eid = String(a.eventId || '');
        counts.set(eid, (counts.get(eid) || 0) + 1);
      }
      const cleaned = docs
        .map(cleanDoc)
        .map((e): Record<string, any> => ({
          ...e,
          ...evaluateEventStatus(e, nowMs),
          applicationsCount: counts.get(String(e.id || '')) || 0,
        }))
        .sort((a, b) => Date.parse(String(b.updatedAt || '0')) - Date.parse(String(a.updatedAt || '0')));
      return res.json({ events: cleaned, grades: CANONICAL_GRADES });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load admin events.' });
    }
  });

  app.post('/api/admin/events', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const body = (req.body || {}) as Record<string, any>;
      const id =
        String(body.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 70) ||
        `evt_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
      const existing = await fetchFsDoc(`events/${encodeURIComponent(id)}`);

      const nameAr = String(body.nameAr || body.nameEn || '').trim().slice(0, 160);
      const nameEn = String(body.nameEn || body.nameAr || '').trim().slice(0, 160);
      if (!nameAr || !nameEn) return res.status(400).json({ error: 'Event name (AR/EN) is required.' });

      const eligibleGrades = Array.isArray(body.eligibleGrades)
        ? Array.from(new Set(body.eligibleGrades.map((g: any) => String(g).trim().toUpperCase()).filter((g) => VALID_GRADE_CODES.has(g))))
        : [];
      if (eligibleGrades.length === 0) {
        return res.status(400).json({ error: 'Select at least one eligible grade.' });
      }

      const validStatuses = new Set(['draft', 'active', 'inactive', 'archived']);
      const status = validStatuses.has(String(body.status)) ? String(body.status) : existing?.status || 'draft';

      const nowIso = new Date().toISOString();
      const payload = {
        id,
        nameAr,
        nameEn,
        descriptionAr: String(body.descriptionAr || '').trim().slice(0, 2000),
        descriptionEn: String(body.descriptionEn || '').trim().slice(0, 2000),
        locationAr: String(body.locationAr || '').trim().slice(0, 200),
        locationEn: String(body.locationEn || '').trim().slice(0, 200),
        startDate: body.startDate ? String(body.startDate).trim() : null,
        endDate: body.endDate ? String(body.endDate).trim() : null,
        appOpenDate: body.appOpenDate ? String(body.appOpenDate).trim() : null,
        appCloseDate: body.appCloseDate ? String(body.appCloseDate).trim() : null,
        applicationsEnabled: typeof body.applicationsEnabled === 'boolean' ? body.applicationsEnabled : true,
        eligibleGrades,
        status,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/events/${encodeURIComponent(id)}`, fields: toFsFields(payload) } }],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, event: { ...payload, ...evaluateEventStatus(payload) } });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save event.' });
    }
  });

  async function buildNoActiveEventsCleanupWrites(
    excludeEventId: string,
    nowMs: number,
    nowIso: string
  ): Promise<Array<Record<string, any>>> {
    const [allEvents, countdownDoc, eventConfigDoc, announcements] = await Promise.all([
      listFsCollection('events'),
      fetchFsDoc('adminSettings/countdownConfig'),
      fetchFsDoc('adminSettings/eventConfig'),
      listFsCollection('announcements'),
    ]);

    const { basePath } = getFirestoreBase();
    const extraWrites: Array<Record<string, any>> = [];

    // Remove any announcement explicitly tied to this removed/cleared event (preserving group announcements)
    for (const ann of announcements.map(cleanDoc)) {
      if (ann.id && String(ann.eventId || '') === excludeEventId) {
        extraWrites.push({ delete: `${basePath}/announcements/${encodeURIComponent(String(ann.id))}` });
      }
    }

    const remainingActive = allEvents
      .map(cleanDoc)
      .filter((e) => {
        if (String(e.id) === excludeEventId) return false;
        if (e.status !== 'active') return false;
        const endMs = parseCairoScheduleDateTime(e.endDate, true);
        if (endMs !== null && nowMs > endMs) return false;
        return true;
      });

    if (remainingActive.length === 0) {
      if (countdownDoc && countdownDoc.enabled) {
        const cleanCd = cleanDoc(countdownDoc);
        const cdPayload: Record<string, any> = {
          enabled: false,
          year: Number(cleanCd.year || 2026),
          month: Number(cleanCd.month || 12),
          day: Number(cleanCd.day || 31),
          hour: Number(cleanCd.hour || 0),
          minute: Number(cleanCd.minute || 0),
          targetTimestamp: Number(cleanCd.targetTimestamp || 0),
          updatedAt: nowIso,
        };
        if (typeof cleanCd.timezoneOffsetMinutes === 'number' && Number.isFinite(cleanCd.timezoneOffsetMinutes)) {
          cdPayload.timezoneOffsetMinutes = cleanCd.timezoneOffsetMinutes;
        }
        extraWrites.push({
          update: {
            name: `${basePath}/adminSettings/countdownConfig`,
            fields: toFsFields(cdPayload),
          },
        });
      }
      if (eventConfigDoc && (eventConfigDoc.eventName !== 'Hacktivators' || eventConfigDoc.eventNameAr !== 'هاكتيفيتورز')) {
        const cleanEc = cleanDoc(eventConfigDoc);
        delete cleanEc.id;
        extraWrites.push({
          update: {
            name: `${basePath}/adminSettings/eventConfig`,
            fields: toFsFields({
              ...cleanEc,
              eventName: 'Hacktivators',
              eventNameAr: 'هاكتيفيتورز',
              updatedAt: nowIso,
            }),
          },
        });
      }
    }

    return extraWrites;
  }

  app.patch('/api/admin/events/:id/status', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const eventId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`events/${encodeURIComponent(eventId)}`);
      if (!existing) return res.status(404).json({ error: 'Event not found.' });

      const body = (req.body || {}) as Record<string, any>;
      const validStatuses = new Set(['draft', 'active', 'inactive', 'archived']);
      const status = validStatuses.has(String(body.status)) ? String(body.status) : existing.status;
      const applicationsEnabled =
        typeof body.applicationsEnabled === 'boolean' ? body.applicationsEnabled : Boolean(existing.applicationsEnabled);
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();
      const updated = { ...cleanDoc(existing), status, applicationsEnabled, updatedAt: nowIso };

      const { basePath } = getFirestoreBase();
      const writes: Array<Record<string, any>> = [
        { update: { name: `${basePath}/events/${encodeURIComponent(eventId)}`, fields: toFsFields(updated) } },
      ];
      if (status !== 'active') {
        const cleanupWrites = await buildNoActiveEventsCleanupWrites(eventId, nowMs, nowIso);
        writes.push(...cleanupWrites);
      }

      const result = await commitWithAdminReceipt(writes, auth.proofHash!, req.header('authorization'));
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, event: { ...updated, ...evaluateEventStatus(updated, nowMs) } });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update event status.' });
    }
  });

  app.post('/api/admin/events/:id/clear-schedule', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const eventId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`events/${encodeURIComponent(eventId)}`);
      if (!existing) return res.status(404).json({ error: 'Event not found.' });

      const nowMs = Date.now();
      const nowIso = new Date().toISOString();
      const updated = {
        ...cleanDoc(existing),
        startDate: null,
        endDate: null,
        appOpenDate: null,
        appCloseDate: null,
        applicationsEnabled: false,
        status: 'inactive',
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const cleanupWrites = await buildNoActiveEventsCleanupWrites(eventId, nowMs, nowIso);
      const result = await commitWithAdminReceipt(
        [
          { update: { name: `${basePath}/events/${encodeURIComponent(eventId)}`, fields: toFsFields(updated) } },
          ...cleanupWrites,
        ],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, event: { ...updated, ...evaluateEventStatus(updated, nowMs) } });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to clear event schedule.' });
    }
  });

  app.delete('/api/admin/events/:id', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const eventId = String(req.params.id || '').trim();
      const { basePath } = getFirestoreBase();
      const nowMs = Date.now();
      const nowIso = new Date().toISOString();
      const cleanupWrites = await buildNoActiveEventsCleanupWrites(eventId, nowMs, nowIso);
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/events/${encodeURIComponent(eventId)}` }, ...cleanupWrites],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete event.' });
    }
  });

  app.get('/api/admin/events/:id/applications', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const eventId = String(req.params.id || '').trim();
      const docs = await listFsCollection('eventApplications');
      const cleaned = docs
        .map(cleanDoc)
        .filter((a) => eventId === 'ALL' || String(a.eventId) === eventId)
        .sort((a, b) => Date.parse(String(b.submittedAt || '0')) - Date.parse(String(a.submittedAt || '0')));
      return res.json({ applications: cleaned });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load event applications.' });
    }
  });

  app.patch('/api/admin/event-applications/:id', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`eventApplications/${encodeURIComponent(appId)}`);
      if (!existing) return res.status(404).json({ error: 'Application not found.' });
      const status = ['pending', 'accepted', 'rejected'].includes(String(req.body?.status))
        ? String(req.body.status)
        : existing.status;
      const updated = { ...cleanDoc(existing), status };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/eventApplications/${encodeURIComponent(appId)}`, fields: toFsFields(updated) } }],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, application: updated });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update event application.' });
    }
  });

  app.delete('/api/admin/event-applications/:id', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || '').trim();
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/eventApplications/${encodeURIComponent(appId)}` }],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete event application.' });
    }
  });

  // -------------------------------------------------------------------------
  // 4. Team Members Page (/api/team-members & /api/admin/team-members)
  // -------------------------------------------------------------------------
  app.get('/api/team-members', async (_req, res) => {
    try {
      const docs = await listFsCollection('teamMembers');
      const cleaned = docs.map(cleanDoc).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
      return res.json({ members: cleaned });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load team members.' });
    }
  });

  app.post('/api/admin/team-members', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const body = (req.body || {}) as Record<string, any>;
      const id =
        String(body.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 70) ||
        `tm_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
      const existing = await fetchFsDoc(`teamMembers/${encodeURIComponent(id)}`);
      const nameAr = String(body.nameAr || body.nameEn || '').trim().slice(0, 120);
      const nameEn = String(body.nameEn || body.nameAr || '').trim().slice(0, 120);
      const roleAr = String(body.roleAr || body.roleEn || '').trim().slice(0, 160);
      const roleEn = String(body.roleEn || body.roleAr || '').trim().slice(0, 160);
      const isLeader = Boolean(body.isLeader);
      const isDepartmentHead = Boolean(body.isDepartmentHead);
      const departmentAr = isDepartmentHead ? String(body.departmentAr || body.departmentEn || '').trim().slice(0, 120) : '';
      const departmentEn = isDepartmentHead ? String(body.departmentEn || body.departmentAr || '').trim().slice(0, 120) : '';

      if (!nameAr || !roleAr) return res.status(400).json({ error: 'Member name and role are required.' });
      if (isDepartmentHead && !departmentAr) {
        return res.status(400).json({ error: 'Department name is required for department heads.' });
      }

      const nowIso = new Date().toISOString();
      const payload = {
        id,
        nameAr,
        nameEn,
        roleAr,
        roleEn,
        isLeader,
        isDepartmentHead,
        departmentAr,
        departmentEn,
        ...(existing?.sourceApplicationId ? { sourceApplicationId: existing.sourceApplicationId } : {}),
        order: Number.isFinite(Number(body.order)) ? Number(body.order) : 1,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/teamMembers/${encodeURIComponent(id)}`, fields: toFsFields(payload) } }],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, member: payload });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save team member.' });
    }
  });

  app.delete('/api/admin/team-members/:id', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const memberId = String(req.params.id || '').trim();
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/teamMembers/${encodeURIComponent(memberId)}` }],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete team member.' });
    }
  });

  // -------------------------------------------------------------------------
  // 5. Educational Videos (/api/videos & /api/admin/videos)
  // -------------------------------------------------------------------------
  app.get('/api/videos', async (_req, res) => {
    try {
      const docs = await listFsCollection('educationalVideos');
      const cleaned = docs
        .map(cleanDoc)
        .filter((v) => Boolean(v.published))
        .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
      return res.json({ videos: cleaned });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load videos.' });
    }
  });

  app.get('/api/admin/videos', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const docs = await listFsCollection('educationalVideos');
      return res.json({
        videos: docs.map(cleanDoc).sort((a, b) => Number(a.order || 0) - Number(b.order || 0)),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load admin videos.' });
    }
  });

  app.get('/api/videos/check-drive', async (req, res) => {
    try {
      const rawUrl = sanitizeHttpUrl(Array.isArray(req.query.url) ? String(req.query.url[0] || '') : String(req.query.url || ''));
      if (!rawUrl) {
        return res.status(400).json({ error: 'INVALID_URL', driveAccessStatus: 'unknown' });
      }
      const parsed = extractGoogleDriveFileIdServer(rawUrl);
      if (!parsed.isDrive) {
        return res.json({ isDrive: false, valid: true, driveAccessStatus: 'accessible' });
      }
      if (parsed.isFolder || !parsed.fileId) {
        return res.status(400).json({
          isDrive: true,
          valid: false,
          error: parsed.isFolder ? 'DRIVE_FOLDER_NOT_SUPPORTED' : 'INVALID_DRIVE_FILE_URL',
          driveAccessStatus: 'not_found',
        });
      }
      const driveAccessStatus = await probeGoogleDriveAccess(parsed.fileId);
      return res.json({
        isDrive: true,
        valid: true,
        fileId: parsed.fileId,
        embedUrl: `https://drive.google.com/file/d/${parsed.fileId}/preview`,
        driveAccessStatus,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to check Drive access.' });
    }
  });

  app.post('/api/admin/videos', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const body = (req.body || {}) as Record<string, any>;
      const id =
        String(body.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 70) ||
        `vid_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
      const existing = await fetchFsDoc(`educationalVideos/${encodeURIComponent(id)}`);
      const titleAr = String(body.titleAr || body.titleEn || '').trim().slice(0, 160);
      const titleEn = String(body.titleEn || body.titleAr || '').trim().slice(0, 160);
      const videoUrl = sanitizeMediaOrHttpUrl(body.videoUrl);
      const thumbnailUrl = body.thumbnailUrl ? sanitizeMediaOrHttpUrl(body.thumbnailUrl) : '';

      if (!titleAr || !videoUrl) {
        return res.status(400).json({ error: 'Video title and a valid HTTP/HTTPS URL are required.' });
      }

      let driveAccessStatus: 'accessible' | 'permission_required' | 'not_found' | 'unknown' = 'accessible';
      const driveParsed = extractGoogleDriveFileIdServer(videoUrl);
      if (driveParsed.isDrive) {
        if (driveParsed.isFolder) {
          return res.status(400).json({
            error: 'DRIVE_FOLDER_NOT_SUPPORTED',
            message: 'Please provide a direct Google Drive video file link rather than a folder link.',
          });
        }
        if (!driveParsed.fileId) {
          return res.status(400).json({
            error: 'INVALID_DRIVE_FILE_URL',
            message: 'Invalid Google Drive file URL. Copy the file share link (e.g. https://drive.google.com/file/d/.../view).',
          });
        }
        driveAccessStatus = await probeGoogleDriveAccess(driveParsed.fileId);
        if (driveAccessStatus === 'not_found') {
          return res.status(400).json({
            error: 'DRIVE_FILE_NOT_FOUND',
            message: 'The Google Drive video file could not be found. Check the link and try again.',
          });
        }
        if (driveAccessStatus === 'permission_required' && body.allowRestrictedDrive !== true) {
          return res.status(403).json({
            error: 'DRIVE_PERMISSION_REQUIRED',
            driveAccessStatus,
            message: 'This Google Drive video is restricted. Update sharing to "Anyone with the link" so students can watch it.',
          });
        }
      }

      const nowIso = new Date().toISOString();
      const payload = {
        id,
        titleAr,
        titleEn,
        descriptionAr: String(body.descriptionAr || '').trim().slice(0, 1000),
        descriptionEn: String(body.descriptionEn || '').trim().slice(0, 1000),
        category: String(body.category || 'General').trim().slice(0, 80),
        videoUrl,
        thumbnailUrl,
        driveAccessStatus,
        order: Number.isFinite(Number(body.order)) ? Number(body.order) : 1,
        published: typeof body.published === 'boolean' ? body.published : true,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/educationalVideos/${encodeURIComponent(id)}`, fields: toFsFields(payload) } }],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, video: payload });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save educational video.' });
    }
  });

  app.delete('/api/admin/videos/:id', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const vidId = String(req.params.id || '').trim();
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/educationalVideos/${encodeURIComponent(vidId)}` }],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete video.' });
    }
  });

  // -------------------------------------------------------------------------
  // 6. Previous Events Gallery (/api/gallery & /api/admin/gallery)
  // -------------------------------------------------------------------------
  app.get('/api/gallery', async (_req, res) => {
    try {
      const docs = await listFsCollection('galleryEvents');
      const cleaned = docs
        .map(cleanDoc)
        .filter((g) => Boolean(g.published))
        .sort((a, b) => String(b.eventDate || b.createdAt || '').localeCompare(String(a.eventDate || a.createdAt || '')));
      return res.json({ albums: cleaned });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load gallery.' });
    }
  });

  app.get('/api/admin/gallery', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const docs = await listFsCollection('galleryEvents');
      const cleaned = docs
        .map(cleanDoc)
        .sort((a, b) => String(b.eventDate || b.createdAt || '').localeCompare(String(a.eventDate || a.createdAt || '')));
      return res.json({ albums: cleaned });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load admin gallery.' });
    }
  });

  app.post('/api/admin/gallery', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const body = (req.body || {}) as Record<string, any>;
      const id =
        String(body.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 70) ||
        `gal_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
      const existing = await fetchFsDoc(`galleryEvents/${encodeURIComponent(id)}`);

      const titleAr = String(body.titleAr || body.titleEn || '').trim().slice(0, 160);
      const titleEn = String(body.titleEn || body.titleAr || '').trim().slice(0, 160);
      if (!titleAr) return res.status(400).json({ error: 'Album title is required.' });

      const rawPhotos = Array.isArray(body.photos) ? body.photos : [];
      const photos = rawPhotos
        .slice(0, 50)
        .map((p: any, idx: number) => {
          const url =
            sanitizeMediaOrHttpUrl(p?.url) ||
            (typeof p?.url === 'string' && p.url.startsWith('data:image/') ? p.url.slice(0, 400000) : '');
          if (!url) return null;
          return {
            id: String(p?.id || `ph_${idx + 1}`).slice(0, 60),
            url,
            storagePath: String(p?.storagePath || '').slice(0, 300),
            captionAr: String(p?.captionAr || '').trim().slice(0, 200),
            captionEn: String(p?.captionEn || '').trim().slice(0, 200),
            fileName: p?.fileName ? String(p.fileName).trim().slice(0, 160) : undefined,
            mimeType: p?.mimeType ? String(p.mimeType).trim().slice(0, 40) : undefined,
            sizeBytes: Number.isFinite(Number(p?.sizeBytes)) ? Number(p.sizeBytes) : undefined,
            uploadedAt: p?.uploadedAt ? String(p.uploadedAt).slice(0, 64) : undefined,
            sourceFingerprint: p?.sourceFingerprint ? String(p.sourceFingerprint).slice(0, 200) : undefined,
            order: Number.isFinite(Number(p?.order)) ? Number(p.order) : idx + 1,
          };
        })
        .filter(Boolean)
        .sort((a: any, b: any) => a.order - b.order);

      const nowIso = new Date().toISOString();
      const payload = {
        id,
        titleAr,
        titleEn,
        descriptionAr: String(body.descriptionAr || '').trim().slice(0, 1500),
        descriptionEn: String(body.descriptionEn || '').trim().slice(0, 1500),
        eventDate: String(body.eventDate || nowIso.slice(0, 10)).trim().slice(0, 40),
        published: typeof body.published === 'boolean' ? body.published : true,
        photos,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/galleryEvents/${encodeURIComponent(id)}`, fields: toFsFields(payload) } }],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, album: payload });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save gallery album.' });
    }
  });

  app.post('/api/admin/gallery/upload-photo', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const body = (req.body || {}) as Record<string, any>;
      const dataUrl = String(body.dataUrl || '').trim();
      const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) {
        return res.status(400).json({ error: 'Invalid image payload. Expected PNG, JPEG, or WebP.' });
      }
      const mimeType = match[1].toLowerCase();
      const dataBase64 = match[2];
      if (dataBase64.length > 850000) {
        return res.status(400).json({ error: 'Image exceeds maximum size limit (~620 KB after compression).' });
      }
      const sizeBytes = Buffer.byteLength(dataBase64, 'base64');
      const mediaId = `gm_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
      const folder = String(body.folder || 'gallery').trim().slice(0, 40);
      const fileName = String(body.fileName || `${mediaId}.webp`).trim().slice(0, 160);
      const uploadedAt = new Date().toISOString();

      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [
          {
            update: {
              name: `${basePath}/galleryMedia/${encodeURIComponent(mediaId)}`,
              fields: toFsFields({
                id: mediaId,
                folder,
                fileName,
                mimeType,
                sizeBytes,
                dataBase64,
                uploadedAt,
              }),
            },
          },
        ],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error || 'Failed to store photo in Firestore.' });
      return res.json({
        success: true,
        id: mediaId,
        url: `/api/media/photo/${mediaId}`,
        storagePath: `firestore_media/${mediaId}`,
        mimeType,
        sizeBytes,
        uploadedAt,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to upload gallery photo.' });
    }
  });

  app.get('/api/media/photo/:id', async (req, res) => {
    try {
      const mediaId = String(req.params.id || '').trim();
      if (!/^[a-zA-Z0-9_-]{3,80}$/.test(mediaId)) {
        return res.status(400).send('Invalid media ID');
      }
      const doc = await fetchFsDoc(`galleryMedia/${encodeURIComponent(mediaId)}`);
      if (!doc || !doc.dataBase64) {
        return res.status(404).send('Photo not found');
      }
      const buf = Buffer.from(String(doc.dataBase64), 'base64');
      res.setHeader('Content-Type', String(doc.mimeType || 'image/webp'));
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.send(buf);
    } catch {
      return res.status(500).send('Failed to load photo');
    }
  });

  app.delete('/api/admin/gallery/photo/:id', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const mediaId = String(req.params.id || '').trim();
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/galleryMedia/${encodeURIComponent(mediaId)}` }],
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete gallery photo.' });
    }
  });

  app.delete('/api/admin/gallery/:id', async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const galId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`galleryEvents/${encodeURIComponent(galId)}`);
      const { basePath } = getFirestoreBase();
      const writes: any[] = [{ delete: `${basePath}/galleryEvents/${encodeURIComponent(galId)}` }];
      if (existing && Array.isArray(existing.photos)) {
        for (const ph of existing.photos) {
          const sp = String(ph?.storagePath || '');
          if (sp.startsWith('firestore_media/')) {
            const mid = sp.slice('firestore_media/'.length).trim();
            if (mid) {
              writes.push({ delete: `${basePath}/galleryMedia/${encodeURIComponent(mid)}` });
            }
          }
        }
      }
      const result = await commitWithAdminReceipt(
        writes,
        auth.proofHash!,
        req.header('authorization')
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete gallery album.' });
    }
  });

}
