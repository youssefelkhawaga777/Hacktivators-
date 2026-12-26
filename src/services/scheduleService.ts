import {
  collection,
  getDocs,
  onSnapshot,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { securityService } from './securityService';
import {
  GroupColorTheme,
  ScheduleEntry,
  ScheduleGroup,
  ExtractedScheduleEntryDraft,
} from '../types';
import { pickColorForIndex } from '../utils/groupTheme';

const GROUPS_COLLECTION = 'scheduleGroups';
const SESSIONS_COLLECTION = 'scheduleSessions';

const LOCAL_GROUPS_KEY = 'hacktivators_schedule_groups_v1';
const LOCAL_SESSIONS_KEY = 'hacktivators_schedule_sessions_v1';

const DEFAULT_GROUPS: ScheduleGroup[] = [
  { id: 'A', name: 'A', color: 'amber', order: 0, description: 'المجموعة A' },
  { id: 'B', name: 'B', color: 'purple', order: 1, description: 'المجموعة B' },
  { id: 'C', name: 'C', color: 'emerald', order: 2, description: 'المجموعة C' },
  { id: 'D', name: 'D', color: 'cyan', order: 3, description: 'المجموعة D' },
];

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
    // optional
  }
  return headers;
}

class ScheduleService {
  private groupsCache: ScheduleGroup[] = DEFAULT_GROUPS;
  private sessionsCache: ScheduleEntry[] = [];

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const g = localStorage.getItem(LOCAL_GROUPS_KEY);
        if (g) {
          const parsed = JSON.parse(g);
          if (Array.isArray(parsed) && parsed.length > 0) this.groupsCache = parsed;
        }
        const s = localStorage.getItem(LOCAL_SESSIONS_KEY);
        if (s) {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed)) this.sessionsCache = parsed;
        }
      } catch {
        // ignore cache parse issues
      }
    }
  }

  private saveGroupsCache(groups: ScheduleGroup[]) {
    this.groupsCache = groups;
    if (typeof window !== 'undefined') {
      localStorage.setItem(LOCAL_GROUPS_KEY, JSON.stringify(groups));
    }
  }

  private saveSessionsCache(sessions: ScheduleEntry[]) {
    this.sessionsCache = sessions;
    if (typeof window !== 'undefined') {
      localStorage.setItem(LOCAL_SESSIONS_KEY, JSON.stringify(sessions));
    }
  }

  public getCachedGroups(): ScheduleGroup[] {
    return this.groupsCache;
  }

  public getCachedSessions(): ScheduleEntry[] {
    return this.sessionsCache;
  }

  public subscribeToGroups(callback: (groups: ScheduleGroup[]) => void): () => void {
    const unsubscribe = onSnapshot(
      collection(db, GROUPS_COLLECTION),
      (snapshot) => {
        const list: ScheduleGroup[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          list.push({
            id: d.id || docSnap.id,
            name: d.name || docSnap.id,
            color: d.color || pickColorForIndex(d.order || 0),
            order: typeof d.order === 'number' ? d.order : 0,
            description: d.description || '',
            updatedAt: d.updatedAt,
          });
        });

        if (list.length > 0) {
          list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
          this.saveGroupsCache(list);
          callback(list);
        } else {
          callback(this.groupsCache);
        }
      },
      () => {
        callback(this.groupsCache);
      }
    );

    return unsubscribe;
  }

  public subscribeToSessions(callback: (sessions: ScheduleEntry[]) => void): () => void {
    const unsubscribe = onSnapshot(
      collection(db, SESSIONS_COLLECTION),
      (snapshot) => {
        const list: ScheduleEntry[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          list.push({
            id: d.id || docSnap.id,
            groupId: d.groupId,
            subject: d.subject || '',
            instructor: d.instructor || '',
            instructorId: d.instructorId || undefined,
            instructorRole: d.instructorRole || undefined,
            day: d.day || '',
            sessionDate: d.sessionDate || undefined,
            startTime: d.startTime || '',
            endTime: d.endTime || '',
            closeTime: d.closeTime || undefined,
            notes: d.notes || '',
            isBreak: Boolean(d.isBreak),
            order: typeof d.order === 'number' ? d.order : 0,
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
          });
        });

        list.sort((a, b) => {
          if (a.day !== b.day) return a.day.localeCompare(b.day);
          if (a.startTime !== b.startTime) return a.startTime.localeCompare(b.startTime);
          return (a.order || 0) - (b.order || 0);
        });
        this.saveSessionsCache(list);
        callback(list);
      },
      () => {
        callback(this.sessionsCache);
      }
    );

    return unsubscribe;
  }

  public async getGroups(): Promise<ScheduleGroup[]> {
    try {
      const snap = await getDocs(collection(db, GROUPS_COLLECTION));
      if (!snap.empty) {
        const list: ScheduleGroup[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          list.push({
            id: d.id || docSnap.id,
            name: d.name || docSnap.id,
            color: d.color || pickColorForIndex(d.order || 0),
            order: typeof d.order === 'number' ? d.order : 0,
            description: d.description || '',
            updatedAt: d.updatedAt,
          });
        });
        list.sort((a, b) => a.order - b.order);
        this.saveGroupsCache(list);
        return list;
      }
    } catch {
      // fallback
    }
    return this.groupsCache;
  }

  public async addGroup(customName?: string, customColor?: GroupColorTheme, description?: string): Promise<ScheduleGroup> {
    const existing = await this.getGroups();
    const nextOrder = existing.length > 0 ? Math.max(...existing.map((g) => g.order)) + 1 : 1;
    const rawName = (customName || '').trim();
    const fallbackLetter = String.fromCharCode(65 + (existing.length % 26));
    const id =
      rawName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24) ||
      (existing.some((g) => g.id === fallbackLetter) ? `G${Date.now().toString(36).slice(-3)}` : fallbackLetter);
    const payload = {
      id,
      name: rawName || id,
      color: customColor || pickColorForIndex(existing.length),
      order: nextOrder,
      description: (description || '').trim(),
    };
    const headers = await getAdminHeaders();
    const res = await fetch('/api/admin/schedule/groups', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to create schedule group');
    }
    return data.group as ScheduleGroup;
  }

  public async setGroupCount(targetCount: number): Promise<{ success: boolean; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/schedule/groups/count', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ count: targetCount }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Failed to update group count' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update group count' };
    }
  }

  public async updateGroup(
    groupId: string,
    updates: Partial<Pick<ScheduleGroup, 'name' | 'color' | 'description' | 'order'>>
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const existing = await this.getGroups();
      const target = existing.find((g) => g.id === groupId);
      if (!target) return { success: false, error: 'Group not found' };
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/schedule/groups', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: groupId,
          name: (updates.name !== undefined ? updates.name : target.name).trim() || target.id,
          color: updates.color || target.color,
          order: updates.order ?? target.order,
          description: (updates.description !== undefined ? updates.description : target.description || '').trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Failed to update group' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update group' };
    }
  }

  public async deleteGroup(groupId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/schedule/groups/${encodeURIComponent(groupId)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Failed to delete group' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to delete group' };
    }
  }

  public async saveSession(
    entry: Omit<ScheduleEntry, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<{ success: boolean; entry?: ScheduleEntry; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/schedule/sessions', {
        method: 'POST',
        headers,
        body: JSON.stringify(entry),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Failed to save schedule session' };
      }
      return { success: true, entry: data.session };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save schedule session' };
    }
  }

  public async deleteSession(sessionId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/schedule/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Failed to delete schedule session' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to delete schedule session' };
    }
  }

  public async applyImportedSchedule(
    drafts: ExtractedScheduleEntryDraft[],
    mode: 'append' | 'replace'
  ): Promise<{ success: boolean; createdGroups: number; savedEntries: number; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const serverMode = mode === 'append' ? 'merge' : 'replace';
      const validEntries = drafts.filter((d) => d.subject.trim());
      const res = await fetch('/api/admin/schedule/import', {
        method: 'POST',
        headers,
        body: JSON.stringify({ entries: validEntries, mode: serverMode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return {
          success: false,
          createdGroups: 0,
          savedEntries: 0,
          error: data.error || 'Failed to apply imported schedule',
        };
      }
      return {
        success: true,
        createdGroups: data.createdGroups ?? 0,
        savedEntries: data.savedEntries ?? validEntries.length,
      };
    } catch (err: any) {
      return {
        success: false,
        createdGroups: 0,
        savedEntries: 0,
        error: err?.message || 'Failed to apply imported schedule',
      };
    }
  }
}

export const scheduleService = new ScheduleService();
