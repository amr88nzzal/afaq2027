import { useSyncExternalStore } from 'react';
import type { Lang, Me, MfaChallenge, Permission, Session, UserKind } from '@afaq/shared';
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
  /** يعيد المستخدم، أو تحدي التحقق الثنائي حين يلزم رمز */
  login: async (
    kind: UserKind,
    email: string,
    password: string,
  ): Promise<{ user: Me } | { mfaToken: string }> => {
    const result = await api.post<Session | MfaChallenge>(`/api/v1/auth/${kind}/login`, {
      email,
      password,
    });
    if ('mfaRequired' in result) return { mfaToken: result.mfaToken };
    setAccessToken(result.accessToken);
    applySession(result);
    return { user: result.user };
  },
  /** الخطوة الثانية: رمز التطبيق أو رمز استرداد */
  loginMfa: async (mfaToken: string, code: string) => {
    const session = await api.post<Session>('/api/v1/auth/staff/login/totp', { mfaToken, code });
    setAccessToken(session.accessToken);
    applySession(session);
    return session.user;
  },
  register: async (input: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    acceptPrivacy: true;
    locale: Lang;
  }) => {
    const session = await api.post<Session>('/api/v1/auth/student/register', input);
    setAccessToken(session.accessToken);
    applySession(session);
    return session.user;
  },
  acceptInvite: async (token: string, password: string) => {
    const session = await api.post<Session>('/api/v1/auth/invite/accept', {
      token,
      password,
      acceptPrivacy: true,
    });
    setAccessToken(session.accessToken);
    applySession(session);
    return session.user;
  },
  /** يعيد تحميل /auth/me بعد تغيير يخص المستخدم (تأكيد البريد، تفعيل TOTP) */
  reloadMe: async () => {
    if (state.status !== 'authenticated') return;
    const user = await api.get<Me>('/api/v1/auth/me');
    set({ status: 'authenticated', user });
  },
  /** لغة البريد والإشعارات تتبع لغة الواجهة */
  saveLocale: async (locale: Lang) => {
    if (state.status !== 'authenticated' || state.user.locale === locale) return;
    await api.patch('/api/v1/account/preferences', { locale }).catch(() => undefined);
    set({ status: 'authenticated', user: { ...state.user, locale } });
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

/** يكفي أن يملك الموظف إحدى الصلاحيات */
export const canAny = (user: Me | null, permissions: Permission | Permission[]): boolean =>
  (Array.isArray(permissions) ? permissions : [permissions]).some((p) => can(user, p));
