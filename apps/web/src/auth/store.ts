import { useSyncExternalStore } from 'react';
import type { Me, Permission, Session, UserKind } from '@afaq/shared';
import { api, bindSessionListener, refreshSession, setAccessToken } from '../api/client';

export type AuthState =
  | { status: 'loading'; user: null }
  | { status: 'anonymous'; user: null }
  | { status: 'authenticated'; user: Me };

let state: AuthState = { status: 'loading', user: null };
const listeners = new Set<() => void>();
const set = (next: AuthState) => {
  state = next;
  listeners.forEach((l) => l());
};

const applySession = (session: Session | null) => {
  set(
    session ? { status: 'authenticated', user: session.user } : { status: 'anonymous', user: null },
  );
};
bindSessionListener(applySession);

export const authStore = {
  get: () => state,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  /** يستعيد الجلسة من كوكي التحديث عند فتح التطبيق */
  restore: async () => {
    if (state.status === 'authenticated') return;
    applySession(await refreshSession());
  },
  login: async (kind: UserKind, email: string, password: string) => {
    const session = await api.post<Session>(`/api/v1/auth/${kind}/login`, { email, password });
    setAccessToken(session.accessToken);
    applySession(session);
    return session.user;
  },
  register: async (input: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
  }) => {
    const session = await api.post<Session>('/api/v1/auth/student/register', input);
    setAccessToken(session.accessToken);
    applySession(session);
    return session.user;
  },
  changePassword: async (currentPassword: string, newPassword: string) => {
    const session = await api.post<Session>('/api/v1/auth/change-password', {
      currentPassword,
      newPassword,
    });
    setAccessToken(session.accessToken);
    applySession(session);
  },
  logout: async () => {
    await api.post('/api/v1/auth/logout').catch(() => undefined);
    setAccessToken(null);
    applySession(null);
  },
  /** للاختبارات */
  reset: () => {
    setAccessToken(null);
    set({ status: 'loading', user: null });
  },
};

export const useAuth = (): AuthState => useSyncExternalStore(authStore.subscribe, authStore.get);

export const can = (user: Me | null, permission: Permission): boolean =>
  !!user && user.kind === 'staff' && user.permissions.includes(permission);
