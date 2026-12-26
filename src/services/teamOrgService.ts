import {
  AuditLogEntry,
  CareerEvent,
  DepartmentItem,
  MemberAssignment,
  PointsLedgerEntry,
  PositionItem,
  PromotionRequest,
  TeamMemberProfileExtended,
  TeamTask,
} from '../types';
import { authFetch } from './authService';

export const teamOrgService = {
  async fetchPublicDirectory(): Promise<{
    members: TeamMemberProfileExtended[];
    departments: DepartmentItem[];
  }> {
    try {
      const res = await fetch('/api/team/directory', { cache: 'no-store' });
      if (!res.ok) return { members: [], departments: [] };
      const data = await res.json();
      return {
        members: Array.isArray(data.members) ? data.members : [],
        departments: Array.isArray(data.departments) ? data.departments : [],
      };
    } catch {
      return { members: [], departments: [] };
    }
  },

  async fetchWorkspaceRoster(): Promise<
    Array<{
      userId: string;
      teamMemberId: string | null;
      displayNameAr: string;
      displayNameEn: string;
      role: string;
      departmentIds: string[];
    }>
  > {
    const res = await authFetch('/api/team/workspace-roster', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.roster) ? data.roster : [];
  },

  async fetchDepartments(): Promise<DepartmentItem[]> {
    const res = await authFetch('/api/team/departments', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.departments) ? data.departments : [];
  },

  async saveDepartment(payload: Partial<DepartmentItem>): Promise<{
    success: boolean;
    department?: DepartmentItem;
    error?: string;
  }> {
    const res = await authFetch('/api/admin/departments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true, department: data.department }
      : { success: false, error: data.error || 'SAVE_FAILED' };
  },

  async deleteDepartment(id: string): Promise<boolean> {
    const res = await authFetch(`/api/admin/departments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return res.ok;
  },

  async fetchPositions(): Promise<PositionItem[]> {
    const res = await authFetch('/api/team/positions', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.positions) ? data.positions : [];
  },

  async savePosition(payload: Partial<PositionItem>): Promise<{
    success: boolean;
    position?: PositionItem;
    error?: string;
  }> {
    const res = await authFetch('/api/admin/positions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true, position: data.position }
      : { success: false, error: data.error || 'SAVE_FAILED' };
  },

  async deletePosition(id: string): Promise<boolean> {
    const res = await authFetch(`/api/admin/positions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return res.ok;
  },

  async updateMemberExtendedProfile(
    memberId: string,
    payload: {
      avatarUrl?: string | null;
      bioAr?: string;
      bioEn?: string;
      responsibilities?: string;
      skills?: string[];
      achievements?: string[];
      joinDate?: string;
      status?: 'active' | 'inactive' | 'alumni';
      assignments?: MemberAssignment[];
    }
  ): Promise<{ success: boolean; member?: TeamMemberProfileExtended; error?: string }> {
    const res = await authFetch(`/api/admin/team/members/${encodeURIComponent(memberId)}/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true, member: data.member }
      : { success: false, error: data.error || 'SAVE_FAILED' };
  },

  async fetchCareerTimeline(memberId: string): Promise<CareerEvent[]> {
    const res = await authFetch(`/api/team/career/${encodeURIComponent(memberId)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.events) ? data.events : [];
  },

  async addCareerMilestone(payload: {
    memberId: string;
    userId?: string | null;
    eventType?: CareerEvent['eventType'];
    titleAr: string;
    titleEn: string;
    detailsAr?: string;
    detailsEn?: string;
    departmentName?: string;
    positionTitle?: string;
    effectiveDate?: string;
  }): Promise<{ success: boolean; event?: CareerEvent; error?: string }> {
    const res = await authFetch('/api/admin/career', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true, event: data.event }
      : { success: false, error: data.error || 'SAVE_FAILED' };
  },

  async fetchTasks(): Promise<TeamTask[]> {
    const res = await authFetch('/api/team/tasks', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.tasks) ? data.tasks : [];
  },

  async createTask(payload: {
    title: string;
    description?: string;
    departmentId: string;
    assigneeUserId: string;
    priority?: TeamTask['priority'];
    dueDate?: string | null;
  }): Promise<{ success: boolean; task?: TeamTask; error?: string }> {
    const res = await authFetch('/api/team/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true, task: data.task }
      : { success: false, error: data.error || 'CREATE_TASK_FAILED' };
  },

  async updateTask(
    taskId: string,
    payload: Partial<{
      status: TeamTask['status'];
      deliverableUrl: string;
      deliverableNote: string;
      title: string;
      description: string;
      priority: TeamTask['priority'];
      dueDate: string | null;
    }>
  ): Promise<{ success: boolean; task?: TeamTask; error?: string }> {
    const res = await authFetch(`/api/team/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true, task: data.task }
      : { success: false, error: data.error || 'UPDATE_TASK_FAILED' };
  },

  async deleteTask(taskId: string): Promise<boolean> {
    const res = await authFetch(`/api/team/tasks/${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
    });
    return res.ok;
  },

  async fetchPointsLedger(): Promise<{
    entries: PointsLedgerEntry[];
    totalsByMember: Record<string, number>;
  }> {
    const res = await authFetch('/api/team/points', { cache: 'no-store' });
    if (!res.ok) return { entries: [], totalsByMember: {} };
    const data = await res.json().catch(() => ({}));
    return {
      entries: Array.isArray(data.entries) ? data.entries : [],
      totalsByMember: data.totalsByMember || {},
    };
  },

  async issuePoints(payload: {
    memberId: string;
    memberName?: string;
    departmentId?: string | null;
    delta: number;
    category?: PointsLedgerEntry['category'];
    reason: string;
  }): Promise<{ success: boolean; entry?: PointsLedgerEntry; error?: string }> {
    const res = await authFetch('/api/team/points', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true, entry: data.entry }
      : { success: false, error: data.error || 'POINTS_FAILED' };
  },

  async reviewPointsEntry(entryId: string, decision: 'approve' | 'reject'): Promise<boolean> {
    const res = await authFetch(`/api/admin/points/${encodeURIComponent(entryId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision }),
    });
    return res.ok;
  },

  async fetchPromotions(): Promise<PromotionRequest[]> {
    const res = await authFetch('/api/team/promotions', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.requests) ? data.requests : [];
  },

  async submitPromotionRequest(payload: {
    memberId: string;
    targetDepartmentId?: string | null;
    targetPositionId: string;
    justification: string;
  }): Promise<{ success: boolean; request?: PromotionRequest; error?: string }> {
    const res = await authFetch('/api/team/promotions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true, request: data.request }
      : { success: false, error: data.error || 'PROMOTION_FAILED' };
  },

  async reviewPromotion(
    requestId: string,
    decision: 'approve' | 'reject',
    reviewNote?: string
  ): Promise<{ success: boolean; error?: string }> {
    const res = await authFetch(`/api/admin/promotions/${encodeURIComponent(requestId)}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, reviewNote }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true }
      : { success: false, error: data.error || 'REVIEW_FAILED' };
  },

  async fetchAuditLogs(limit = 100): Promise<AuditLogEntry[]> {
    const res = await authFetch(`/api/admin/audit-logs?limit=${limit}`, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.logs) ? data.logs : [];
  },
};
