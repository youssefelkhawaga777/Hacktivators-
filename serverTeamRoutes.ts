import type express from 'express';
import crypto from 'node:crypto';
import type { StaffActor } from './serverAuthRoutes.ts';
import type { buildAuditLogDoc } from './serverSecurity.ts';
import { sanitizeHttpUrl } from './serverUtils.ts';

export interface TeamRouteDeps {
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
}

function cleanDoc(doc: Record<string, any>): Record<string, any> {
  const copy = { ...doc };
  delete copy._docName;
  return copy;
}

function sanitizeAvatarUrl(raw: unknown): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length <= 750000) {
    return s;
  }
  if (/^\/api\/media\/photo\/[a-zA-Z0-9_-]{3,80}$/.test(s)) {
    return s;
  }
  const http = sanitizeHttpUrl(s);
  return http || null;
}

function isAdminRole(role?: string): boolean {
  return role === 'super_admin' || role === 'admin';
}

export function registerTeamRoutes(app: express.Express, deps: TeamRouteDeps) {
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

  // -------------------------------------------------------------------------
  // Public-Safe Enriched Team Directory (No PII, no emails/phones/usernames)
  // -------------------------------------------------------------------------
  app.get('/api/team/directory', async (_req, res) => {
    try {
      const [members, departments] = await Promise.all([
        listFsCollection('teamMembers').catch(() => []),
        listFsCollection('departments').catch(() => []),
      ]);
      const deptMap = new Map(departments.map((d) => [String(d.id), cleanDoc(d)]));

      const safeMembers = members
        .filter((m) => m.status !== 'inactive')
        .map((raw) => {
          const m = cleanDoc(raw);
          const assignments = Array.isArray(m.assignments)
            ? m.assignments.map((a: any) => {
                const dept = deptMap.get(String(a?.departmentId || ''));
                return {
                  id: String(a?.id || ''),
                  departmentId: String(a?.departmentId || ''),
                  departmentNameAr: String(a?.departmentNameAr || dept?.nameAr || ''),
                  departmentNameEn: String(a?.departmentNameEn || dept?.nameEn || ''),
                  positionId: String(a?.positionId || ''),
                  positionTitleAr: String(a?.positionTitleAr || ''),
                  positionTitleEn: String(a?.positionTitleEn || ''),
                  project: a?.project ? String(a.project) : '',
                  isPrimary: Boolean(a?.isPrimary),
                  assignedAt: String(a?.assignedAt || ''),
                };
              })
            : [];
          return {
            id: String(m.id),
            nameAr: String(m.nameAr || ''),
            nameEn: String(m.nameEn || ''),
            roleAr: String(m.roleAr || ''),
            roleEn: String(m.roleEn || ''),
            isLeader: Boolean(m.isLeader),
            isDepartmentHead: Boolean(m.isDepartmentHead),
            departmentAr: m.departmentAr ? String(m.departmentAr) : undefined,
            departmentEn: m.departmentEn ? String(m.departmentEn) : undefined,
            avatarUrl: m.avatarUrl ? String(m.avatarUrl) : null,
            bioAr: m.bioAr ? String(m.bioAr) : '',
            bioEn: m.bioEn ? String(m.bioEn) : '',
            skills: Array.isArray(m.skills) ? m.skills.map(String) : [],
            achievements: Array.isArray(m.achievements) ? m.achievements.map(String) : [],
            status: m.status || 'active',
            assignments,
            order: Number(m.order || 1),
          };
        })
        .sort((a, b) => a.order - b.order);

      return res.json({
        members: safeMembers,
        departments: departments
          .filter((d) => d.active !== false)
          .map(cleanDoc)
          .sort((a, b) => Number(a.order || 0) - Number(b.order || 0)),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load team directory.' });
    }
  });

  // Staff-safe roster for Department Heads & Members (no credentials/PII)
  app.get('/api/team/workspace-roster', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const actor = resolved.actor;
      const adminOk = isAdminRole(actor.role);
      const users = (await listFsCollection('users').catch(() => [])).map(cleanDoc);
      const visible = users
        .filter((u) => u.status !== 'disabled')
        .filter((u) => {
          if (adminOk) return true;
          const depts = Array.isArray(u.departmentIds) ? u.departmentIds.map(String) : [];
          if (actor.role === 'department_head') {
            return u.id === actor.userId || depts.some((d) => actor.departmentIds.includes(d));
          }
          return u.id === actor.userId;
        })
        .map((u) => ({
          userId: String(u.id),
          teamMemberId: u.teamMemberId ? String(u.teamMemberId) : null,
          displayNameAr: String(u.displayNameAr || u.username || ''),
          displayNameEn: String(u.displayNameEn || u.username || ''),
          role: String(u.role || 'team_member'),
          departmentIds: Array.isArray(u.departmentIds) ? u.departmentIds.map(String) : [],
        }));
      return res.json({ roster: visible });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load roster.' });
    }
  });

  // -------------------------------------------------------------------------
  // Departments & Positions CRUD
  // -------------------------------------------------------------------------
  app.get('/api/team/departments', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const list = (await listFsCollection('departments').catch(() => []))
        .map(cleanDoc)
        .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
      return res.json({ departments: list });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to fetch departments.' });
    }
  });

  app.post('/api/admin/departments', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const body = (req.body || {}) as Record<string, any>;
      const nameAr = String(body.nameAr || body.nameEn || '').trim().slice(0, 120);
      const nameEn = String(body.nameEn || body.nameAr || '').trim().slice(0, 120);
      if (!nameAr && !nameEn) {
        return res.status(400).json({ error: 'Department name is required.' });
      }

      const existing = body.id ? await fetchFsDoc(`departments/${encodeURIComponent(String(body.id))}`) : null;
      const id = existing ? String(existing.id) : `dept_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const nowIso = new Date().toISOString();
      const doc = {
        id,
        nameAr,
        nameEn,
        descriptionAr: String(body.descriptionAr ?? existing?.descriptionAr ?? '').trim().slice(0, 400),
        descriptionEn: String(body.descriptionEn ?? existing?.descriptionEn ?? '').trim().slice(0, 400),
        headUserIds: Array.isArray(body.headUserIds)
          ? body.headUserIds.map(String)
          : Array.isArray(existing?.headUserIds)
          ? existing.headUserIds.map(String)
          : [],
        color: String(body.color ?? existing?.color ?? 'cyan').slice(0, 24),
        order: Number.isFinite(Number(body.order)) ? Number(body.order) : Number(existing?.order || 1),
        active: typeof body.active === 'boolean' ? body.active : existing?.active ?? true,
        createdAt: String(existing?.createdAt || nowIso),
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/departments/${encodeURIComponent(id)}`, fields: toFsFields(doc) } }],
        admin.proofHash,
        req.header('authorization')
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to save department.' });
      }
      void writeAuditEntry(
        admin.proofHash,
        {
          actorId: admin.actorId,
          actorName: admin.actorName,
          actorRole: admin.actorRole,
          action: existing ? 'update_department' : 'create_department',
          targetType: 'department',
          targetId: id,
          summary: `${existing ? 'Updated' : 'Created'} department "${nameEn}"`,
        },
        req.header('authorization')
      );
      return res.json({ success: true, department: doc });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save department.' });
    }
  });

  app.delete('/api/admin/departments/:id', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const id = String(req.params.id || '').trim();
      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ delete: `${basePath}/departments/${encodeURIComponent(id)}` }],
        admin.proofHash,
        req.header('authorization')
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to delete department.' });
      }
      void writeAuditEntry(
        admin.proofHash,
        {
          actorId: admin.actorId,
          actorName: admin.actorName,
          actorRole: admin.actorRole,
          action: 'delete_department',
          targetType: 'department',
          targetId: id,
          summary: `Deleted department ${id}`,
        },
        req.header('authorization')
      );
      return res.json({ success: true, deletedId: id });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete department.' });
    }
  });

  app.get('/api/team/positions', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const list = (await listFsCollection('positions').catch(() => []))
        .map(cleanDoc)
        .sort((a, b) => Number(a.levelOrder || 0) - Number(b.levelOrder || 0));
      return res.json({ positions: list });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to fetch positions.' });
    }
  });

  app.post('/api/admin/positions', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const body = (req.body || {}) as Record<string, any>;
      const titleAr = String(body.titleAr || body.titleEn || '').trim().slice(0, 120);
      const titleEn = String(body.titleEn || body.titleAr || '').trim().slice(0, 120);
      if (!titleAr && !titleEn) {
        return res.status(400).json({ error: 'Position title is required.' });
      }

      const existing = body.id ? await fetchFsDoc(`positions/${encodeURIComponent(String(body.id))}`) : null;
      const id = existing ? String(existing.id) : `pos_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const nowIso = new Date().toISOString();
      const doc = {
        id,
        titleAr,
        titleEn,
        departmentId:
          body.departmentId !== undefined
            ? body.departmentId
              ? String(body.departmentId)
              : null
            : existing?.departmentId ?? null,
        levelOrder: Number.isFinite(Number(body.levelOrder))
          ? Number(body.levelOrder)
          : Number(existing?.levelOrder || 1),
        isLeadership:
          typeof body.isLeadership === 'boolean' ? body.isLeadership : Boolean(existing?.isLeadership),
        description: String(body.description ?? existing?.description ?? '').trim().slice(0, 400),
        createdAt: String(existing?.createdAt || nowIso),
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/positions/${encodeURIComponent(id)}`, fields: toFsFields(doc) } }],
        admin.proofHash,
        req.header('authorization')
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to save position.' });
      }
      void writeAuditEntry(
        admin.proofHash,
        {
          actorId: admin.actorId,
          actorName: admin.actorName,
          actorRole: admin.actorRole,
          action: existing ? 'update_position' : 'create_position',
          targetType: 'position',
          targetId: id,
          summary: `${existing ? 'Updated' : 'Created'} position "${titleEn}"`,
        },
        req.header('authorization')
      );
      return res.json({ success: true, position: doc });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save position.' });
    }
  });

  app.delete('/api/admin/positions/:id', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const id = String(req.params.id || '').trim();
      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ delete: `${basePath}/positions/${encodeURIComponent(id)}` }],
        admin.proofHash,
        req.header('authorization')
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to delete position.' });
      }
      return res.json({ success: true, deletedId: id });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete position.' });
    }
  });

  // -------------------------------------------------------------------------
  // Extended Team Member Profile + Multi-Assignments + Auto Career Logging
  // -------------------------------------------------------------------------
  app.put('/api/admin/team/members/:id/profile', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const memberId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`teamMembers/${encodeURIComponent(memberId)}`);
      if (!existing) {
        return res.status(404).json({ error: 'Team member not found.' });
      }

      const body = (req.body || {}) as Record<string, any>;
      const nowIso = new Date().toISOString();
      const nextStatus: 'active' | 'inactive' | 'alumni' =
        body.status === 'inactive' || body.status === 'alumni' ? body.status : 'active';

      const cleanAssignments = Array.isArray(body.assignments)
        ? body.assignments.slice(0, 12).map((a: any, idx: number) => ({
            id: String(a?.id || `asgn_${Date.now()}_${idx}`),
            departmentId: String(a?.departmentId || ''),
            departmentNameAr: String(a?.departmentNameAr || ''),
            departmentNameEn: String(a?.departmentNameEn || ''),
            positionId: String(a?.positionId || ''),
            positionTitleAr: String(a?.positionTitleAr || ''),
            positionTitleEn: String(a?.positionTitleEn || ''),
            project: String(a?.project || '').slice(0, 120),
            isPrimary: Boolean(a?.isPrimary),
            assignedAt: String(a?.assignedAt || nowIso),
          }))
        : Array.isArray(existing.assignments)
        ? existing.assignments
        : [];

      const updated: Record<string, any> = {
        ...cleanDoc(existing),
        avatarUrl:
          body.avatarUrl !== undefined ? sanitizeAvatarUrl(body.avatarUrl) : existing.avatarUrl ?? null,
        bioAr: body.bioAr !== undefined ? String(body.bioAr).trim().slice(0, 500) : existing.bioAr || '',
        bioEn: body.bioEn !== undefined ? String(body.bioEn).trim().slice(0, 500) : existing.bioEn || '',
        responsibilities:
          body.responsibilities !== undefined
            ? String(body.responsibilities).trim().slice(0, 500)
            : existing.responsibilities || '',
        skills: Array.isArray(body.skills)
          ? body.skills.map((s: any) => String(s).trim().slice(0, 50)).filter(Boolean).slice(0, 20)
          : Array.isArray(existing.skills)
          ? existing.skills
          : [],
        achievements: Array.isArray(body.achievements)
          ? body.achievements.map((s: any) => String(s).trim().slice(0, 120)).filter(Boolean).slice(0, 20)
          : Array.isArray(existing.achievements)
          ? existing.achievements
          : [],
        joinDate:
          body.joinDate !== undefined
            ? String(body.joinDate || '').trim().slice(0, 32)
            : existing.joinDate || String(existing.createdAt || nowIso).slice(0, 10),
        status: nextStatus,
        assignments: cleanAssignments,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        {
          update: {
            name: `${basePath}/teamMembers/${encodeURIComponent(memberId)}`,
            fields: toFsFields(updated),
          },
        },
      ];

      // Auto-record immutable career event when assignments or status change meaningfully
      if (body.status && body.status !== (existing.status || 'active')) {
        const ceId = `ce_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        writes.push({
          update: {
            name: `${basePath}/careerEvents/${encodeURIComponent(ceId)}`,
            fields: toFsFields({
              id: ceId,
              memberId,
              userId: updated.userId || null,
              eventType: 'status_changed',
              titleAr: `تغيير حالة العضو إلى ${nextStatus}`,
              titleEn: `Member status changed to ${nextStatus}`,
              effectiveDate: nowIso.slice(0, 10),
              recordedBy: admin.actorName,
              createdAt: nowIso,
            }),
          },
        });
      }

      if (Array.isArray(body.assignments)) {
        const primary = cleanAssignments.find((a: any) => a.isPrimary) || cleanAssignments[0];
        if (primary) {
          const ceId = `ce_${Date.now() + 1}_${crypto.randomBytes(3).toString('hex')}`;
          writes.push({
            update: {
              name: `${basePath}/careerEvents/${encodeURIComponent(ceId)}`,
              fields: toFsFields({
                id: ceId,
                memberId,
                userId: updated.userId || null,
                eventType: 'assigned',
                titleAr: `تعيين في ${primary.departmentNameAr || primary.departmentNameEn} (${primary.positionTitleAr || primary.positionTitleEn})`,
                titleEn: `Assigned to ${primary.departmentNameEn || primary.departmentNameAr} (${primary.positionTitleEn || primary.positionTitleAr})`,
                departmentName: primary.departmentNameEn || primary.departmentNameAr,
                positionTitle: primary.positionTitleEn || primary.positionTitleAr,
                effectiveDate: nowIso.slice(0, 10),
                recordedBy: admin.actorName,
                createdAt: nowIso,
              }),
            },
          });
        }
      }

      const saved = await commitWithAdminReceipt(writes, admin.proofHash, req.header('authorization'));
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to update member profile.' });
      }

      void writeAuditEntry(
        admin.proofHash,
        {
          actorId: admin.actorId,
          actorName: admin.actorName,
          actorRole: admin.actorRole,
          action: 'update_member_profile',
          targetType: 'teamMember',
          targetId: memberId,
          summary: `Updated extended profile & assignments for ${updated.nameEn || updated.nameAr}`,
        },
        req.header('authorization')
      );

      return res.json({ success: true, member: updated });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update member profile.' });
    }
  });

  // -------------------------------------------------------------------------
  // Immutable Career History Timeline
  // -------------------------------------------------------------------------
  app.get('/api/team/career/:memberId', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const memberId = String(req.params.memberId || '').trim();
      const events = (await listFsCollection('careerEvents').catch(() => []))
        .filter((e) => e.memberId === memberId || e.userId === memberId)
        .map(cleanDoc)
        .sort((a, b) => String(b.effectiveDate || b.createdAt).localeCompare(String(a.effectiveDate || a.createdAt)));
      return res.json({ events });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load career timeline.' });
    }
  });

  app.post('/api/admin/career', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const body = (req.body || {}) as Record<string, any>;
      const memberId = String(body.memberId || '').trim();
      if (!memberId) {
        return res.status(400).json({ error: 'memberId is required.' });
      }
      const id = `ce_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const nowIso = new Date().toISOString();
      const doc = {
        id,
        memberId,
        userId: body.userId ? String(body.userId) : null,
        eventType: String(body.eventType || 'achievement'),
        titleAr: String(body.titleAr || body.titleEn || '').trim().slice(0, 160),
        titleEn: String(body.titleEn || body.titleAr || '').trim().slice(0, 160),
        detailsAr: String(body.detailsAr || '').trim().slice(0, 400),
        detailsEn: String(body.detailsEn || '').trim().slice(0, 400),
        departmentName: String(body.departmentName || '').trim().slice(0, 100),
        positionTitle: String(body.positionTitle || '').trim().slice(0, 100),
        effectiveDate: String(body.effectiveDate || nowIso.slice(0, 10)).slice(0, 32),
        recordedBy: admin.actorName,
        createdAt: nowIso,
      };
      if (!doc.titleAr && !doc.titleEn) {
        return res.status(400).json({ error: 'Event title is required.' });
      }

      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/careerEvents/${encodeURIComponent(id)}`, fields: toFsFields(doc) } }],
        admin.proofHash,
        req.header('authorization')
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to record career milestone.' });
      }
      return res.json({ success: true, event: doc });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to record career milestone.' });
    }
  });

  // -------------------------------------------------------------------------
  // Department-Scoped Tasks Board
  // -------------------------------------------------------------------------
  app.get('/api/team/tasks', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const actor = resolved.actor;
      const all = (await listFsCollection('teamTasks').catch(() => [])).map(cleanDoc);
      const visible = all
        .filter((task) => {
          if (isAdminRole(actor.role)) return true;
          if (actor.role === 'department_head') {
            return (
              actor.departmentIds.includes(String(task.departmentId)) ||
              task.assigneeUserId === actor.userId
            );
          }
          return task.assigneeUserId === actor.userId;
        })
        .sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
      return res.json({ tasks: visible });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load tasks.' });
    }
  });

  app.post('/api/team/tasks', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const actor = resolved.actor;
      const adminOk = isAdminRole(actor.role);
      const isDeptHead = actor.role === 'department_head';
      if (!adminOk && !isDeptHead) {
        return res.status(403).json({ error: 'FORBIDDEN_TASK_CREATE' });
      }

      const body = (req.body || {}) as Record<string, any>;
      const departmentId = String(body.departmentId || '').trim();
      const title = String(body.title || '').trim().slice(0, 160);
      const assigneeUserId = String(body.assigneeUserId || '').trim();
      if (!departmentId || !title || !assigneeUserId) {
        return res.status(400).json({ error: 'title, departmentId, and assigneeUserId are required.' });
      }
      if (!adminOk && !actor.departmentIds.includes(departmentId)) {
        return res.status(403).json({ error: 'FORBIDDEN_CROSS_DEPARTMENT_TASK' });
      }

      const assigneeDoc = await fetchFsDoc(`users/${encodeURIComponent(assigneeUserId)}`);
      if (!assigneeDoc) {
        return res.status(404).json({ error: 'Assignee user not found.' });
      }

      const proofHash = resolved.proofHash || (await getServerAdminProofHash());
      if (!proofHash) return res.status(503).json({ error: 'SECURITY_NOT_READY' });

      const nowIso = new Date().toISOString();
      const id = `tsk_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const priority =
        body.priority === 'low' || body.priority === 'high' || body.priority === 'urgent'
          ? body.priority
          : 'medium';

      const doc = {
        id,
        title,
        description: String(body.description || '').trim().slice(0, 800),
        departmentId,
        assigneeUserId,
        assigneeName: String(assigneeDoc.displayNameAr || assigneeDoc.displayNameEn || assigneeDoc.username),
        createdByUserId: actor.userId,
        createdByName: actor.displayName,
        priority,
        status: 'todo',
        dueDate: body.dueDate ? String(body.dueDate).slice(0, 32) : null,
        deliverableUrl: '',
        deliverableNote: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/teamTasks/${encodeURIComponent(id)}`, fields: toFsFields(doc) } }],
        proofHash,
        req.header('authorization')
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to create task.' });
      }
      void writeAuditEntry(proofHash, {
        actorId: actor.userId,
        actorName: actor.displayName,
        actorRole: actor.role,
        action: 'create_team_task',
        targetType: 'teamTask',
        targetId: id,
        summary: `Assigned task "${title}" to ${doc.assigneeName}`,
      });
      return res.json({ success: true, task: doc });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to create task.' });
    }
  });

  app.patch('/api/team/tasks/:id', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const actor = resolved.actor;
      const taskId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`teamTasks/${encodeURIComponent(taskId)}`);
      if (!existing) {
        return res.status(404).json({ error: 'Task not found.' });
      }

      const adminOk = isAdminRole(actor.role);
      const deptHeadOk =
        actor.role === 'department_head' && actor.departmentIds.includes(String(existing.departmentId));
      const isAssignee = existing.assigneeUserId === actor.userId;

      if (!adminOk && !deptHeadOk && !isAssignee) {
        return res.status(403).json({ error: 'FORBIDDEN_TASK_UPDATE' });
      }

      const body = (req.body || {}) as Record<string, any>;
      const validStatuses = new Set(['todo', 'in_progress', 'submitted', 'completed']);
      const requestedStatus = validStatuses.has(body.status) ? body.status : existing.status;
      // Only admin or deptHead can mark a task 'completed'; assignee can move up to 'submitted'
      const nextStatus =
        requestedStatus === 'completed' && !adminOk && !deptHeadOk ? 'submitted' : requestedStatus;

      const updated: Record<string, any> = {
        ...cleanDoc(existing),
        status: nextStatus,
        deliverableUrl:
          body.deliverableUrl !== undefined
            ? sanitizeHttpUrl(String(body.deliverableUrl || ''))
            : existing.deliverableUrl || '',
        deliverableNote:
          body.deliverableNote !== undefined
            ? String(body.deliverableNote || '').trim().slice(0, 600)
            : existing.deliverableNote || '',
        updatedAt: new Date().toISOString(),
      };

      if (adminOk || deptHeadOk) {
        if (body.title !== undefined) updated.title = String(body.title).trim().slice(0, 160) || existing.title;
        if (body.description !== undefined) updated.description = String(body.description).trim().slice(0, 800);
        if (body.priority === 'low' || body.priority === 'medium' || body.priority === 'high' || body.priority === 'urgent') {
          updated.priority = body.priority;
        }
        if (body.dueDate !== undefined) updated.dueDate = body.dueDate ? String(body.dueDate).slice(0, 32) : null;
      }

      const proofHash = resolved.proofHash || (await getServerAdminProofHash());
      if (!proofHash) return res.status(503).json({ error: 'SECURITY_NOT_READY' });

      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/teamTasks/${encodeURIComponent(taskId)}`, fields: toFsFields(updated) } }],
        proofHash,
        req.header('authorization')
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to update task.' });
      }
      return res.json({ success: true, task: updated });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update task.' });
    }
  });

  app.delete('/api/team/tasks/:id', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const actor = resolved.actor;
      const taskId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`teamTasks/${encodeURIComponent(taskId)}`);
      if (!existing) return res.status(404).json({ error: 'Task not found.' });

      const adminOk = isAdminRole(actor.role);
      const deptHeadOk =
        actor.role === 'department_head' && actor.departmentIds.includes(String(existing.departmentId));
      if (!adminOk && !deptHeadOk) {
        return res.status(403).json({ error: 'FORBIDDEN_TASK_DELETE' });
      }

      const proofHash = resolved.proofHash || (await getServerAdminProofHash());
      if (!proofHash) return res.status(503).json({ error: 'SECURITY_NOT_READY' });

      const { basePath } = getFirestoreBase();
      await commitWithAdminReceipt(
        [{ delete: `${basePath}/teamTasks/${encodeURIComponent(taskId)}` }],
        proofHash,
        req.header('authorization')
      );
      return res.json({ success: true, deletedId: taskId });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete task.' });
    }
  });

  // -------------------------------------------------------------------------
  // Auditable Points Ledger (Advisory Only — NEVER Auto-Promotes!)
  // -------------------------------------------------------------------------
  app.get('/api/team/points', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const actor = resolved.actor;
      const all = (await listFsCollection('pointsLedger').catch(() => [])).map(cleanDoc);

      const totalsByMember: Record<string, number> = {};
      for (const entry of all) {
        if (entry.status === 'approved') {
          const k = String(entry.memberId || entry.userId || '');
          if (k) totalsByMember[k] = (totalsByMember[k] || 0) + Number(entry.delta || 0);
        }
      }

      const visible = all
        .filter((e) => {
          if (isAdminRole(actor.role)) return true;
          if (actor.role === 'department_head') {
            return (
              e.status === 'approved' ||
              actor.departmentIds.includes(String(e.departmentId || '')) ||
              e.userId === actor.userId
            );
          }
          return e.status === 'approved' || e.userId === actor.userId;
        })
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

      return res.json({ entries: visible, totalsByMember });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load points ledger.' });
    }
  });

  app.post('/api/team/points', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const actor = resolved.actor;
      const adminOk = isAdminRole(actor.role);
      const isDeptHead = actor.role === 'department_head';
      if (!adminOk && !isDeptHead) {
        return res.status(403).json({ error: 'FORBIDDEN_POINTS_ISSUE' });
      }

      const body = (req.body || {}) as Record<string, any>;
      const memberId = String(body.memberId || '').trim();
      const delta = Number(body.delta);
      const reason = String(body.reason || '').trim().slice(0, 300);
      const departmentId = body.departmentId ? String(body.departmentId).trim() : null;

      if (!memberId || !Number.isFinite(delta) || delta === 0 || delta < -500 || delta > 500 || !reason) {
        return res.status(400).json({ error: 'Valid memberId, non-zero delta (-500..500), and reason are required.' });
      }
      if (!adminOk && (!departmentId || !actor.departmentIds.includes(departmentId))) {
        return res.status(403).json({ error: 'FORBIDDEN_DEPARTMENT_SCOPE' });
      }

      const memberDoc = await fetchFsDoc(`teamMembers/${encodeURIComponent(memberId)}`);
      const userDoc = !memberDoc ? await fetchFsDoc(`users/${encodeURIComponent(memberId)}`) : null;
      const resolvedMemberName = String(
        body.memberName ||
          memberDoc?.nameAr ||
          memberDoc?.nameEn ||
          userDoc?.displayNameAr ||
          userDoc?.displayNameEn ||
          memberId
      );

      const proofHash = resolved.proofHash || (await getServerAdminProofHash());
      if (!proofHash) return res.status(503).json({ error: 'SECURITY_NOT_READY' });

      const nowIso = new Date().toISOString();
      const id = `pts_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const status = adminOk ? 'approved' : 'pending_admin';
      const validCats = new Set(['contribution', 'task', 'initiative', 'mentorship', 'adjustment']);
      const doc = {
        id,
        memberId,
        userId: memberDoc?.userId || (userDoc ? userDoc.id : body.userId || null),
        memberName: resolvedMemberName,
        departmentId,
        delta: Math.round(delta),
        category: validCats.has(body.category) ? body.category : 'contribution',
        reason,
        status,
        issuedById: actor.userId,
        issuedByName: actor.displayName,
        approvedById: adminOk ? actor.userId : null,
        approvedAt: adminOk ? nowIso : null,
        createdAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/pointsLedger/${encodeURIComponent(id)}`, fields: toFsFields(doc) } }],
        proofHash,
        req.header('authorization')
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to record points.' });
      }
      void writeAuditEntry(proofHash, {
        actorId: actor.userId,
        actorName: actor.displayName,
        actorRole: actor.role,
        action: adminOk ? 'issue_points_approved' : 'nominate_points_pending',
        targetType: 'pointsLedger',
        targetId: id,
        summary: `${delta > 0 ? '+' : ''}${delta} pts for ${resolvedMemberName} (${status}): ${reason}`,
      });
      return res.json({ success: true, entry: doc });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to record points.' });
    }
  });

  app.patch('/api/admin/points/:id', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Unauthorized administrator request.' });
      }
      const entryId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`pointsLedger/${encodeURIComponent(entryId)}`);
      if (!existing) return res.status(404).json({ error: 'Points entry not found.' });

      const decision = req.body?.decision === 'reject' ? 'rejected' : 'approved';
      const nowIso = new Date().toISOString();
      const updated = {
        ...cleanDoc(existing),
        status: decision,
        approvedById: admin.actorId,
        approvedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/pointsLedger/${encodeURIComponent(entryId)}`, fields: toFsFields(updated) } }],
        admin.proofHash,
        req.header('authorization')
      );
      void writeAuditEntry(
        admin.proofHash,
        {
          actorId: admin.actorId,
          actorName: admin.actorName,
          actorRole: admin.actorRole,
          action: `points_${decision}`,
          targetType: 'pointsLedger',
          targetId: entryId,
          summary: `Admin ${decision} points entry (${existing.delta} pts for ${existing.memberName})`,
        },
        req.header('authorization')
      );
      return res.json({ success: true, entry: updated });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to review points.' });
    }
  });

  // -------------------------------------------------------------------------
  // Explicit Approval Promotion Workflow (NEVER Automatic!)
  // -------------------------------------------------------------------------
  app.get('/api/team/promotions', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const actor = resolved.actor;
      const all = (await listFsCollection('promotionRequests').catch(() => [])).map(cleanDoc);
      const visible = all
        .filter((p) => {
          if (isAdminRole(actor.role)) return true;
          if (actor.role === 'department_head') {
            return (
              p.requestedById === actor.userId ||
              actor.departmentIds.includes(String(p.targetDepartmentId || ''))
            );
          }
          return p.userId === actor.userId || p.memberId === actor.teamMemberId;
        })
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      return res.json({ requests: visible });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load promotion requests.' });
    }
  });

  app.post('/api/team/promotions', async (req, res) => {
    try {
      const resolved = await resolveActor(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: 'Unauthorized request.' });
      }
      const actor = resolved.actor;
      const adminOk = isAdminRole(actor.role);
      const isDeptHead = actor.role === 'department_head';
      if (!adminOk && !isDeptHead) {
        return res.status(403).json({ error: 'FORBIDDEN_PROMOTION_REQUEST' });
      }

      const body = (req.body || {}) as Record<string, any>;
      const memberId = String(body.memberId || '').trim();
      const targetPositionId = String(body.targetPositionId || '').trim();
      const targetDepartmentId = body.targetDepartmentId ? String(body.targetDepartmentId).trim() : null;
      const justification = String(body.justification || '').trim().slice(0, 600);

      if (!memberId || !targetPositionId || !justification) {
        return res.status(400).json({ error: 'memberId, targetPositionId, and justification are required.' });
      }
      if (!adminOk && (!targetDepartmentId || !actor.departmentIds.includes(targetDepartmentId))) {
        return res.status(403).json({ error: 'FORBIDDEN_CROSS_DEPARTMENT_PROMOTION' });
      }

      const [memberDoc, posDoc, points] = await Promise.all([
        fetchFsDoc(`teamMembers/${encodeURIComponent(memberId)}`),
        fetchFsDoc(`positions/${encodeURIComponent(targetPositionId)}`),
        listFsCollection('pointsLedger').catch(() => []),
      ]);
      if (!memberDoc) return res.status(404).json({ error: 'Team member not found.' });
      if (!posDoc) return res.status(404).json({ error: 'Target position not found.' });

      const advisoryPointsAtRequest = points
        .filter((p) => p.status === 'approved' && (p.memberId === memberId || p.userId === memberDoc.userId))
        .reduce((acc, p) => acc + Number(p.delta || 0), 0);

      const proofHash = resolved.proofHash || (await getServerAdminProofHash());
      if (!proofHash) return res.status(503).json({ error: 'SECURITY_NOT_READY' });

      const nowIso = new Date().toISOString();
      const id = `promo_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const doc = {
        id,
        memberId,
        userId: memberDoc.userId || null,
        memberName: String(memberDoc.nameAr || memberDoc.nameEn || memberId),
        currentRoleLabel: String(memberDoc.roleAr || memberDoc.roleEn || ''),
        targetDepartmentId,
        targetPositionId,
        targetPositionTitleAr: String(posDoc.titleAr || posDoc.titleEn),
        targetPositionTitleEn: String(posDoc.titleEn || posDoc.titleAr),
        justification,
        advisoryPointsAtRequest,
        requestedById: actor.userId,
        requestedByName: actor.displayName,
        status: 'pending',
        reviewedById: null,
        reviewedByName: null,
        reviewNote: null,
        reviewedAt: null,
        createdAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const saved = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/promotionRequests/${encodeURIComponent(id)}`, fields: toFsFields(doc) } }],
        proofHash,
        req.header('authorization')
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to create promotion request.' });
      }
      void writeAuditEntry(proofHash, {
        actorId: actor.userId,
        actorName: actor.displayName,
        actorRole: actor.role,
        action: 'create_promotion_request',
        targetType: 'promotionRequest',
        targetId: id,
        summary: `Submitted promotion request for ${doc.memberName} -> ${doc.targetPositionTitleEn} (requires admin approval)`,
      });
      return res.json({ success: true, request: doc });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to submit promotion request.' });
    }
  });

  app.patch('/api/admin/promotions/:id/review', async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: 'Only Administrators can approve or reject promotions.' });
      }
      const reqId = String(req.params.id || '').trim();
      const existing = await fetchFsDoc(`promotionRequests/${encodeURIComponent(reqId)}`);
      if (!existing) return res.status(404).json({ error: 'Promotion request not found.' });
      if (existing.status !== 'pending') {
        return res.status(409).json({ error: 'Promotion request already reviewed.' });
      }

      const decision = req.body?.decision === 'approve' ? 'approved' : 'rejected';
      const reviewNote = String(req.body?.reviewNote || '').trim().slice(0, 400);
      const nowIso = new Date().toISOString();

      const updatedReq = {
        ...cleanDoc(existing),
        status: decision,
        reviewedById: admin.actorId,
        reviewedByName: admin.actorName,
        reviewNote,
        reviewedAt: nowIso,
      };

      const { basePath } = getFirestoreBase();
      const writes: any[] = [
        {
          update: {
            name: `${basePath}/promotionRequests/${encodeURIComponent(reqId)}`,
            fields: toFsFields(updatedReq),
          },
        },
      ];

      if (decision === 'approved') {
        const [memberDoc, deptDoc] = await Promise.all([
          fetchFsDoc(`teamMembers/${encodeURIComponent(String(existing.memberId))}`),
          existing.targetDepartmentId
            ? fetchFsDoc(`departments/${encodeURIComponent(String(existing.targetDepartmentId))}`)
            : Promise.resolve(null),
        ]);
        if (memberDoc) {
          const prevAssignments = Array.isArray(memberDoc.assignments) ? memberDoc.assignments : [];
          const nextAssignment = {
            id: `asgn_${Date.now()}`,
            departmentId: String(existing.targetDepartmentId || ''),
            departmentNameAr: String(deptDoc?.nameAr || ''),
            departmentNameEn: String(deptDoc?.nameEn || ''),
            positionId: String(existing.targetPositionId),
            positionTitleAr: String(existing.targetPositionTitleAr),
            positionTitleEn: String(existing.targetPositionTitleEn),
            isPrimary: true,
            assignedAt: nowIso,
          };
          const updatedMember = {
            ...cleanDoc(memberDoc),
            roleAr: String(existing.targetPositionTitleAr),
            roleEn: String(existing.targetPositionTitleEn),
            departmentAr: deptDoc?.nameAr || memberDoc.departmentAr || '',
            departmentEn: deptDoc?.nameEn || memberDoc.departmentEn || '',
            assignments: [
              ...prevAssignments.map((a: any) => ({ ...a, isPrimary: false })),
              nextAssignment,
            ],
            updatedAt: nowIso,
          };
          writes.push({
            update: {
              name: `${basePath}/teamMembers/${encodeURIComponent(String(existing.memberId))}`,
              fields: toFsFields(updatedMember),
            },
          });
        }

        const ceId = `ce_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        writes.push({
          update: {
            name: `${basePath}/careerEvents/${encodeURIComponent(ceId)}`,
            fields: toFsFields({
              id: ceId,
              memberId: String(existing.memberId),
              userId: existing.userId || null,
              eventType: 'promoted',
              titleAr: `ترقية معتمدة إلى ${existing.targetPositionTitleAr}`,
              titleEn: `Promoted to ${existing.targetPositionTitleEn}`,
              detailsAr: reviewNote || existing.justification,
              detailsEn: reviewNote || existing.justification,
              positionTitle: String(existing.targetPositionTitleEn),
              effectiveDate: nowIso.slice(0, 10),
              recordedBy: admin.actorName,
              createdAt: nowIso,
            }),
          },
        });
      }

      const saved = await commitWithAdminReceipt(writes, admin.proofHash, req.header('authorization'));
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || 'Failed to save promotion review.' });
      }
      void writeAuditEntry(
        admin.proofHash,
        {
          actorId: admin.actorId,
          actorName: admin.actorName,
          actorRole: admin.actorRole,
          action: `promotion_${decision}`,
          targetType: 'promotionRequest',
          targetId: reqId,
          summary: `Admin ${decision} promotion for ${existing.memberName} -> ${existing.targetPositionTitleEn}`,
        },
        req.header('authorization')
      );
      return res.json({ success: true, request: updatedReq });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to review promotion request.' });
    }
  });
}
