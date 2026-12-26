import {
  collection,
  onSnapshot,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { securityService } from './securityService';
import {
  GroupColorTheme,
  ScheduleEntry,
  SubjectIconType,
  SubjectItem,
} from '../types';
import { pickColorForIndex } from '../utils/groupTheme';

const SUBJECTS_COLLECTION = 'subjects';
const LOCAL_SUBJECTS_KEY = 'hacktivators_subjects_v1';

const INITIAL_SUBJECTS: SubjectItem[] = [
  {
    id: 'subj_digital_safety',
    name: 'التوعية بالأمان الرقمي',
    nameEn: 'Digital Safety Awareness',
    description: 'كن آمناً في عالم الإنترنت.',
    descriptionEn: 'Stay safe in the online world.',
    color: 'cyan',
    icon: 'layers',
    order: 0,
  },
  {
    id: 'subj_ai_risks',
    name: 'خطر التكنولوجيا والذكاء الاصطناعي',
    nameEn: 'Technology & AI Risks',
    description: 'افهم التحديات وكن مستعداً.',
    descriptionEn: 'Understand the challenges and be prepared.',
    color: 'rose',
    icon: 'cpu',
    order: 1,
  },
  {
    id: 'subj_presentation',
    name: 'مهارات العروض التقديمية',
    nameEn: 'Presentation Skills',
    description: 'قدم أفكارك بثقة.',
    descriptionEn: 'Present your ideas with confidence.',
    color: 'amber',
    icon: 'sparkles',
    order: 2,
  },
  {
    id: 'subj_pc_components',
    name: 'مكونات الكمبيوتر (داخل الكمبيوتر)',
    nameEn: 'Computer Components (Inside the PC)',
    description: 'اكتشف عالم الكمبيوتر من الداخل.',
    descriptionEn: 'Discover the world inside the computer.',
    color: 'emerald',
    icon: 'terminal',
    order: 3,
  },
];

export interface ScheduleConflictInfo {
  sessionId: string;
  groupId: string;
  subject: string;
  day: string;
  startTime: string;
  endTime: string;
}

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

class SubjectService {
  private subjectsCache: SubjectItem[] = INITIAL_SUBJECTS;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(LOCAL_SUBJECTS_KEY);
        if (raw !== null) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.subjectsCache = parsed;
          }
        }
      } catch {
        // ignore cache parse errors
      }
    }
  }

  private saveCache(list: SubjectItem[]) {
    this.subjectsCache = list;
    if (typeof window !== 'undefined') {
      localStorage.setItem(LOCAL_SUBJECTS_KEY, JSON.stringify(list));
    }
  }

  public getCachedSubjects(): SubjectItem[] {
    return this.subjectsCache;
  }

  public subscribeToSubjects(callback: (subjects: SubjectItem[]) => void): () => void {
    const unsubscribe = onSnapshot(
      collection(db, SUBJECTS_COLLECTION),
      (snapshot) => {
        const list: SubjectItem[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          list.push({
            id: d.id || docSnap.id,
            name: d.name || '',
            nameEn: d.nameEn || '',
            description: d.description || '',
            descriptionEn: d.descriptionEn || '',
            instructor: d.instructor || '',
            lab: d.lab || '',
            skills: Array.isArray(d.skills) ? d.skills : [],
            tools: Array.isArray(d.tools) ? d.tools : [],
            color: d.color || pickColorForIndex(d.order || 0),
            icon: d.icon || 'book',
            order: typeof d.order === 'number' ? d.order : 0,
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
          });
        });

        list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
        this.saveCache(list);
        callback(list);
      },
      () => {
        callback(this.subjectsCache);
      }
    );

    return unsubscribe;
  }

  public async saveSubject(input: {
    id?: string;
    name: string;
    nameEn?: string;
    description: string;
    descriptionEn?: string;
    instructor?: string;
    lab?: string;
    skills?: string[];
    tools?: string[];
    color?: GroupColorTheme;
    icon?: SubjectIconType;
    order?: number;
  }): Promise<{ success: boolean; subject?: SubjectItem; error?: string }> {
    if (!input.name.trim()) {
      return { success: false, error: 'Subject name is required.' };
    }

    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/subjects', {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Failed to save subject.' };
      }
      return { success: true, subject: data.subject };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save subject.' };
    }
  }

  public async deleteSubject(subjectId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/subjects/${encodeURIComponent(subjectId)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Failed to delete subject.' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to delete subject.' };
    }
  }

  public async reorderSubjects(orderedList: SubjectItem[]): Promise<{ success: boolean; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/subjects/reorder', {
        method: 'POST',
        headers,
        body: JSON.stringify({ subjects: orderedList }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Failed to reorder subjects.' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to reorder subjects.' };
    }
  }

  public async removeAllSubjects(): Promise<{ success: boolean; deletedCount: number; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const prevLen = this.subjectsCache.length;
      const res = await fetch('/api/admin/subjects/all', {
        method: 'DELETE',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, deletedCount: 0, error: data.error || 'Failed to remove subjects.' };
      }
      this.saveCache([]);
      return { success: true, deletedCount: prevLen };
    } catch (err: any) {
      return { success: false, deletedCount: 0, error: err?.message || 'Failed to remove subjects.' };
    }
  }

  public async replaceAllSubjects(
    newItems: Array<{
      name: string;
      nameEn?: string;
      description: string;
      descriptionEn?: string;
      instructor?: string;
      lab?: string;
      skills?: string[];
      tools?: string[];
      color?: GroupColorTheme;
      icon?: SubjectIconType;
    }>
  ): Promise<{ success: boolean; savedCount: number; error?: string }> {
    const valid = newItems.filter((item) => item.name.trim().length > 0);
    if (valid.length === 0) {
      return { success: false, savedCount: 0, error: 'Please provide at least one subject.' };
    }

    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/subjects/replace', {
        method: 'POST',
        headers,
        body: JSON.stringify({ subjects: valid }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, savedCount: 0, error: data.error || 'Failed to replace subjects.' };
      }
      return { success: true, savedCount: valid.length };
    } catch (err: any) {
      return { success: false, savedCount: 0, error: err?.message || 'Failed to replace subjects.' };
    }
  }

  public findScheduleConflicts(
    subjectsToRemove: SubjectItem[],
    sessions: ScheduleEntry[]
  ): ScheduleConflictInfo[] {
    if (subjectsToRemove.length === 0 || sessions.length === 0) return [];

    const needles = subjectsToRemove
      .flatMap((s) => [s.name, s.nameEn || ''])
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t.length >= 2);

    if (needles.length === 0) return [];

    const conflicts: ScheduleConflictInfo[] = [];
    for (const sess of sessions) {
      if (sess.isBreak) continue;
      const hay = sess.subject.trim().toLowerCase();
      if (!hay) continue;
      const matched = needles.some(
        (needle) => hay === needle || hay.includes(needle) || needle.includes(hay)
      );
      if (matched) {
        conflicts.push({
          sessionId: sess.id,
          groupId: sess.groupId,
          subject: sess.subject,
          day: sess.day,
          startTime: sess.startTime,
          endTime: sess.endTime,
        });
      }
    }
    return conflicts;
  }
}

export const subjectService = new SubjectService();
