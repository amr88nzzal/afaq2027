import { createMemoryHistory } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatchResult } from '@afaq/shared';
import { App } from '../../App';
import { authStore } from '../../auth/store';
import { setLang } from '../../i18n';
import { COOKIE_NOTICE_KEY, COOKIE_NOTICE_VERSION } from '../../layout/CookieNotice';
import { createAppRouter } from '../../routes';
import { PROGRAMS, publicResponse, UNIVERSITY } from '../../test/publicApi';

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
const [DS, BIZ] = PROGRAMS.map((p) => ({ ...p, university: uni })) as [MatchResult, MatchResult];
const MATCHES: MatchResult[] = [
  {
    ...DS,
    match: {
      score: 80,
      fit: 'strong',
      reasons: {
        academic: 'strong',
        english: 'meets',
        budget: 'within',
        annualCost: { amount: 213000, currency: 'SAR', livingIncluded: true },
      },
    },
  },
  {
    ...BIZ,
    ieltsOverall: 6.5,
    match: {
      score: 30,
      fit: 'stretch',
      reasons: {
        academic: 'unknown',
        english: 'presessional',
        budget: 'unknown',
        annualCost: null,
      },
    },
  },
];

const requests: { url: string; method: string; body: unknown }[] = [];
let matchData: MatchResult[] = MATCHES;

const renderAt = (path: string) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App router={createAppRouter(history)} />);
  return history;
};
/** يختار من قائمة Mantine Select بتسميتها */
const pick = async (user: ReturnType<typeof userEvent.setup>, label: RegExp, option: string) => {
  await user.click(screen.getAllByLabelText(label).find((e) => e.tagName === 'INPUT')!);
  await user.click(await screen.findByText(option, { selector: '[role=option] *, [role=option]' }));
};
const noAxeViolations = async () => {
  const result = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } });
  expect(result.violations.map((v) => v.id)).toEqual([]);
};

beforeEach(async () => {
  authStore.reset();
  localStorage.clear();
  localStorage.setItem(COOKIE_NOTICE_KEY, COOKIE_NOTICE_VERSION);
  requests.length = 0;
  matchData = MATCHES;
  await setLang('ar');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      requests.push({
        url,
        method,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      });
      if (url.startsWith('/api/v1/auth/refresh')) return new Response(null, { status: 401 });
      if (url === '/api/v1/catalog/programs/match' && method === 'POST') {
        return Response.json({ data: matchData, meta: { considered: 10, fxDate: '2026-12-11' } });
      }
      if (url.startsWith('/api/v1/catalog/programs?ids=')) {
        return Response.json({ data: [{ ...DS, university: { ...uni, cityEn: 'London' } }] });
      }
      if (url === '/api/v1/follow-ups/unsubscribe' && method === 'POST') {
        const token = (requests.at(-1)!.body as { token: string }).token;
        return token.startsWith('good')
          ? new Response(null, { status: 204 })
          : Response.json(
              { error: { code: 'INVALID_TOKEN', status: 400, message: 'x', requestId: 'r' } },
              { status: 400 },
            );
      }
      return publicResponse(url) ?? Response.json({ data: [] });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('اقترح لي تخصصاً', () => {
  it('المرحلة مطلوبة، والمدخلات تُرسل في جسم POST لا في الرابط، والنتائج مجمّعة بأسبابها', async () => {
    const user = userEvent.setup();
    const history = renderAt('/match');
    expect(await screen.findByRole('heading', { level: 1, name: 'اقترح لي تخصصاً' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'اعرض التخصصات المناسبة' }));
    expect(await screen.findByText('اختر المرحلة الدراسية')).toBeVisible();
    expect(requests.some((r) => r.url.endsWith('/match'))).toBe(false);

    await pick(user, /^المرحلة التي تريد دراستها/, 'ماجستير');
    await user.click(await screen.findByRole('checkbox', { name: 'المملكة المتحدة' }));
    await user.type(screen.getByLabelText(/^معدلك في آخر شهادة/), '88');
    await user.type(screen.getByLabelText(/^ميزانيتك السنوية/), '250000');
    await user.click(screen.getByRole('button', { name: 'اعرض التخصصات المناسبة' }));

    expect(await screen.findByRole('heading', { name: 'مناسبة جداً' })).toBeVisible();
    const sent = requests.find((r) => r.url === '/api/v1/catalog/programs/match')!;
    expect(sent.method).toBe('POST');
    expect(sent.body).toEqual({
      level: 'master',
      fields: [],
      countries: ['GB'],
      grade: { value: 88, scale: 'percent' },
      ielts: null,
      budget: { amount: 250000, currency: 'SAR' },
    });
    expect(history.location.href).toBe('/match');
    expect(screen.getByRole('heading', { name: 'ممكنة بشروط' })).toBeVisible();
    expect(screen.getByText('معدلك أعلى من المطلوب')).toBeVisible();
    expect(screen.getByText(/قد تحتاج برنامج لغة تحضيرياً قبل البدء \(المطلوب 6.5\)/)).toBeVisible();
    expect(screen.getByText(/التكلفة السنوية التقديرية/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'ماجستير علم البيانات' })).toHaveAttribute(
      'href',
      '/universities/university-of-leeds/programs/msc-data-science',
    );
    await noAxeViolations();
  });

  it('بلا نتائج: يقترح استشارة', async () => {
    matchData = [];
    const user = userEvent.setup();
    renderAt('/en/match');
    await screen.findByRole('heading', { level: 1, name: 'Course matcher' });
    await pick(user, /^Level you want to study/, "Bachelor's");
    await user.click(screen.getByRole('button', { name: 'Show courses that fit' }));
    expect(await screen.findByText(/We found no course that matches/)).toBeVisible();
    expect(screen.getAllByRole('link', { name: 'Book a free consultation' })[0]).toHaveAttribute(
      'href',
      '/en/consultation',
    );
  });
});

describe('حاسبة التكاليف', () => {
  it('أرقام بريطانيا الرسمية مع المصادر والتواريخ، ولندن ترفع المعيشة', async () => {
    const user = userEvent.setup();
    renderAt('/costs');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'حاسبة تكاليف الدراسة والمعيشة' }),
    ).toBeVisible();
    const table = screen.getByRole('table');
    // 20000 رسوم + 1203×12 معيشة + 558 تأشيرة + 776 صحة
    expect(within(table).getByText(/35,770/)).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: /الدراسة في لندن/ }));
    // 20000 + 1570×12 + 558 + 776
    expect(within(table).getByText(/40,174/)).toBeInTheDocument();
    const source = screen.getByRole('link', { name: /GOV.UK: المال المطلوب لتأشيرة الطالب/ });
    expect(source).toHaveAttribute('href', 'https://www.gov.uk/student-visa/money');
    expect(source).toHaveAttribute('target', '_blank');
    expect(screen.getAllByText(/روجعت في/)).toHaveLength(2);
    await noAxeViolations();
  });

  it('من صفحة التخصص: تُملأ الرسوم والمدة ولندن من بيانات التخصص', async () => {
    renderAt('/en/costs?program=11111111-1111-4111-8111-111111111111');
    expect(await screen.findByText(/Calculated for MSc Data Science/)).toBeVisible();
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: /Studying in London/ })).toBeChecked(),
    );
    expect(screen.getByLabelText(/^Yearly tuition fee/)).toHaveValue('31,000 GBP');
  });
});

describe('إيقاف التذكيرات', () => {
  it('الرمز من الجزء # يُمسح من العنوان، والإيقاف بزر صريح', async () => {
    window.history.replaceState(null, '', '/unsubscribe#token=goodAAAAAAAAAA.BBBBBBBBBBBB');
    const user = userEvent.setup();
    renderAt('/unsubscribe');
    const button = await screen.findByRole('button', { name: 'أوقف التذكيرات' });
    expect(window.location.hash).toBe('');
    await user.click(button);
    expect(await screen.findByRole('status')).toHaveTextContent('أُوقفت التذكيرات');
    expect(requests.at(-1)!.body).toEqual({ token: 'goodAAAAAAAAAA.BBBBBBBBBBBB' });
  });

  it('رمز مرفوض أو مفقود: رسالة خطأ', async () => {
    window.history.replaceState(null, '', '/unsubscribe');
    renderAt('/unsubscribe');
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'أوقف التذكيرات' })).toBeNull();
  });
});
