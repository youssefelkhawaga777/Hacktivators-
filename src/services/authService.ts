import { PlatformUser, PlatformUserRole, UserSessionInfo } from '../types';
import { securityService } from './securityService';

let inMemoryUserToken: string | null = null;
let inMemoryCurrentUser: PlatformUser | null = null;
let inMemorySessionId: string | null = null;
let inMemoryTrustedDevice = false;

export function getInMemoryUserToken(): string | null {
  return inMemoryUserToken;
}

export function getCachedStaffUser(): PlatformUser | null {
  return inMemoryCurrentUser;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  headers.set('x-hv-client', '1');
  if (inMemoryUserToken && !headers.has('x-user-token')) {
    headers.set('x-user-token', inMemoryUserToken);
  }
  if (!headers.has('x-admin-token')) {
    const adminToken = await securityService.getAdminAuthToken().catch(() => null);
    if (adminToken) {
      headers.set('x-admin-token', adminToken);
    }
  }
  return fetch(input, {
    ...init,
    headers,
    credentials: 'include',
  });
}

export const authService = {
  getCachedUser(): PlatformUser | null {
    return inMemoryCurrentUser;
  },

  getCurrentSessionMeta(): { sessionId: string | null; isTrustedDevice: boolean } {
    return {
      sessionId: inMemorySessionId,
      isTrustedDevice: inMemoryTrustedDevice,
    };
  },

  async restoreSession(): Promise<{
    authenticated: boolean;
    user: PlatformUser | null;
    isTrustedDevice: boolean;
  }> {
    try {
      const res = await authFetch('/api/auth/me', { cache: 'no-store' });
      if (!res.ok) {
        inMemoryCurrentUser = null;
        inMemoryUserToken = null;
        inMemorySessionId = null;
        inMemoryTrustedDevice = false;
        return { authenticated: false, user: null, isTrustedDevice: false };
      }
      const data = await res.json();
      if (data?.authenticated && data?.user && !data?.legacyAdmin) {
        inMemoryCurrentUser = data.user as PlatformUser;
        inMemorySessionId = data.sessionId || null;
        inMemoryTrustedDevice = Boolean(data.isTrustedDevice);
        if (data.adminToken) {
          securityService.syncBridgeAdminToken(data.adminToken, data.adminExpiresAt);
        }
        return {
          authenticated: true,
          user: inMemoryCurrentUser,
          isTrustedDevice: inMemoryTrustedDevice,
        };
      }
      return { authenticated: false, user: null, isTrustedDevice: false };
    } catch {
      return { authenticated: false, user: null, isTrustedDevice: false };
    }
  },

  async login(payload: {
    username: string;
    password: string;
    rememberDevice: boolean;
    deviceLabel?: string;
  }): Promise<{
    success: boolean;
    user?: PlatformUser;
    isTrustedDevice?: boolean;
    error?: string;
    retryAfterSec?: number;
  }> {
    try {
      const res = await authFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.user) {
        return {
          success: false,
          error: data?.error || 'INVALID_CREDENTIALS',
          retryAfterSec: data?.retryAfterSec,
        };
      }
      inMemoryUserToken = data.accessToken || null;
      inMemoryCurrentUser = data.user as PlatformUser;
      inMemorySessionId = data.sessionId || null;
      inMemoryTrustedDevice = Boolean(data.isTrustedDevice);

      if (data.adminToken) {
        securityService.syncBridgeAdminToken(data.adminToken, data.adminExpiresAt);
      }

      return {
        success: true,
        user: inMemoryCurrentUser,
        isTrustedDevice: inMemoryTrustedDevice,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'LOGIN_FAILED' };
    }
  },

  async logout(): Promise<void> {
    try {
      await authFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network failure on logout
    }
    inMemoryUserToken = null;
    inMemoryCurrentUser = null;
    inMemorySessionId = null;
    inMemoryTrustedDevice = false;
  },

  async logoutAllDevices(): Promise<{ success: boolean; revokedCount?: number; error?: string }> {
    const res = await authFetch('/api/auth/logout-all', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      inMemoryUserToken = null;
      inMemoryCurrentUser = null;
      inMemorySessionId = null;
      inMemoryTrustedDevice = false;
      return { success: true, revokedCount: data.revokedCount };
    }
    return { success: false, error: data.error || 'LOGOUT_ALL_FAILED' };
  },

  async listSessions(): Promise<UserSessionInfo[]> {
    const res = await authFetch('/api/auth/sessions', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.sessions) ? data.sessions : [];
  },

  async revokeSession(sessionId: string): Promise<{ success: boolean; error?: string }> {
    const res = await authFetch(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      if (sessionId === inMemorySessionId) {
        inMemoryUserToken = null;
        inMemoryCurrentUser = null;
        inMemorySessionId = null;
        inMemoryTrustedDevice = false;
      }
      return { success: true };
    }
    return { success: false, error: data.error || 'REVOKE_FAILED' };
  },

  async changeOwnPassword(
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> {
    const res = await authFetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success
      ? { success: true }
      : { success: false, error: data.error || 'PASSWORD_CHANGE_FAILED' };
  },

  // Admin User Management
  async fetchAdminUsers(): Promise<PlatformUser[]> {
    const res = await authFetch('/api/admin/users', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.users) ? data.users : [];
  },

  async createAdminUser(payload: {
    displayNameAr: string;
    displayNameEn: string;
    username?: string;
    email?: string;
    phone?: string;
    role: PlatformUserRole;
    departmentIds?: string[];
    tekvoryGroupIds?: string[];
    teamMemberId?: string | null;
  }): Promise<{
    success: boolean;
    user?: PlatformUser;
    temporaryPassword?: string;
    error?: string;
  }> {
    const res = await authFetch('/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      return { success: false, error: data.error || 'CREATE_USER_FAILED' };
    }
    return {
      success: true,
      user: data.user,
      temporaryPassword: data.temporaryPassword,
    };
  },

  async updateAdminUser(
    id: string,
    payload: Partial<{
      username: string;
      displayNameAr: string;
      displayNameEn: string;
      email: string;
      phone: string;
      role: PlatformUserRole;
      status: 'active' | 'disabled';
      departmentIds: string[];
      tekvoryGroupIds: string[];
      teamMemberId: string | null;
    }>
  ): Promise<{ success: boolean; user?: PlatformUser; error?: string }> {
    const res = await authFetch(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      return { success: false, error: data.error || 'UPDATE_USER_FAILED' };
    }
    return { success: true, user: data.user };
  },

  async resetAdminUserPassword(id: string): Promise<{
    success: boolean;
    temporaryPassword?: string;
    user?: PlatformUser;
    error?: string;
  }> {
    const res = await authFetch(`/api/admin/users/${encodeURIComponent(id)}/reset-password`, {
      method: 'POST',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      return { success: false, error: data.error || 'RESET_FAILED' };
    }
    return {
      success: true,
      temporaryPassword: data.temporaryPassword,
      user: data.user,
    };
  },

  async fetchUserSessions(userId: string): Promise<UserSessionInfo[]> {
    const res = await authFetch(`/api/admin/users/${encodeURIComponent(userId)}/sessions`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.sessions) ? data.sessions : [];
  },

  async revokeAllUserSessions(userId: string): Promise<{ success: boolean; revokedCount?: number }> {
    const res = await authFetch(`/api/admin/users/${encodeURIComponent(userId)}/sessions`, {
      method: 'DELETE',
    });
    const data = await res.json().catch(() => ({}));
    return { success: Boolean(res.ok && data.success), revokedCount: data.revokedCount };
  },
};
