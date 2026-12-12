import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { authStore } from './auth/store';
import { setLang } from './i18n';
import { createAppRouter } from './routes';

const renderAt = (path: string) =>
  render(<App router={createAppRouter(createMemoryHistory({ initialEntries: [path] }))} />);

beforeEach(async () => {
  authStore.reset();
  await setLang('ar');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.startsWith('/api/v1/auth/refresh')
        ? Response.json({ error: { code: 'INVALID_REFRESH' } }, { status: 401 })
        : Response.json({ data: { status: 'ok', checks: { db: 'up' } } }, { status: 200 }),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('App', () => {
  it('يعرض الصفحة الرئيسية بالعربية ومن اليمين لليسار مع حالة الخادم', async () => {
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'آفاق العالمية' })).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('rtl');
    expect(await screen.findByText('يعمل')).toBeInTheDocument();
  });

  it('يبدّل إلى الإنجليزية ويقلب الاتجاه', async () => {
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: 'التبديل إلى الإنجليزية' }));
    expect(await screen.findByRole('heading', { name: 'Afaq Global' })).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');
  });

  it('يعرض صفحة غير موجودة لمسار مجهول', async () => {
    renderAt('/missing');
    expect(await screen.findByText('الصفحة غير موجودة')).toBeInTheDocument();
  });

  it('لا مخالفات axe (عدا التباين الذي لا يُقاس في jsdom)', async () => {
    const { container } = renderAt('/');
    await screen.findByText('يعمل');
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
});
