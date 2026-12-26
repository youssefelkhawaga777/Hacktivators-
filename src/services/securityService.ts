import { InstructorProfile, TeacherAuthSession } from '../types';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';

const ADMIN_TOKEN_KEY = 'hv_admin_session_token_v2';
const ADMIN_EXP_KEY = 'hv_admin_session_exp_v2';
const TEACHER_SESSION_KEY = 'hv_teacher_session_v1';

class SecurityService {
  public async loginAdmin(
    password: string
  ): Promise<{ success: boolean; adminToken?: string; expiresAt?: number; error?: string }> {
    if (!password) return { success: false, error: 'INVALID_PASSWORD' };
    try {
      const res = await fetch('/api/auth/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success || !payload.adminToken) {
        return { success: false, error: payload.error || 'INVALID_PASSWORD' };
      }
      if (typeof window !== 'undefined') {
        localStorage.setItem(ADMIN_TOKEN_KEY, payload.adminToken);
        localStorage.setItem(ADMIN_EXP_KEY, String(payload.expiresAt || Date.now() + 12 * 3600 * 1000));
        localStorage.setItem('hackvitors_admin_auth_v2', 'true');
      }
      return {
        success: true,
        adminToken: payload.adminToken,
        expiresAt: payload.expiresAt,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'LOGIN_FAILED' };
    }
  }

  public async loginAdminWithGoogle(): Promise<{
    success: boolean;
    adminToken?: string;
    expiresAt?: number;
    error?: string;
  }> {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken(true);
      const res = await fetch('/api/auth/admin/google-login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success || !payload.adminToken) {
        await auth.signOut().catch(() => {});
        return { success: false, error: payload.error || 'UNAUTHORIZED_GOOGLE_ACCOUNT' };
      }
      if (typeof window !== 'undefined') {
        localStorage.setItem(ADMIN_TOKEN_KEY, payload.adminToken);
        localStorage.setItem(ADMIN_EXP_KEY, String(payload.expiresAt || Date.now() + 12 * 3600 * 1000));
        localStorage.setItem('hackvitors_admin_auth_v2', 'true');
      }
      return {
        success: true,
        adminToken: payload.adminToken,
        expiresAt: payload.expiresAt,
      };
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { success: false, error: 'POPUP_CANCELLED' };
      }
      return { success: false, error: err?.message || 'GOOGLE_LOGIN_FAILED' };
    }
  }

  public isGoogleAdminSignedIn(): boolean {
    return Boolean(auth.currentUser && !auth.currentUser.isAnonymous && auth.currentUser.emailVerified);
  }

  public async verifyPassword(enteredPassword: string): Promise<boolean> {
    const res = await this.loginAdmin(enteredPassword);
    return res.success;
  }

  public async changePassword(
    currentPass: string,
    newPass: string
  ): Promise<{ success: boolean; error?: string }> {
    const token = await this.getAdminAuthToken();
    if (!token) {
      return { success: false, error: 'UNAUTHORIZED_ADMIN' };
    }
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-admin-token': token,
      };
      if (auth.currentUser && !auth.currentUser.isAnonymous) {
        const idToken = await auth.currentUser.getIdToken().catch(() => '');
        if (idToken) {
          headers['Authorization'] = `Bearer ${idToken}`;
        }
      }
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers,
        body: JSON.stringify({ currentPassword: currentPass, newPassword: newPass }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'PASSWORD_CHANGE_FAILED' };
      }
      if (payload.adminToken && typeof window !== 'undefined') {
        localStorage.setItem(ADMIN_TOKEN_KEY, payload.adminToken);
        localStorage.setItem(ADMIN_EXP_KEY, String(payload.expiresAt || Date.now() + 12 * 3600 * 1000));
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'PASSWORD_CHANGE_FAILED' };
    }
  }

  public async getAdminAuthToken(): Promise<string | null> {
    if (typeof window === 'undefined') return null;
    if (localStorage.getItem('hackvitors_admin_auth_v2') !== 'true') return null;
    const token = localStorage.getItem(ADMIN_TOKEN_KEY);
    const exp = Number(localStorage.getItem(ADMIN_EXP_KEY) || '0');
    if (!token || (exp > 0 && Date.now() > exp)) {
      return null;
    }
    return token;
  }

  public syncBridgeAdminToken(adminToken: string, expiresAt?: number): void {
    if (typeof window === 'undefined' || !adminToken) return;
    localStorage.setItem(ADMIN_TOKEN_KEY, adminToken);
    localStorage.setItem(ADMIN_EXP_KEY, String(expiresAt || Date.now() + 12 * 3600 * 1000));
    localStorage.setItem('hackvitors_admin_auth_v2', 'true');
  }

  public logoutAdmin(): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    localStorage.removeItem(ADMIN_EXP_KEY);
    localStorage.removeItem('hackvitors_admin_auth_v2');
    if (auth.currentUser && !auth.currentUser.isAnonymous) {
      auth.signOut().catch(() => {});
    }
  }

  public async loginTeacher(
    identifier: string,
    passcode: string
  ): Promise<{ success: boolean; session?: TeacherAuthSession; error?: string }> {
    try {
      const res = await fetch('/api/auth/teacher/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, passcode }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success || !payload.teacherToken || !payload.instructor) {
        return { success: false, error: payload.error || 'INVALID_TEACHER_CREDENTIALS' };
      }
      const session: TeacherAuthSession = {
        token: payload.teacherToken,
        instructor: payload.instructor as InstructorProfile,
        expiresAt: Number(payload.expiresAt || Date.now() + 12 * 3600 * 1000),
      };
      if (typeof window !== 'undefined') {
        localStorage.setItem(TEACHER_SESSION_KEY, JSON.stringify(session));
      }
      return { success: true, session };
    } catch (err: any) {
      return { success: false, error: err?.message || 'TEACHER_LOGIN_FAILED' };
    }
  }

  public getTeacherSession(): TeacherAuthSession | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(TEACHER_SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as TeacherAuthSession;
      if (!parsed.token || (parsed.expiresAt && Date.now() > parsed.expiresAt)) {
        localStorage.removeItem(TEACHER_SESSION_KEY);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  public getTeacherAuthToken(): string | null {
    return this.getTeacherSession()?.token || null;
  }

  public logoutTeacher(): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(TEACHER_SESSION_KEY);
  }
}

export const securityService = new SecurityService();
