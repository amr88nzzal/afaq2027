import type { ApiErrorBody, Session } from '@afaq/shared';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

/** توكن الوصول في الذاكرة فقط (لا localStorage)؛ التحديث بكوكي httpOnly */
let accessToken: string | null = null;
let onSession: ((s: Session | null) => void) | null = null;
export const setAccessToken = (token: string | null): void => {
  accessToken = token;
};
/** يربط مخزن المصادقة ليعلم بكل جلسة جديدة أو انتهاء الجلسة */
export const bindSessionListener = (fn: ((s: Session | null) => void) | null): void => {
  onSession = fn;
};

const parse = async <T>(res: Response): Promise<T> => {
  if (res.status === 204) return undefined as T;
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (body as ApiErrorBody | null)?.error;
    throw new ApiError(
      res.status,
      err?.code ?? 'HTTP_ERROR',
      err?.message ?? res.statusText,
      err?.details,
    );
  }
  return body as T;
};

/** طلب JSON موحّد: يفك غلاف { data } ويحوّل الأخطاء إلى ApiError */
export const apiGet = async <T>(path: string): Promise<T> => {
  const res = await fetch(path, { headers: { accept: 'application/json' } });
  return (await parse<{ data: T }>(res)).data;
};

// مسارات لا يُعاد فيها الطلب بعد التجديد (هي نفسها تصدر الجلسة)
const NO_RETRY = /^\/api\/v1\/auth\/(staff|student|refresh|logout)/;

let refreshing: Promise<Session | null> | null = null;

/**
 * تجديد واحد في كل المتصفح لا في التبويب فقط: رمز التحديث يتبدّل مع كل استعمال، فلو أرسلته
 * تبويبات عدة معاً (استعادة المتصفح لتبويباته مثلاً) لعُدّ إعادة استعمال وأُبطلت الجلسة كلها.
 * قفل Web Locks يجعل التبويب التالي ينتظر ثم يرسل الكوكي الجديد.
 */
const withRefreshLock = <T>(fn: () => Promise<T>): Promise<T> =>
  typeof navigator !== 'undefined' && navigator.locks?.request
    ? (navigator.locks.request('afaq-auth-refresh', fn) as Promise<T>)
    : fn();

/** يجدد الجلسة من كوكي التحديث؛ طلب واحد مهما تزامنت الاستدعاءات */
export const refreshSession = (): Promise<Session | null> => {
  refreshing ??= (async () => {
    try {
      const res = await withRefreshLock(() =>
        fetch('/api/v1/auth/refresh', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
        }),
      );
      // 204 = لا جلسة أصلاً (زائر)
      if (!res.ok || res.status === 204) {
        setAccessToken(null);
        onSession?.(null);
        return null;
      }
      const { data } = (await res.json()) as { data: Session };
      if (!data?.accessToken || !data.user) throw new Error('bad session');
      setAccessToken(data.accessToken);
      onSession?.(data);
      return data;
    } catch {
      setAccessToken(null);
      onSession?.(null);
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
};

/**
 * طلب مصادَق: يرسل توكن الوصول، وعند 401 يجدد مرة واحدة ثم يعيد المحاولة.
 * يعيد الغلاف كاملاً { data, meta }.
 */
/** إرسال مصادَق خام: عند 401 يجدد الجلسة مرة واحدة ثم يعيد المحاولة */
const authedFetch = async (
  path: string,
  init: { method: string; headers?: Record<string, string>; body?: BodyInit },
): Promise<Response> => {
  const send = () =>
    fetch(path, {
      method: init.method,
      credentials: 'same-origin',
      headers: {
        accept: 'application/json',
        ...init.headers,
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: init.body,
    });
  let res = await send();
  if (res.status === 401 && !NO_RETRY.test(path)) {
    if (await refreshSession()) res = await send();
  }
  return res;
};

export const apiRequest = async <T, M = Record<string, unknown>>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<{ data: T; meta?: M }> => {
  const res = await authedFetch(path, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return (await parse<{ data: T; meta?: M }>(res)) ?? { data: undefined as T };
};

/** رفع ملف خام؛ الاسم يُرسل مرمَّزاً في X-File-Name والنوع يحدده الخادم من البايتات */
export const uploadFile = async <T>(path: string, file: File): Promise<T> => {
  const res = await authedFetch(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(file.name),
    },
    body: file,
  });
  return (await parse<{ data: T }>(res)).data;
};

/** تنزيل ملف مصادَق (الرابط العادي لا يحمل ترويسة Authorization) */
export const downloadFile = async (path: string, name: string): Promise<void> => {
  const res = await authedFetch(path, { method: 'GET' });
  if (!res.ok) await parse(res);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

export const api = {
  get: async <T>(path: string) => (await apiRequest<T>('GET', path)).data,
  post: async <T>(path: string, body?: unknown) => (await apiRequest<T>('POST', path, body)).data,
  patch: async <T>(path: string, body?: unknown) => (await apiRequest<T>('PATCH', path, body)).data,
  put: async <T>(path: string, body?: unknown) => (await apiRequest<T>('PUT', path, body)).data,
  delete: async (path: string) => {
    await apiRequest<void>('DELETE', path);
  },
};
