import {
  AttendanceStatus,
  EducationalStage,
  ExcelImportRowInput,
  ExcelImportSummary,
  GroupType,
  Student,
} from '../types';
import { auth, db } from '../lib/firebase';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { securityService } from './securityService';
import { normalizeClassroom } from '../utils/classNormalizer';
import {
  normalizeE164Phone,
  isValidE164Phone,
} from '../utils/phoneUtils';

const STORAGE_KEY_CURRENT_STUDENT = 'hackvitors_current_student_id';
const STORAGE_KEY_CURRENT_STUDENT_TOKEN = 'hv_current_student_token_v2';
const STORAGE_KEY_ADMIN_AUTH = 'hackvitors_admin_auth_v2';

export function cleanEgyptianPhone(phone: string): string {
  return normalizeE164Phone(phone);
}

export function isValidEgyptianPhone(phone: string): boolean {
  return isValidE164Phone(phone);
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

class StorageService {
  private adminStudentsMemory: Student[] = [];
  private adminSubscribers: Set<(students: Student[]) => void> = new Set();
  private cachedRegistrationOpen: boolean = true;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        // Clear legacy unauthenticated PII cache if present
        localStorage.removeItem('hackvitors_students_cache_v2');
        const savedReg = localStorage.getItem('hacktivators_registration_open');
        if (savedReg !== null) {
          this.cachedRegistrationOpen = savedReg === 'true';
        }
      } catch {
        // ignore storage restrictions
      }
    }
  }

  private emitAdminStudents(list: Student[]) {
    this.adminStudentsMemory = list;
    this.adminSubscribers.forEach((cb) => {
      try {
        cb(list);
      } catch {
        // ignore callback error
      }
    });
  }

  public getCachedStudents(): Student[] {
    return this.isAdminAuthenticated() ? this.adminStudentsMemory : [];
  }

  public getCurrentStudentId(): string | null {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(STORAGE_KEY_CURRENT_STUDENT);
    }
    return null;
  }

  public getCurrentStudentToken(): string | null {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(STORAGE_KEY_CURRENT_STUDENT_TOKEN);
    }
    return null;
  }

  public setCurrentStudentId(id: string | null): void {
    if (typeof window !== 'undefined') {
      if (id) {
        localStorage.setItem(STORAGE_KEY_CURRENT_STUDENT, id);
      } else {
        localStorage.removeItem(STORAGE_KEY_CURRENT_STUDENT);
        localStorage.removeItem(STORAGE_KEY_CURRENT_STUDENT_TOKEN);
      }
    }
  }

  public setCurrentStudentSession(student: Student | null): void {
    if (typeof window === 'undefined') return;
    if (student && student.id && student.token) {
      localStorage.setItem(STORAGE_KEY_CURRENT_STUDENT, student.id);
      localStorage.setItem(STORAGE_KEY_CURRENT_STUDENT_TOKEN, student.token);
    } else {
      localStorage.removeItem(STORAGE_KEY_CURRENT_STUDENT);
      localStorage.removeItem(STORAGE_KEY_CURRENT_STUDENT_TOKEN);
    }
  }

  public async fetchLiveStudentProfile(
    studentId: string,
    studentToken?: string | null
  ): Promise<Student | null> {
    const cleanId = (studentId || '').trim();
    const cleanToken = (studentToken ?? this.getCurrentStudentToken() ?? '').trim();
    if (!cleanId || !cleanToken) return null;

    try {
      const res = await fetch(
        `/api/student/profile?id=${encodeURIComponent(cleanId)}&token=${encodeURIComponent(cleanToken)}&_ts=${Date.now()}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return null;
      const payload = await res.json().catch(() => ({}));
      return (payload.student as Student) || null;
    } catch {
      return null;
    }
  }

  /**
   * Real-time Student Synchronization:
   * Streams live Firestore updates via SSE (/api/student/stream) and revalidates
   * on focus / visibilitychange so admin group changes apply immediately.
   */
  public subscribeToStudentUpdates(
    studentId: string,
    studentToken: string,
    callback: (student: Student) => void
  ): () => void {
    if (!studentId || !studentToken || typeof window === 'undefined') {
      return () => {};
    }

    let closed = false;
    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const revalidateNow = async () => {
      if (closed) return;
      const fresh = await this.fetchLiveStudentProfile(studentId, studentToken);
      if (!closed && fresh) {
        callback(fresh);
      }
    };

    const connectSse = () => {
      if (closed) return;
      if (es) {
        es.close();
        es = null;
      }
      try {
        es = new EventSource(
          `/api/student/stream?id=${encodeURIComponent(studentId)}&token=${encodeURIComponent(studentToken)}`
        );
        const handlePayload = (ev: MessageEvent) => {
          try {
            const parsed = JSON.parse(ev.data);
            if (parsed?.student && !closed) {
              callback(parsed.student as Student);
            }
          } catch {
            // ignore malformed event
          }
        };
        es.addEventListener('connected', handlePayload);
        es.addEventListener('student_updated', handlePayload);
        es.onerror = () => {
          if (es) {
            es.close();
            es = null;
          }
          if (!closed) {
            reconnectTimer = setTimeout(connectSse, 4000);
          }
        };
      } catch {
        // fallback polling if EventSource blocked
      }
    };

    void revalidateNow();
    connectSse();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void revalidateNow();
      }
    };
    const onFocus = () => {
      void revalidateNow();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    const backupPoll = setInterval(() => {
      if (!es || es.readyState === EventSource.CLOSED) {
        void revalidateNow();
      }
    }, 10000);

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(backupPoll);
      if (es) es.close();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }

  public async refreshAdminStudents(): Promise<Student[]> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/students?_ts=${Date.now()}`, {
        headers,
        cache: 'no-store',
      });
      if (res.status === 401) {
        securityService.logoutAdmin();
        this.adminStudentsMemory = [];
        return [];
      }
      if (!res.ok) return this.adminStudentsMemory;
      const payload = await res.json().catch(() => ({}));
      if (Array.isArray(payload.students)) {
        this.emitAdminStudents(payload.students as Student[]);
        return payload.students as Student[];
      }
    } catch {
      // ignore if not logged in as admin
    }
    return this.adminStudentsMemory;
  }

  public subscribeToStudents(callback: (students: Student[]) => void): () => void {
    this.adminSubscribers.add(callback);
    if (this.adminStudentsMemory.length > 0) {
      callback(this.adminStudentsMemory);
    }

    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      await this.refreshAdminStudents();
    };
    void poll();

    const timer = setInterval(() => {
      void poll();
    }, 6000);

    const onFocus = () => {
      void poll();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onFocus);
    }

    return () => {
      cancelled = true;
      this.adminSubscribers.delete(callback);
      clearInterval(timer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', onFocus);
      }
    };
  }

  public subscribeToRegistrationStatus(callback: (isOpen: boolean) => void): () => void {
    const configDocRef = doc(db, 'adminSettings', 'eventConfig');
    const unsubscribe = onSnapshot(
      configDocRef,
      (snapshot) => {
        let isOpen = true;
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (typeof data.registrationOpen === 'boolean') {
            isOpen = data.registrationOpen;
          }
          if (isOpen && data.registrationDeadline) {
            const deadlineMs = Date.parse(String(data.registrationDeadline));
            if (Number.isFinite(deadlineMs) && Date.now() > deadlineMs) {
              isOpen = false;
            }
          }
        }
        this.cachedRegistrationOpen = isOpen;
        if (typeof window !== 'undefined') {
          localStorage.setItem('hacktivators_registration_open', String(isOpen));
        }
        callback(isOpen);
      },
      () => {
        callback(this.cachedRegistrationOpen);
      }
    );

    return unsubscribe;
  }

  public async getRegistrationStatus(): Promise<boolean> {
    try {
      const snap = await getDoc(doc(db, 'adminSettings', 'eventConfig'));
      if (snap.exists()) {
        const data = snap.data();
        let effectiveOpen = typeof data.registrationOpen === 'boolean' ? data.registrationOpen : true;
        if (effectiveOpen && data.registrationDeadline) {
          const deadlineMs = Date.parse(String(data.registrationDeadline));
          if (Number.isFinite(deadlineMs) && Date.now() > deadlineMs) {
            effectiveOpen = false;
          }
        }
        this.cachedRegistrationOpen = effectiveOpen;
        if (typeof window !== 'undefined') {
          localStorage.setItem('hacktivators_registration_open', String(effectiveOpen));
        }
        return effectiveOpen;
      }
    } catch {
      // fallback
    }
    return this.cachedRegistrationOpen;
  }

  public async toggleRegistrationStatus(isOpen: boolean): Promise<{ success: boolean; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/registration-config', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ registrationOpen: isOpen }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'Failed to update registration status.' };
      }

      this.cachedRegistrationOpen = isOpen;
      if (typeof window !== 'undefined') {
        localStorage.setItem('hacktivators_registration_open', String(isOpen));
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update registration status in database' };
    }
  }

  public async getStudentById(id: string): Promise<Student | null> {
    const cleanId = id.trim();
    if (!cleanId) return null;

    const currentId = this.getCurrentStudentId();
    const currentToken = this.getCurrentStudentToken();
    if (currentId === cleanId && currentToken) {
      const live = await this.fetchLiveStudentProfile(cleanId, currentToken);
      if (live) return live;
    }

    if (this.isAdminAuthenticated()) {
      const cached = this.adminStudentsMemory.find((s) => s.id.toLowerCase() === cleanId.toLowerCase());
      if (cached) return cached;
      const list = await this.refreshAdminStudents();
      return list.find((s) => s.id.toLowerCase() === cleanId.toLowerCase()) || null;
    }
    return null;
  }

  public async findStudent(queryText: string): Promise<Student | null> {
    const clean = (queryText || '').trim();
    if (!clean) return null;

    try {
      const res = await fetch('/api/students/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: clean }),
      });
      if (!res.ok) return null;
      const payload = await res.json().catch(() => ({}));
      if (payload.found && payload.student) {
        return payload.student as Student;
      }
      return null;
    } catch {
      return null;
    }
  }

  public async registerStudent(
    data: {
      fullName: string;
      studentPhone?: string;
      parentPhone: string;
      stage: EducationalStage;
      classroom: string;
    },
    options?: {
      isAdmin?: boolean;
    }
  ): Promise<{ success: boolean; student?: Student; error?: string; groupInviteLink?: string }> {
    const isAdminAction = Boolean(options?.isAdmin);
    const fullName = (data.fullName || '').trim();
    const classroom = (data.classroom || '').trim();
    const rawStudentPhone = (data.studentPhone || '').trim();
    const rawParentPhone = (data.parentPhone || '').trim();

    if (!fullName || fullName.length < 2) {
      return { success: false, error: 'INVALID_NAME' };
    }

    const normalizedStudent = rawStudentPhone ? normalizeE164Phone(rawStudentPhone) : '';
    if (rawStudentPhone && !isValidE164Phone(normalizedStudent)) {
      return { success: false, error: 'INVALID_STUDENT_PHONE' };
    }

    const normalizedParent = normalizeE164Phone(rawParentPhone);
    if (!rawParentPhone || !isValidE164Phone(normalizedParent)) {
      return { success: false, error: 'INVALID_PARENT_PHONE' };
    }

    if (normalizedStudent && normalizedStudent === normalizedParent) {
      return { success: false, error: 'SAME_PHONE' };
    }

    if (!data.stage || !['primary', 'preparatory', 'secondary'].includes(data.stage)) {
      return { success: false, error: 'INVALID_STAGE' };
    }
    if (!classroom) {
      return { success: false, error: 'INVALID_CLASSROOM' };
    }

    try {
      const endpoint = isAdminAction ? '/api/admin/students/register' : '/api/students/register';
      const headers = isAdminAction
        ? await getAdminHeaders()
        : { 'Content-Type': 'application/json' };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          fullName,
          studentPhone: normalizedStudent,
          parentPhone: normalizedParent,
          stage: data.stage,
          classroom,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success || !payload.student) {
        return {
          success: false,
          error: payload.error || 'REGISTRATION_FAILED',
          student: payload.student,
        };
      }

      const createdStudent = payload.student as Student;
      if (isAdminAction) {
        this.emitAdminStudents([createdStudent, ...this.adminStudentsMemory]);
      } else {
        this.setCurrentStudentSession(createdStudent);
      }

      return {
        success: true,
        student: createdStudent,
        groupInviteLink: typeof payload.groupInviteLink === 'string' ? payload.groupInviteLink : undefined,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Registration failed.',
      };
    }
  }

  public async bulkImportStudents(
    students: ExcelImportRowInput[]
  ): Promise<{ success: boolean; summary?: ExcelImportSummary; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/students/bulk-import', {
        method: 'POST',
        headers,
        body: JSON.stringify({ students }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return {
          success: false,
          error: payload.error || 'BULK_IMPORT_FAILED',
        };
      }

      const imported = Array.isArray(payload.importedStudents)
        ? (payload.importedStudents as Student[])
        : [];
      if (imported.length > 0) {
        await this.refreshAdminStudents();
      }

      return {
        success: true,
        summary: {
          importedCount: Number(payload.importedCount || 0),
          skippedDuplicates: Array.isArray(payload.skippedDuplicates) ? payload.skippedDuplicates : [],
          invalidRows: Array.isArray(payload.invalidRows) ? payload.invalidRows : [],
          importedStudents: imported,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'BULK_IMPORT_FAILED',
      };
    }
  }

  public async updateAttendance(
    studentId: string,
    status: AttendanceStatus,
    recordedBy: string = 'Admin'
  ): Promise<{ success: boolean; student?: Student; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/students/${encodeURIComponent(studentId)}/attendance`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ status, recordedBy }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'Failed to update attendance.' };
      }

      const updatedStudent = payload.student as Student | undefined;
      if (updatedStudent) {
        const nextList = this.adminStudentsMemory.map((s) =>
          s.id === studentId ? updatedStudent : s
        );
        this.emitAdminStudents(nextList);
      }
      return { success: true, student: updatedStudent };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update attendance in database.' };
    }
  }

  public async updateStudent(
    studentId: string,
    updates: {
      fullName?: string;
      studentPhone?: string;
      parentPhone?: string;
      stage?: EducationalStage;
      classroom?: string;
      group?: GroupType;
      attendanceStatus?: AttendanceStatus;
    }
  ): Promise<{ success: boolean; student?: Student; error?: string }> {
    const cleanId = studentId.trim();
    if (!cleanId) return { success: false, error: 'Student ID is required' };

    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/students/${encodeURIComponent(cleanId)}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(updates),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'Failed to update student.' };
      }

      const updatedStudent = payload.student as Student;
      const idx = this.adminStudentsMemory.findIndex((s) => s.id === cleanId);
      if (idx !== -1) {
        const next = [...this.adminStudentsMemory];
        next[idx] = updatedStudent;
        this.emitAdminStudents(next);
      }
      return { success: true, student: updatedStudent };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update student in database.' };
    }
  }

  public async deleteStudent(studentId: string): Promise<{ success: boolean; error?: string }> {
    const cleanId = studentId.trim();
    if (!cleanId) return { success: false, error: 'Student ID is required' };

    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/students/${encodeURIComponent(cleanId)}`, {
        method: 'DELETE',
        headers,
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'Failed to delete student.' };
      }

      this.emitAdminStudents(this.adminStudentsMemory.filter((s) => s.id !== cleanId));
      if (this.getCurrentStudentId() === cleanId) {
        this.setCurrentStudentSession(null);
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to delete student from database.' };
    }
  }

  public isAdminAuthenticated(): boolean {
    if (typeof window === 'undefined') return false;
    if (localStorage.getItem(STORAGE_KEY_ADMIN_AUTH) !== 'true') return false;
    const token = localStorage.getItem('hv_admin_session_token_v2');
    const exp = Number(localStorage.getItem('hv_admin_session_exp_v2') || '0');
    if (!token || (exp > 0 && Date.now() > exp)) {
      securityService.logoutAdmin();
      this.adminStudentsMemory = [];
      return false;
    }
    return true;
  }

  public async setAdminAuthenticated(authStatus: boolean): Promise<void> {
    if (typeof window === 'undefined') return;
    if (authStatus) {
      localStorage.setItem(STORAGE_KEY_ADMIN_AUTH, 'true');
    } else {
      securityService.logoutAdmin();
      this.adminStudentsMemory = [];
    }
  }

  public async ensureAdminSession(): Promise<boolean> {
    const token = await securityService.getAdminAuthToken();
    if (!token) {
      securityService.logoutAdmin();
      this.adminStudentsMemory = [];
      return false;
    }
    try {
      const headers: Record<string, string> = { 'x-admin-token': token };
      if (auth.currentUser) {
        try {
          const idToken = await auth.currentUser.getIdToken();
          if (idToken) headers['Authorization'] = `Bearer ${idToken}`;
        } catch {
          // optional
        }
      }
      const res = await fetch(`/api/auth/session?_ts=${Date.now()}`, {
        headers,
        cache: 'no-store',
      });
      if (!res.ok) return true;
      const data = await res.json().catch(() => ({}));
      if (data.isAdmin === false) {
        securityService.logoutAdmin();
        this.adminStudentsMemory = [];
        return false;
      }
      return Boolean(data.isAdmin);
    } catch {
      return Boolean(token);
    }
  }

  public exportCSV(customList?: Student[], lang: 'ar' | 'en' = 'en'): void {
    const students = customList && customList.length > 0 ? customList : this.adminStudentsMemory;
    if (students.length === 0) return;

    const headers =
      lang === 'ar'
        ? [
            'كود الطالب',
            'الاسم بالكامل',
            'الفصل الموحد الذكي',
            'الفصل الأصلي',
            'المرحلة الدراسية',
            'هاتف الطالب',
            'هاتف ولي الأمر',
            'المجموعة',
            'حالة الحضور',
            'توقيت تسجيل الحضور',
            'مسجل بواسطة',
            'تاريخ التسجيل',
          ]
        : [
            'Student ID',
            'Full Name',
            'Unified Class',
            'Original Class',
            'Stage',
            'Student Phone',
            'Parent Phone',
            'Group',
            'Attendance Status',
            'Attendance Timestamp',
            'Recorded By',
            'Registration Date',
          ];

    const stageMapAr: Record<string, string> = {
      primary: 'ابتدائي',
      preparatory: 'إعدادي',
      secondary: 'ثانوي',
    };
    const statusMapAr: Record<string, string> = {
      present: 'حاضر',
      absent: 'غائب',
      not_checked: 'لم يتم تسجيل الحضور',
    };

    const rows = students.map((s) => {
      const classInfo = normalizeClassroom(s.classroom);
      const locale = lang === 'ar' ? 'ar-EG' : 'en-US';
      return [
        `"${s.id}"`,
        `"${s.fullName.replace(/"/g, '""')}"`,
        `"${classInfo.standardizedClass}"`,
        `"${s.classroom.replace(/"/g, '""')}"`,
        `"${lang === 'ar' ? (stageMapAr[s.stage] || s.stage) : s.stage}"`,
        `"${s.studentPhone}"`,
        `"${s.parentPhone}"`,
        `"${lang === 'ar' ? `المجموعة ${s.group}` : `Group ${s.group}`}"`,
        `"${lang === 'ar' ? (statusMapAr[s.attendanceStatus] || s.attendanceStatus) : s.attendanceStatus}"`,
        `"${s.attendanceTimestamp ? new Date(s.attendanceTimestamp).toLocaleString(locale) : '-'}"`,
        `"${s.attendanceRecordedBy || '-'}"`,
        `"${new Date(s.registeredAt).toLocaleString(locale)}"`,
      ];
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `techvibe_students_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  public async deleteAllEventData(
    password: string,
    confirmationPhrase: string
  ): Promise<{ success: boolean; deletedCount: number; error?: string }> {
    const cleanPhrase = confirmationPhrase.trim();
    if (cleanPhrase !== 'DELETE ALL DATA' && cleanPhrase !== 'حذف جميع البيانات') {
      return { success: false, deletedCount: 0, error: 'INVALID_CONFIRMATION_PHRASE' };
    }

    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/data/reset', {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ password, confirmationPhrase: cleanPhrase }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return {
          success: false,
          deletedCount: 0,
          error: payload.error || 'DELETION_FAILED',
        };
      }

      this.emitAdminStudents([]);
      this.setCurrentStudentSession(null);
      return { success: true, deletedCount: Number(payload.deletedCount || 0) };
    } catch (err: any) {
      return { success: false, deletedCount: 0, error: err?.message || 'DELETION_FAILED' };
    }
  }
}

export const storageService = new StorageService();
