import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { authStore } from './auth/store';
import { setLang } from './i18n';
import { createAppRouter } from './routes';
import { publicResponse } from './test/publicApi';

const renderAt = (path: string) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App router={createAppRouter(history)} />);
  return history;
};

beforeEach(async () => {
  authStore.reset();
  await setLang('ar');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/v1/auth/refresh')) {
        return Response.json({ error: { code: 'INVALID_REFRESH' } }, { status: 401 });
      }
      return publicResponse(url) ?? Response.json({ data: [] });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('App', () => {
  it('يعرض الصفحة الرئيسية بالعربية ومن اليمين لليسار', async () => {
    renderAt('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ابدأ رحلتك الجامعية في الخارج بثقة' }),
    ).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByRole('link', { name: 'آفاق العالمية: الصفحة الرئيسية' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('زر اللغة ينتقل إلى /en ويقلب الاتجاه، والعودة تزيل البادئة', async () => {
    const history = renderAt('/universities');
    await screen.findByRole('heading', { level: 1, name: 'دليل الجامعات' });
    await userEvent.click(screen.getByRole('button', { name: 'التبديل إلى الإنجليزية' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'University directory' }),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/en/universities');
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');
    await userEvent.click(screen.getByRole('button', { name: 'Switch to Arabic' }));
    await waitFor(() => expect(history.location.pathname).toBe('/universities'));
  });

  it('رابط /en يفتح بالإنجليزية مهما كانت اللغة المحفوظة', async () => {
    renderAt('/en');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Start your university journey abroad with confidence',
      }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
  });

  it('يعرض صفحة غير موجودة لمسار مجهول ولبادئة لغة غير مدعومة', async () => {
    renderAt('/missing/deep');
    expect(await screen.findByText('الصفحة غير موجودة')).toBeInTheDocument();
  });

  it('لا مخالفات axe في الرئيسية (عدا التباين الذي لا يُقاس في jsdom)', async () => {
    renderAt('/');
    await screen.findByRole('link', { name: 'جامعة ليدز' });
    await screen.findByRole('link', { name: 'الدراسة في بريطانيا' });
    const result = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
});
