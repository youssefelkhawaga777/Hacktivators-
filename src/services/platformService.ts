import {
  AcademyCourse,
  AcademyEnrollment,
  AcademyNotification,
  AcademySession,
  CanonicalGradeInfo,
  EducationalVideo,
  EventApplication,
  GalleryEvent,
  PlatformConfig,
  PlatformEvent,
  PlatformEventStatus,
  PlatformStateResponse,
  TeamApplication,
  TeamMember,
} from '../types';
import { securityService } from './securityService';
import { auth } from '../lib/firebase';

async function getAdminAuthHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const adminToken = await securityService.getAdminAuthToken();
  if (!adminToken) {
    throw new Error('UNAUTHORIZED_ADMIN');
  }
  const headers: Record<string, string> = {
    'x-admin-token': adminToken,
    ...extra,
  };
  try {
    if (auth.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) headers['Authorization'] = `Bearer ${idToken}`;
    }
  } catch {
    // optional bearer token
  }
  return headers;
}

const ACADEMY_SESSION_STORAGE_KEY = 'hacktivators_academy_session_v1';

export interface StoredAcademyPortalSession {
  enrollmentCode: string;
  accessToken: string;
  phone?: string;
}

export function saveAcademyPortalSession(sess: StoredAcademyPortalSession): void {
  try {
    localStorage.setItem(ACADEMY_SESSION_STORAGE_KEY, JSON.stringify(sess));
  } catch {
    // ignore storage quota errors
  }
}

export function loadAcademyPortalSession(): StoredAcademyPortalSession | null {
  try {
    const raw = localStorage.getItem(ACADEMY_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.accessToken) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function clearAcademyPortalSession(): void {
  try {
    localStorage.removeItem(ACADEMY_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export const platformService = {
  // Public Platform State & Identity
  async fetchPlatformState(): Promise<PlatformStateResponse | null> {
    try {
      const res = await fetch('/api/platform/state', { cache: 'no-store' });
      if (!res.ok) return null;
      return (await res.json()) as PlatformStateResponse;
    } catch {
      return null;
    }
  },

  async fetchAdminPlatformSettings(): Promise<{ config: PlatformConfig; timezone: string } | null> {
    const res = await fetch('/api/admin/platform/settings', {
      headers: await getAdminAuthHeaders(),
    });
    if (!res.ok) return null;
    return res.json();
  },

  async saveAdminPlatformSettings(
    payload: Partial<PlatformConfig>
  ): Promise<{ success: boolean; config?: PlatformConfig; error?: string }> {
    const res = await fetch('/api/admin/platform/settings', {
      method: 'PUT',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Failed to save platform settings.' };
    return { success: true, config: data.config };
  },

  // Team Membership Application
  async submitTeamApplication(payload: {
    fullName: string;
    phone: string;
    email?: string;
    stage?: string;
    grade?: string;
    age: number;
    roleInterest: string;
    skills?: string;
    motivation?: string;
  }): Promise<{ success: boolean; application?: TeamApplication; error?: string }> {
    const res = await fetch('/api/membership/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Submission failed.' };
    return { success: true, application: data.application };
  },

  async fetchTeamApplications(): Promise<TeamApplication[]> {
    const res = await fetch('/api/admin/membership/applications', {
      headers: await getAdminAuthHeaders(),
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.applications) ? data.applications : [];
  },

  async updateTeamApplication(
    id: string,
    payload: { status?: 'pending' | 'accepted' | 'rejected'; adminNotes?: string }
  ): Promise<{ success: boolean; application?: TeamApplication; deleted?: boolean; error?: string }> {
    const res = await fetch(`/api/admin/membership/applications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Failed to update application.' };
    return { success: true, application: data.application, deleted: Boolean(data.deleted) };
  },

  async acceptTeamApplication(
    id: string
  ): Promise<{ success: boolean; application?: TeamApplication; member?: TeamMember; error?: string }> {
    const res = await fetch(`/api/admin/membership/applications/${encodeURIComponent(id)}/accept`, {
      method: 'POST',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Failed to accept application.' };
    return { success: true, application: data.application, member: data.member };
  },

  async rejectTeamApplication(
    id: string
  ): Promise<{ success: boolean; deletedId?: string; removedMemberIds?: string[]; error?: string }> {
    const res = await fetch(`/api/admin/membership/applications/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Failed to reject application.' };
    return {
      success: true,
      deletedId: data.deletedId || id,
      removedMemberIds: Array.isArray(data.removedMemberIds) ? data.removedMemberIds : [],
    };
  },

  async setTeamApplicationInterviewed(
    id: string,
    interviewed: boolean,
    interviewerName?: string
  ): Promise<{ success: boolean; application?: TeamApplication; error?: string }> {
    const res = await fetch(`/api/admin/membership/applications/${encodeURIComponent(id)}/interview`, {
      method: 'PATCH',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ interviewed, interviewerName }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Failed to update interview status.' };
    return { success: true, application: data.application };
  },

  async scheduleTeamApplicationInterview(
    id: string,
    payload: {
      day: number;
      month: number;
      year: number;
      time: string;
      meetingUrl: string;
      interviewerName?: string | null;
      whatsappCountryCode?: string | null;
      whatsappPhone?: string | null;
    }
  ): Promise<{ success: boolean; application?: TeamApplication; error?: string }> {
    const res = await fetch(`/api/admin/membership/applications/${encodeURIComponent(id)}/schedule-interview`, {
      method: 'PUT',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.message || data?.error || 'Failed to schedule interview.' };
    return { success: true, application: data.application };
  },

  async deleteTeamApplication(id: string): Promise<boolean> {
    const res = await fetch(`/api/admin/membership/applications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: await getAdminAuthHeaders(),
    });
    return res.ok;
  },

  // Physical Events Management
  async fetchPublicEvents(): Promise<{ events: PlatformEvent[]; grades: CanonicalGradeInfo[]; serverTime: number }> {
    const res = await fetch('/api/events', { cache: 'no-store' });
    if (!res.ok) return { events: [], grades: [], serverTime: Date.now() };
    return res.json();
  },

  async applyToEvent(
    eventId: string,
    payload: {
      fullName: string;
      studentPhone?: string;
      parentPhone: string;
      age: number;
      grade: string;
      classroom?: string;
      notes?: string;
    }
  ): Promise<{ success: boolean; application?: EventApplication; error?: string }> {
    const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Application failed.' };
    return { success: true, application: data.application };
  },

  async fetchAdminEvents(): Promise<{ events: PlatformEvent[]; grades: CanonicalGradeInfo[] }> {
    const res = await fetch('/api/admin/events', {
      headers: await getAdminAuthHeaders(),
    });
    if (!res.ok) return { events: [], grades: [] };
    return res.json();
  },

  async saveAdminEvent(
    payload: Partial<PlatformEvent>
  ): Promise<{ success: boolean; event?: PlatformEvent; error?: string }> {
    const res = await fetch('/api/admin/events', {
      method: 'POST',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Failed to save event.' };
    return { success: true, event: data.event };
  },

  async updateEventStatus(
    eventId: string,
    payload: { status?: PlatformEventStatus; applicationsEnabled?: boolean }
  ): Promise<{ success: boolean; event?: PlatformEvent; error?: string }> {
    const res = await fetch(`/api/admin/events/${encodeURIComponent(eventId)}/status`, {
      method: 'PATCH',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Failed to update event.' };
    return { success: true, event: data.event };
  },

  async deleteAdminEvent(eventId: string): Promise<boolean> {
    const res = await fetch(`/api/admin/events/${encodeURIComponent(eventId)}`, {
      method: 'DELETE',
      headers: await getAdminAuthHeaders(),
    });
    return res.ok;
  },

  async clearAdminEventSchedule(
    eventId: string
  ): Promise<{ success: boolean; event?: PlatformEvent; error?: string }> {
    const res = await fetch(`/api/admin/events/${encodeURIComponent(eventId)}/clear-schedule`, {
      method: 'POST',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Failed to clear event schedule.' };
    return { success: true, event: data.event };
  },

  async fetchEventApplications(eventId: string): Promise<EventApplication[]> {
    const res = await fetch(`/api/admin/events/${encodeURIComponent(eventId)}/applications`, {
      headers: await getAdminAuthHeaders(),
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.applications) ? data.applications : [];
  },

  async updateEventApplicationStatus(
    appId: string,
    status: 'pending' | 'accepted' | 'rejected'
  ): Promise<boolean> {
    const res = await fetch(`/api/admin/event-applications/${encodeURIComponent(appId)}`, {
      method: 'PATCH',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status }),
    });
    return res.ok;
  },

  // Team Members Directory
  async fetchTeamMembers(): Promise<TeamMember[]> {
    const res = await fetch('/api/team-members', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.members) ? data.members : [];
  },

  async saveTeamMember(
    payload: Partial<TeamMember>
  ): Promise<{ success: boolean; member?: TeamMember; error?: string }> {
    const res = await fetch('/api/admin/team-members', {
      method: 'POST',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Failed to save team member.' };
    return { success: true, member: data.member };
  },

  async deleteTeamMember(id: string): Promise<boolean> {
    const res = await fetch(`/api/admin/team-members/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: await getAdminAuthHeaders(),
    });
    return res.ok;
  },

  // Educational Videos
  async fetchPublicVideos(): Promise<EducationalVideo[]> {
    const res = await fetch('/api/videos', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.videos) ? data.videos : [];
  },

  async fetchAdminVideos(): Promise<EducationalVideo[]> {
    const res = await fetch('/api/admin/videos', {
      headers: await getAdminAuthHeaders(),
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.videos) ? data.videos : [];
  },

  async checkGoogleDriveVideo(url: string): Promise<{
    isDrive: boolean;
    valid: boolean;
    fileId?: string;
    embedUrl?: string;
    driveAccessStatus: 'accessible' | 'permission_required' | 'not_found' | 'unknown';
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/videos/check-drive?url=${encodeURIComponent(url)}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          isDrive: Boolean(data?.isDrive),
          valid: false,
          driveAccessStatus: data?.driveAccessStatus || 'not_found',
          error: data?.error || 'INVALID_URL',
        };
      }
      return {
        isDrive: Boolean(data?.isDrive),
        valid: Boolean(data?.valid),
        fileId: data?.fileId,
        embedUrl: data?.embedUrl,
        driveAccessStatus: data?.driveAccessStatus || 'unknown',
      };
    } catch {
      return { isDrive: false, valid: false, driveAccessStatus: 'unknown', error: 'NETWORK_ERROR' };
    }
  },

  async saveVideo(
    payload: Partial<EducationalVideo> & { allowRestrictedDrive?: boolean }
  ): Promise<{
    success: boolean;
    video?: EducationalVideo;
    error?: string;
    errorCode?: string;
    driveAccessStatus?: 'accessible' | 'permission_required' | 'not_found' | 'unknown';
  }> {
    const res = await fetch('/api/admin/videos', {
      method: 'POST',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        error: data?.message || data?.error || 'Failed to save video.',
        errorCode: data?.error,
        driveAccessStatus: data?.driveAccessStatus,
      };
    }
    return { success: true, video: data.video };
  },

  async deleteVideo(id: string): Promise<boolean> {
    const res = await fetch(`/api/admin/videos/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: await getAdminAuthHeaders(),
    });
    return res.ok;
  },

  // Previous Events Gallery
  async fetchPublicGallery(): Promise<GalleryEvent[]> {
    const res = await fetch('/api/gallery', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.albums) ? data.albums : [];
  },

  async fetchAdminGallery(): Promise<GalleryEvent[]> {
    const res = await fetch('/api/admin/gallery', {
      headers: await getAdminAuthHeaders(),
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.albums) ? data.albums : [];
  },

  async saveGalleryAlbum(
    payload: Partial<GalleryEvent>
  ): Promise<{ success: boolean; album?: GalleryEvent; error?: string }> {
    const res = await fetch('/api/admin/gallery', {
      method: 'POST',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Failed to save gallery album.' };
    return { success: true, album: data.album };
  },

  async deleteGalleryAlbum(id: string): Promise<boolean> {
    const res = await fetch(`/api/admin/gallery/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: await getAdminAuthHeaders(),
    });
    return res.ok;
  },

  // TEKVORY Academy (Isolated)
  async fetchAcademyCourses(): Promise<{
    academy: { active: boolean; nameAr: string; nameEn: string; logoUrl: string | null };
    courses: AcademyCourse[];
  }> {
    const res = await fetch('/api/academy/courses', { cache: 'no-store' });
    if (!res.ok) {
      return {
        academy: { active: false, nameAr: 'TEKVORY', nameEn: 'TEKVORY', logoUrl: null },
        courses: [],
      };
    }
    return res.json();
  },

  async enrollInAcademyCourse(payload: {
    courseId: string;
    fullName: string;
    phone: string;
    parentPhone?: string;
    stage?: string;
    grade?: string;
    age: number;
  }): Promise<{ success: boolean; enrollment?: AcademyEnrollment; error?: string }> {
    const res = await fetch('/api/academy/enroll', {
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

  async fetchAcademyMyPortal(creds: {
    enrollmentCode?: string;
    accessToken: string;
    phone?: string;
  }): Promise<{
    success: boolean;
    enrollments: AcademyEnrollment[];
    courses: AcademyCourse[];
    sessions: AcademySession[];
    notifications: AcademyNotification[];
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
        sessions: [],
        notifications: [],
        error: data?.error || 'Authentication failed.',
      };
    }
    return {
      success: true,
      enrollments: data.enrollments || [],
      courses: data.courses || [],
      sessions: data.sessions || [],
      notifications: data.notifications || [],
    };
  },

  async fetchAdminAcademyOverview(): Promise<{
    settings: Partial<PlatformConfig>;
    courses: AcademyCourse[];
    enrollments: AcademyEnrollment[];
    sessions: AcademySession[];
    notifications: AcademyNotification[];
  } | null> {
    const res = await fetch('/api/admin/academy/overview', {
      headers: await getAdminAuthHeaders(),
    });
    if (!res.ok) return null;
    return res.json();
  },

  async saveAcademyCourse(
    payload: Partial<AcademyCourse>
  ): Promise<{ success: boolean; course?: AcademyCourse; error?: string }> {
    const res = await fetch('/api/admin/academy/courses', {
      method: 'POST',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Failed to save course.' };
    return { success: true, course: data.course };
  },

  async deleteAcademyCourse(id: string): Promise<boolean> {
    const res = await fetch(`/api/admin/academy/courses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: await getAdminAuthHeaders(),
    });
    return res.ok;
  },

  async updateAcademyEnrollmentStatus(id: string, status: 'active' | 'pending' | 'removed'): Promise<boolean> {
    const res = await fetch(`/api/admin/academy/enrollments/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status }),
    });
    return res.ok;
  },

  async deleteAcademyEnrollment(id: string): Promise<boolean> {
    const res = await fetch(`/api/admin/academy/enrollments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: await getAdminAuthHeaders(),
    });
    return res.ok;
  },

  async saveAcademySession(
    payload: Partial<AcademySession> & { sendNotification?: boolean }
  ): Promise<{ success: boolean; session?: AcademySession; notification?: AcademyNotification; error?: string }> {
    const res = await fetch('/api/admin/academy/sessions', {
      method: 'POST',
      headers: await getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Failed to save session.' };
    return { success: true, session: data.session, notification: data.notification };
  },

  async deleteAcademySession(id: string): Promise<boolean> {
    const res = await fetch(`/api/admin/academy/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: await getAdminAuthHeaders(),
    });
    return res.ok;
  },
};
