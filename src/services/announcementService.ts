import { collection, onSnapshot } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { securityService } from './securityService';
import { AnnouncementPriority, OrganizerAnnouncement } from '../types';

const ANNOUNCEMENTS_COL = collection(db, 'announcements');
const LOCAL_ANNOUNCEMENTS_KEY = 'techvibe_announcements_cache_v1';

async function getAdminHeaders(): Promise<Record<string, string>> {
  const adminToken = await securityService.getAdminAuthToken();
  if (!adminToken) {
    throw new Error('UNAUTHORIZED_ADMIN');
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-admin-token': adminToken,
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

function readCachedAnnouncements(): OrganizerAnnouncement[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_ANNOUNCEMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCachedAnnouncements(items: OrganizerAnnouncement[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_ANNOUNCEMENTS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function mapAnnouncementDoc(id: string, data: Record<string, any>): OrganizerAnnouncement {
  const priority: AnnouncementPriority =
    data.priority === 'urgent' || data.priority === 'important' || data.priority === 'normal'
      ? data.priority
      : 'normal';

  return {
    id: String(data.id || id),
    titleAr: String(data.titleAr || ''),
    titleEn: String(data.titleEn || ''),
    messageAr: String(data.messageAr || ''),
    messageEn: String(data.messageEn || ''),
    priority,
    targetGroup: String(data.targetGroup || 'ALL'),
    enabled: data.enabled !== false,
    createdAt: String(data.createdAt || ''),
    expiresAt: data.expiresAt ? String(data.expiresAt) : null,
    createdBy: data.createdBy ? String(data.createdBy) : 'Admin',
  };
}

class AnnouncementService {
  private cache: OrganizerAnnouncement[] = readCachedAnnouncements();

  public getCachedAnnouncements(): OrganizerAnnouncement[] {
    return this.cache;
  }

  public subscribeToAnnouncements(
    callback: (announcements: OrganizerAnnouncement[]) => void
  ): () => void {
    return onSnapshot(
      ANNOUNCEMENTS_COL,
      (snapshot) => {
        const items = snapshot.docs
          .map((d) => mapAnnouncementDoc(d.id, d.data()))
          .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        this.cache = items;
        writeCachedAnnouncements(items);
        callback(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, 'announcements');
        } catch (err) {
          console.warn('Announcements subscription warning:', err);
        }
        callback(this.cache);
      }
    );
  }

  public async createAnnouncement(input: {
    titleAr: string;
    titleEn: string;
    messageAr: string;
    messageEn: string;
    priority: AnnouncementPriority;
    targetGroup: string;
    expiresAt?: string | null;
  }): Promise<{ success: boolean; announcement?: OrganizerAnnouncement; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const response = await fetch('/api/admin/announcements', {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        announcement?: OrganizerAnnouncement;
        error?: string;
      };
      if (!response.ok || !payload.success || !payload.announcement) {
        return {
          success: false,
          error: response.status === 401 ? 'UNAUTHORIZED_ADMIN' : payload.error || 'CREATE_FAILED',
        };
      }
      return { success: true, announcement: payload.announcement };
    } catch (err: any) {
      return { success: false, error: err?.message || 'CREATE_FAILED' };
    }
  }

  public async toggleAnnouncement(
    id: string,
    enabled: boolean
  ): Promise<{ success: boolean; announcement?: OrganizerAnnouncement; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const response = await fetch(`/api/admin/announcements/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ enabled }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        announcement?: OrganizerAnnouncement;
        error?: string;
      };
      if (!response.ok || !payload.success) {
        return {
          success: false,
          error: response.status === 401 ? 'UNAUTHORIZED_ADMIN' : payload.error || 'UPDATE_FAILED',
        };
      }
      return { success: true, announcement: payload.announcement };
    } catch (err: any) {
      return { success: false, error: err?.message || 'UPDATE_FAILED' };
    }
  }

  public async deleteAnnouncement(
    id: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const response = await fetch(`/api/admin/announcements/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      const payload = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
      };
      if (!response.ok || !payload.success) {
        return {
          success: false,
          error: response.status === 401 ? 'UNAUTHORIZED_ADMIN' : payload.error || 'DELETE_FAILED',
        };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'DELETE_FAILED' };
    }
  }
}

export const announcementService = new AnnouncementService();
