import {
  AcademyCourse,
  AcademyEnrollmentExtended,
  AcademyGroup,
  AcademyGroupProgress,
  AcademyNotification,
  AcademySession,
  PlatformConfig,
} from '../types';
import { authFetch } from './authService';
import { saveAcademyPortalSession } from './platformService';

export interface SupervisorGroupView {
  id: string;
  courseId: string;
  courseNameAr: string;
  courseNameEn: string;
  nameAr: string;
  nameEn: string;
  scheduleSummary: string;
  capacity: number | null;
  enrollmentStatus: 'open' | 'closed' | 'full';
  activeCount: number;
}

export interface SupervisorStudentRow {
  id: string;
  courseId: string;
  groupId: string;
  enrollmentCode: string;
  fullName: string;
  phone: string;
  stage?: string;
  grade?: string;
  enrolledAt?: string;
}

export const tekvoryService = {
  async fetchPublicOverview(): Promise<{
    academy: { active: boolean; nameAr: string; nameEn: string; logoUrl: string | null };
    courses: AcademyCourse[];
    groups: AcademyGroup[];
  }> {
    const res = await fetch('/api/tekvory/overview', { cache: 'no-store' });
    if (!res.ok) {
      return {
        academy: { active: false, nameAr: 'TEKVORY', nameEn: 'TEKVORY', logoUrl: null },
        courses: [],
        groups: [],
      };
    }
    return res.json();
  },

  async enroll(payload: {
    courseId: string;
    groupId?: string;
    fullName: string;
    phone: string;
    parentPhone?: string;
    stage?: string;
    grade?: string;
    age: number;
    paymentReference?: string;
    paymentReceiptDataUrl?: string | null;
  }): Promise<{
    success: boolean;
    enrollment?: AcademyEnrollmentExtended;
    error?: string;
  }> {
    const res = await fetch('/api/tekvory/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || 'Enrollment failed.', enrollment: data?.enrollment };
    }
    if (data.enrollment) {
      saveAcademyPortalSession({
        enrollmentCode: data.enrollment.enrollmentCode,
        accessToken: data.enrollment.accessToken,
        phone: data.enrollment.phone,
      });
    }
    return { success: true, enrollment: data.enrollment };
  },

  async fetchMyPortal(creds: {
    enrollmentCode?: string;
    accessToken: string;
    phone?: string;
  }): Promise<{
    success: boolean;
    enrollments: AcademyEnrollmentExtended[];
    courses: AcademyCourse[];
    unlockedGroups: Array<{
      id: string;
      courseId: string;
      nameAr: string;
      nameEn: string;
      scheduleSummary: string;
      whatsappLink: string;
    }>;
    sessions: AcademySession[];
    notifications: AcademyNotification[];
    progress: AcademyGroupProgress[];
    error?: string;
  }> {
    const res = await fetch('/api/academy/my-portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(creds),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        enrollments: [],
        courses: [],
        unlockedGroups: [],
        sessions: [],
        notifications: [],
        progress: [],
        error: data?.error || 'Authentication failed.',
      };
    }
    return {
      success: true,
      enrollments: data.enrollments || [],
      courses: data.courses || [],
      unlockedGroups: data.unlockedGroups || [],
      sessions: data.sessions || [],
      notifications: data.notifications || [],
      progress: data.progress || [],
    };
  },

  async fetchAdminOverview(): Promise<{
    settings: Partial<PlatformConfig>;
    courses: AcademyCourse[];
    groups: AcademyGroup[];
    supervisors: Array<{ id: string; username: string; displayNameAr: string; displayNameEn: string }>;
    enrollments: AcademyEnrollmentExtended[];
    sessions: Array<AcademySession & { groupId?: string | null }>;
    notifications: AcademyNotification[];
  } | null> {
    const res = await authFetch('/api/admin/academy/overview', { cache: 'no-store' });
    if (!res.ok) return null;
    return res.json();
  },

  async saveGroup(payload: Partial<AcademyGroup>): Promise<{
    success: boolean;
    group?: AcademyGroup;
    error?: string;
  }> {
    const res = await authFetch('/api/admin/tekvory/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true, group: data.group }
      : { success: false, error: data.error || 'SAVE_GROUP_FAILED' };
  },

  async deleteGroup(groupId: string): Promise<boolean> {
    const res = await authFetch(`/api/admin/tekvory/groups/${encodeURIComponent(groupId)}`, {
      method: 'DELETE',
    });
    return res.ok;
  },

  async verifyEnrollmentPayment(
    enrollmentId: string,
    decision: 'approve' | 'reject',
    rejectionReason?: string
  ): Promise<{ success: boolean; enrollment?: AcademyEnrollmentExtended; error?: string }> {
    const res = await authFetch(`/api/admin/tekvory/enrollments/${encodeURIComponent(enrollmentId)}/verify`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, rejectionReason }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true, enrollment: data.enrollment }
      : { success: false, error: data.error || 'VERIFY_FAILED' };
  },

  async saveSession(
    payload: Partial<AcademySession> & { groupId?: string | null; sendNotification?: boolean }
  ): Promise<{ success: boolean; session?: AcademySession; error?: string }> {
    const res = await authFetch('/api/admin/academy/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true, session: data.session }
      : { success: false, error: data.error || 'SAVE_SESSION_FAILED' };
  },

  // Supervisor Portal (strictly scoped to assigned groups)
  async fetchSupervisorWorkspace(): Promise<{
    authorized: boolean;
    groups: SupervisorGroupView[];
    students: SupervisorStudentRow[];
    sessions: Array<AcademySession & { groupId?: string | null }>;
    progress: AcademyGroupProgress[];
    announcements: AcademyNotification[];
  }> {
    const res = await authFetch('/api/tekvory/supervisor/groups', { cache: 'no-store' });
    if (!res.ok) {
      return {
        authorized: false,
        groups: [],
        students: [],
        sessions: [],
        progress: [],
        announcements: [],
      };
    }
    const data = await res.json().catch(() => ({}));
    return {
      authorized: true,
      groups: Array.isArray(data.groups) ? data.groups : [],
      students: Array.isArray(data.students) ? data.students : [],
      sessions: Array.isArray(data.sessions) ? data.sessions : [],
      progress: Array.isArray(data.progress) ? data.progress : [],
      announcements: Array.isArray(data.announcements) ? data.announcements : [],
    };
  },

  async saveStudentProgress(payload: {
    groupId: string;
    enrollmentId: string;
    attendancePercent: number;
    completedSessions: number;
    notes: string;
  }): Promise<{ success: boolean; progress?: AcademyGroupProgress; error?: string }> {
    const res = await authFetch('/api/tekvory/supervisor/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true, progress: data.progress }
      : { success: false, error: data.error || 'SAVE_PROGRESS_FAILED' };
  },

  async publishGroupAnnouncement(payload: {
    groupId: string;
    titleAr: string;
    titleEn: string;
    messageAr: string;
    messageEn: string;
  }): Promise<{ success: boolean; error?: string }> {
    const res = await authFetch('/api/tekvory/supervisor/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success ? { success: true } : { success: false, error: data.error || 'POST_FAILED' };
  },
};
