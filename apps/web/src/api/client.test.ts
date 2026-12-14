import { afterEach, describe, expect, it, vi } from 'vitest';
import { refreshSession } from './client';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('تجديد الجلسة', () => {
  it('زائر بلا جلسة (204) = مجهول بلا خطأ', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    expect(await refreshSession()).toBeNull();
  });

  it('يمرّ عبر قفل Web Locks المشترك بين التبويبات', async () => {
    const request = vi.fn((_name: string, fn: () => Promise<unknown>) => fn());
    vi.stubGlobal('navigator', { ...navigator, locks: { request } });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          data: {
            accessToken: 't',
            expiresIn: 900,
            user: { id: 'u', kind: 'student', permissions: [] },
          },
        }),
      ),
    );
    expect(await refreshSession()).not.toBeNull();
    expect(request).toHaveBeenCalledWith('afaq-auth-refresh', expect.any(Function));
  });
});
