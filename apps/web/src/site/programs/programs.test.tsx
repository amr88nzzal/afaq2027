import { createMemoryHistory } from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { authStore } from '../../auth/store';
import { setLang } from '../../i18n';
import { COOKIE_NOTICE_KEY, COOKIE_NOTICE_VERSION } from '../../layout/CookieNotice';
import { createAppRouter } from '../../routes';
import { PROGRAMS, publicResponse, SITE, UNIVERSITY } from '../../test/publicApi';
import { shortlist } from './shortlist';

const uni = {
  slug: UNIVERSITY.slug,
  nameAr: UNIVERSITY.nameAr,
  nameEn: UNIVERSITY.nameEn,
  countryCode: 'GB',
  cityAr: UNIVERSITY.cityAr,
  cityEn: UNIVERSITY.cityEn,
  logoMediaId: null,
  worldRanking: 82,
};
const ROWS = PROGRAMS.map((p) => ({ ...p, university: uni }));
const [DS, BIZ] = ROWS as [(typeof ROWS)[0], (typeof ROWS)[0]];

const calls: string[] = [];
let site = SITE;

const renderAt = (path: string) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App router={createAppRouter(history)} />);
  return history;
};
const lastSearch = () =>
  new URL(calls.filter((c) => c.startsWith('/api/v1/catalog/programs?')).at(-1)!, 'http://x')
    .searchParams;

const noAxeViolations = async () => {
  const result = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } });
  expect(result.violations.map((v) => v.id)).toEqual([]);
};

beforeEach(async () => {
  authStore.reset();
  localStorage.clear();
  shortlist.reset();
  localStorage.setItem(COOKIE_NOTICE_KEY, COOKIE_NOTICE_VERSION);
  calls.length = 0;
  site = SITE;
  await setLang('ar');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(url);
      if (url.startsWith('/api/v1/auth/refresh')) return new Response(null, { status: 401 });
      if (url === '/api/v1/content/site') return Response.json({ data: site });
      if (url.startsWith('/api/v1/catalog/programs?ids=')) {
        const ids = new URL(url, 'http://x').searchParams.get('ids')!.split(',');
        return Response.json({ data: ROWS.filter((r) => ids.includes(r.id)) });
      }
      if (url.startsWith('/api/v1/catalog/programs')) {
        return Response.json({ data: ROWS, meta: { total: 2, page: 1, pageSize: 24 } });
      }
      if (url === '/api/v1/catalog/universities/university-of-leeds/programs/msc-data-science') {
        return Response.json({
          data: { ...DS, university: { ...uni, coverMediaId: null }, related: [BIZ] },
        });
      }
      if (url.includes('/programs/')) {
        return Response.json({ error: { code: 'NOT_FOUND', status: 404 } }, { status: 404 });
      }
      return publicResponse(url) ?? Response.json({ data: [] });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.getElementById('afaq-analytics')?.remove();
  delete window.umami;
});

describe('بحث التخصصات', () => {
  it('البطاقات تربط بصفحة التخصص، والفلاتر من الرابط تُرسل للخادم بعملة الدولة', async () => {
    renderAt('/programs?country=GB&level=master&maxFee=30000&ielts=6.5&intake=9');
    const link = await screen.findByRole('link', { name: 'ماجستير علم البيانات' });
    expect(link).toHaveAttribute(
      'href',
      '/universities/university-of-leeds/programs/msc-data-science',
    );
    expect(screen.getByText('عدد التخصصات: 2')).toBeInTheDocument();
    await waitFor(() => expect(lastSearch().get('currency')).toBe('GBP'));
    const q = lastSearch();
    expect(q.get('country')).toBe('GB');
    expect(q.get('level')).toBe('master');
    expect(q.get('maxFee')).toBe('30000');
    expect(q.get('ielts')).toBe('6.5');
    expect(q.get('intake')).toBe('9');
    expect(document.title).toBe('ابحث عن تخصصك | آفاق العالمية');
    // رابط التخصصات في رأس الموقع
    expect(screen.getAllByRole('link', { name: 'التخصصات' })[0]).toHaveAttribute(
      'href',
      '/programs',
    );
    await noAxeViolations();
  });

  it('حد الرسوم بلا دولة لا يُرسل (العملات تختلف)', async () => {
    renderAt('/programs?maxFee=30000&sort=fee_asc&q=data');
    await screen.findByRole('link', { name: 'ماجستير علم البيانات' });
    const q = lastSearch();
    expect(q.get('maxFee')).toBeNull();
    expect(q.get('sort')).toBe('fee_asc');
    expect(q.get('search')).toBe('data');
  });

  it('قيم غريبة في الرابط تُتجاهل بدل أن تكسر الصفحة', async () => {
    renderAt('/programs?level=kindergarten&ielts=12&country=gb1');
    await screen.findByRole('link', { name: 'ماجستير علم البيانات' });
    const q = lastSearch();
    expect(q.get('level')).toBeNull();
    expect(q.get('ielts')).toBeNull();
    expect(q.get('country')).toBeNull();
  });

  it('الحفظ للمقارنة ثم صفحة القائمة: جدول مقارنة وإزالة', async () => {
    const u = userEvent.setup();
    renderAt('/programs');
    const save = await screen.findByRole('button', { name: 'احفظ ماجستير علم البيانات للمقارنة' });
    expect(save).toHaveAttribute('aria-pressed', 'false');
    await u.click(save);
    expect(
      screen.getByRole('button', { name: 'أزل ماجستير علم البيانات من قائمتي' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await u.click(screen.getByRole('button', { name: 'احفظ بكالوريوس إدارة الأعمال للمقارنة' }));
    expect(JSON.parse(localStorage.getItem('afaq.shortlist')!)).toEqual([DS.id, BIZ.id]);

    await u.click(screen.getByRole('link', { name: 'قائمتي (2)' }));
    const table = await screen.findByRole('table', { name: 'مقارنة التخصصات المحفوظة' });
    expect(within(table).getAllByRole('columnheader')).toHaveLength(2);
    expect(within(table).getByRole('rowheader', { name: 'الرسوم السنوية' })).toBeInTheDocument();
    // رسوم البكالوريوس وIELTS غير معروفة
    expect(within(table).getAllByText('—')).toHaveLength(2);
    expect(
      within(table).getByRole('link', { name: 'قدّم الآن: ماجستير علم البيانات' }),
    ).toHaveAttribute('href', expect.stringContaining(`program=${DS.id}`));
    await noAxeViolations();
    await u.click(screen.getByRole('button', { name: 'أزل بكالوريوس إدارة الأعمال من المقارنة' }));
    await waitFor(() => expect(within(table).getAllByRole('columnheader')).toHaveLength(1));
    expect(JSON.parse(localStorage.getItem('afaq.shortlist')!)).toEqual([DS.id]);
  });

  it('رابط مقارنة مشارَك يُعرض ويُحفظ في قائمتي عند الطلب', async () => {
    const u = userEvent.setup();
    renderAt(`/en/shortlist?ids=${DS.id},${BIZ.id},not-a-uuid`);
    expect(await screen.findByText('A shortlist shared with you')).toBeInTheDocument();
    await screen.findByRole('table');
    expect(localStorage.getItem('afaq.shortlist')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Save it to my shortlist' }));
    expect(JSON.parse(localStorage.getItem('afaq.shortlist')!)).toEqual([DS.id, BIZ.id]);
  });

  it('القائمة الفارغة تدعو للبحث', async () => {
    renderAt('/shortlist');
    expect(await screen.findByRole('link', { name: 'ابحث عن تخصص' })).toHaveAttribute(
      'href',
      '/programs',
    );
  });
});

describe('صفحة التخصص', () => {
  it('الوقائع وزر التقديم والجامعة وتخصصات أخرى', async () => {
    renderAt('/universities/university-of-leeds/programs/msc-data-science');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ماجستير علم البيانات' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('ماجستير علم البيانات في جامعة ليدز | آفاق العالمية');
    expect(screen.getByRole('link', { name: 'قدّم الآن' })).toHaveAttribute(
      'href',
      `/portal/applications/new?program=${DS.id}&university=university-of-leeds`,
    );
    const crumbs = screen.getByRole('navigation', { name: 'مسار التنقل' });
    expect(within(crumbs).getByRole('link', { name: 'جامعة ليدز' })).toHaveAttribute(
      'href',
      '/universities/university-of-leeds',
    );
    expect(screen.getByRole('heading', { name: 'تخصصات أخرى في جامعة ليدز' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'بكالوريوس إدارة الأعمال' })).toHaveAttribute(
      'href',
      '/universities/university-of-leeds/programs/bsc-business',
    );
    await noAxeViolations();
  });

  it('صفحة الجامعة تربط كل تخصص بصفحته', async () => {
    renderAt('/en/universities/university-of-leeds');
    expect(await screen.findByRole('link', { name: 'MSc Data Science' })).toHaveAttribute(
      'href',
      '/en/universities/university-of-leeds/programs/msc-data-science',
    );
  });

  it('التخصص غير الموجود: «غير موجودة»', async () => {
    renderAt('/universities/university-of-leeds/programs/nope');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'الصفحة غير موجودة' }),
    ).toBeInTheDocument();
  });
});

describe('قياس الزيارات (Umami)', () => {
  const ID = 'a1b2c3d4-0000-4000-8000-000000000001';

  it('مغلق افتراضياً: لا سكربت', async () => {
    renderAt('/programs');
    await screen.findByRole('link', { name: 'ماجستير علم البيانات' });
    await act(() => new Promise((r) => setTimeout(r, 350)));
    expect(document.getElementById('afaq-analytics')).toBeNull();
  });

  it('مفعّل: سكربت من نفس الأصل بلا تتبع تلقائي، ومشاهدة للصفحة العامة', async () => {
    site = {
      ...SITE,
      settings: { ...SITE.settings, analytics: { enabled: true, umamiWebsiteId: ID } },
    };
    const trackFn = vi.fn();
    window.umami = { track: trackFn };
    renderAt('/programs?level=master&utm_source=ig');
    await screen.findByRole('link', { name: 'ماجستير علم البيانات' });
    const script = await waitFor(() => {
      const el = document.getElementById('afaq-analytics') as HTMLScriptElement | null;
      expect(el).not.toBeNull();
      return el!;
    });
    expect(script.getAttribute('src')).toBe('/u/script.js');
    expect(script.dataset['websiteId']).toBe(ID);
    expect(script.dataset['autoTrack']).toBe('false');
    expect(script.dataset['doNotTrack']).toBe('true');
    script.dispatchEvent(new Event('load'));
    const pageview = trackFn.mock.calls.find(([arg]) => typeof arg === 'function')?.[0] as (
      p: Record<string, unknown>,
    ) => Record<string, unknown>;
    expect(pageview({ website: ID })).toMatchObject({ url: expect.stringContaining('/programs?') });
    // حدث بحث بالفلاتر دون النص الحر
    expect(trackFn).toHaveBeenCalledWith('program_search', { filters: 1, level: 'master' });
  });

  it('صفحات الحساب تُرسل المسار بلا الرموز السرية في الرابط', async () => {
    site = {
      ...SITE,
      settings: { ...SITE.settings, analytics: { enabled: true, umamiWebsiteId: ID } },
    };
    const trackFn = vi.fn();
    window.umami = { track: trackFn };
    renderAt('/reset-password?token=secret-token');
    const script = await waitFor(() => {
      const el = document.getElementById('afaq-analytics');
      expect(el).not.toBeNull();
      return el!;
    });
    script.dispatchEvent(new Event('load'));
    const pageview = trackFn.mock.calls.find(([arg]) => typeof arg === 'function')?.[0] as (
      p: Record<string, unknown>,
    ) => Record<string, unknown>;
    expect(pageview({})).toMatchObject({ url: '/reset-password' });
  });

  it('لا يُحمَّل في صفحات الإدارة', async () => {
    site = {
      ...SITE,
      settings: { ...SITE.settings, analytics: { enabled: true, umamiWebsiteId: ID } },
    };
    renderAt('/admin/login');
    await screen.findAllByRole('button');
    await act(() => new Promise((r) => setTimeout(r, 350)));
    expect(document.getElementById('afaq-analytics')).toBeNull();
  });
});
