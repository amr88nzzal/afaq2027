import { AppError } from '../../shared/errors.js';

/**
 * عميل واجهة Umami (v3) من الخادم فقط: المفتاح السري لا يصل المتصفح أبداً، والطلبات داخل
 * الشبكة الخاصة لـ Docker (http://umami:3000). مهلة قصيرة كي لا تعلق صفحة التقارير.
 */
export type UmamiConfig = { url: string; apiKey: string; timeoutMs?: number };

export type UmamiPoint = { x: string; y: number };
export type UmamiStats = Record<string, unknown>;

const unavailable = (detail: string) =>
  new AppError('ANALYTICS_UNAVAILABLE', 502, 'تعذّر جلب أرقام الزيارات من Umami', { detail });

export const createUmamiClient = (cfg: UmamiConfig, fetchImpl: typeof fetch = fetch) => {
  const base = cfg.url.replace(/\/+$/, '');
  const get = async <T>(websiteId: string, path: string, params: Record<string, string>) => {
    const url = `${base}/api/websites/${encodeURIComponent(websiteId)}/${path}?${new URLSearchParams(params)}`;
    let res: Response;
    try {
      res = await fetchImpl(url, {
        headers: { authorization: `Bearer ${cfg.apiKey}`, accept: 'application/json' },
        signal: AbortSignal.timeout(cfg.timeoutMs ?? 5000),
      });
    } catch (err) {
      throw unavailable(err instanceof Error ? err.name : 'network');
    }
    if (res.status === 401 || res.status === 403) {
      throw new AppError('ANALYTICS_AUTH', 502, 'مفتاح Umami غير صالح أو بلا صلاحية على الموقع');
    }
    if (res.status === 404) {
      throw new AppError('ANALYTICS_WEBSITE', 502, 'معرّف الموقع غير موجود في Umami');
    }
    if (!res.ok) throw unavailable(`status ${res.status}`);
    return (await res.json()) as T;
  };
  return {
    stats: (id: string, p: Record<string, string>) => get<UmamiStats>(id, 'stats', p),
    pageviews: (id: string, p: Record<string, string>) =>
      get<{ pageviews?: UmamiPoint[]; sessions?: UmamiPoint[] }>(id, 'pageviews', p),
    metrics: (id: string, p: Record<string, string>) => get<UmamiPoint[]>(id, 'metrics', p),
  };
};
export type UmamiClient = ReturnType<typeof createUmamiClient>;

/** قيمة رقمية من استجابة stats: v3 أرقام مباشرة، وv2 كائنات { value } */
export const num = (v: unknown): number => {
  const raw = typeof v === 'object' && v !== null ? (v as { value?: unknown }).value : v;
  const n = Number(raw ?? 0);
  return Number.isFinite(n) ? n : 0;
};
