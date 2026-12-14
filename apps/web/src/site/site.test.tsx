import { createMemoryHistory } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '@afaq/shared';
import { App } from '../App';
import { COOKIE_NOTICE_KEY, COOKIE_NOTICE_VERSION } from '../layout/CookieNotice';
import { authStore } from '../auth/store';
import { setLang } from '../i18n';
import { createAppRouter } from '../routes';
import { PROGRAMS, publicResponse, SITE } from '../test/publicApi';

const calls: string[] = [];
let user: Me | null = null;

const renderAt = (path: string) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App router={createAppRouter(history)} />);
  return history;
};

const noAxeViolations = async () => {
  const result = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } });
  expect(result.violations.map((v) => v.id)).toEqual([]);
};

beforeEach(async () => {
  authStore.reset();
  calls.length = 0;
  user = null;
  await setLang('ar');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(url);
      if (url.startsWith('/api/v1/auth/refresh')) {
        return user
          ? Response.json({ data: { accessToken: 'tok', expiresIn: 900, user } })
          : new Response(null, { status: 401 });
      }
      if (url.startsWith('/api/v1/catalog/programs')) return Response.json({ data: [] });
      return publicResponse(url) ?? Response.json({ data: [] });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('الموقع العام', () => {
  it('الرئيسية: الوجهات والجامعات المختارة والمقالات والتذييل من الإعدادات', async () => {
    renderAt('/');
    expect(
      (await screen.findAllByRole('link', { name: 'الدراسة في المملكة المتحدة' }))[0],
    ).toHaveAttribute('href', '/destinations/gb');
    expect(await screen.findByRole('link', { name: 'جامعة ليدز' })).toHaveAttribute(
      'href',
      '/universities/university-of-leeds',
    );
    expect(screen.getByRole('link', { name: 'الدراسة في بريطانيا' })).toHaveAttribute(
      'href',
      '/articles/study-in-uk',
    );
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'info@afaq.test' })).toHaveAttribute(
      'href',
      'mailto:info@afaq.test',
    );
    expect(within(footer).getByRole('link', { name: 'إنستغرام' })).toHaveAttribute(
      'href',
      'https://instagram.com/afaq',
    );
    expect(document.title).toMatch(/^آفاق العالمية: القبول الجامعي/);
  });

  it('الروابط بالإنجليزية تحمل البادئة /en', async () => {
    renderAt('/en');
    expect(await screen.findByRole('link', { name: 'University of Leeds' })).toHaveAttribute(
      'href',
      '/en/universities/university-of-leeds',
    );
    expect(screen.getAllByRole('link', { name: 'Study in United Kingdom' })[0]).toHaveAttribute(
      'href',
      '/en/destinations/gb',
    );
  });

  it('دليل الجامعات: البحث والدولة في الرابط ويُرسلان إلى الخادم', async () => {
    const history = renderAt('/universities');
    await screen.findByRole('link', { name: 'جامعة ليدز' });
    expect(screen.getByText('عدد النتائج: 1')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('searchbox', { name: 'البحث' }), 'leeds');
    await waitFor(() => expect(history.location.search).toContain('q=leeds'));
    await waitFor(() => expect(calls.some((c) => c.includes('search=leeds'))).toBe(true));
    await noAxeViolations();
  });

  it('رابط الدليل بدولة لا جامعات فيها يعرض رسالة فارغة', async () => {
    renderAt('/universities?country=AU');
    expect(await screen.findByText('لا توجد جامعات مطابقة.')).toBeInTheDocument();
    expect(calls.some((c) => c.includes('country=AU'))).toBe(true);
  });

  it('صفحة الجامعة: التخصصات وتصفيتها بالمرحلة وزر التقديم برقم التخصص', async () => {
    renderAt('/universities/university-of-leeds');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'جامعة ليدز' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'ماجستير علم البيانات' })).toBeInTheDocument();
    expect(screen.getByText('12 شهراً')).toBeInTheDocument();
    const apply = screen.getAllByRole('link', { name: 'قدّم الآن' })[0]!;
    expect(apply.getAttribute('href')).toBe(
      `/portal/applications/new?program=${PROGRAMS[0]!.id}&university=university-of-leeds`,
    );
    await userEvent.click(screen.getByRole('radio', { name: 'بكالوريوس' }));
    expect(screen.queryByRole('heading', { name: 'ماجستير علم البيانات' })).not.toBeInTheDocument();
    expect(screen.getByText('36 شهراً')).toBeInTheDocument();
    expect(document.title).toBe('جامعة ليدز | آفاق العالمية');
    await noAxeViolations();
  });

  it('جامعة غير موجودة: «الصفحة غير موجودة» داخل الموقع', async () => {
    renderAt('/universities/nope');
    expect(await screen.findByRole('heading', { name: 'الصفحة غير موجودة' })).toBeInTheDocument();
  });

  it('صفحة الوجهة: اسم الدولة وجامعاتها', async () => {
    renderAt('/destinations/gb');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'الدراسة في المملكة المتحدة' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'جامعة ليدز' })).toBeInTheDocument();
    expect(calls.some((c) => c.includes('country=GB'))).toBe(true);
  });

  it('وجهة غير مفعّلة: غير موجودة', async () => {
    renderAt('/destinations/fr');
    expect(await screen.findByRole('heading', { name: 'الصفحة غير موجودة' })).toBeInTheDocument();
  });

  it('المقال: العنوان والنص Markdown وتاريخ النشر، بلا مخالفات axe', async () => {
    renderAt('/articles/study-in-uk');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'الدراسة في بريطانيا' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'مقدمة' })).toBeInTheDocument();
    expect(screen.getByText('نص المقال.')).toBeInTheDocument();
    await noAxeViolations();
  });

  it('خاتمة المقال: دعوة ذهبية واحدة للاستشارة، ورابط للتخصصات، ومقالات أخرى بلا الحالي', async () => {
    renderAt('/en/articles/study-in-uk');
    const next = await screen.findByRole('complementary', { name: 'Your next step' });
    expect(within(next).getByRole('link', { name: 'Find your course' })).toHaveAttribute(
      'href',
      '/en/programs',
    );
    expect(within(next).getByRole('link', { name: 'Book a free consultation' })).toHaveAttribute(
      'href',
      '/en/consultation',
    );
    const related = await screen.findByRole('region', { name: 'More articles you may like' });
    await within(related).findByText('UK Student visa');
    expect(within(related).queryByText('Studying in the UK')).not.toBeInTheDocument();
    await noAxeViolations();
  });

  it('زر «قدّم الآن» يفتح نموذج الطلب والتخصص مختار مسبقاً', async () => {
    user = {
      id: 's1',
      kind: 'student',
      email: 's@afaq.test',
      fullName: 'سارة',
      mustChangePassword: false,
      locale: 'ar',
      emailVerified: true,
      totpEnabled: false,
      mfaSetupRequired: false,
      permissions: [],
    };
    renderAt(`/portal/applications/new?program=${PROGRAMS[0]!.id}&university=university-of-leeds`);
    await waitFor(async () => {
      const input = (await screen.findAllByLabelText(/^التخصص/)).find((e) => e.tagName === 'INPUT');
      expect(input).toHaveValue('ماجستير علم البيانات — جامعة ليدز');
    });
  });
});

describe('تنبيه الكوكيز', () => {
  beforeEach(() => localStorage.removeItem(COOKIE_NOTICE_KEY));

  it('يظهر أول زيارة برابط قسم الكوكيز في الخصوصية، ويختفي بعد «حسناً» ولا يعود', async () => {
    renderAt('/');
    const notice = await screen.findByRole('region', { name: 'تنبيه ملفات تعريف الارتباط' });
    expect(
      within(notice).getByRole('link', { name: 'التفاصيل في سياسة الخصوصية' }),
    ).toHaveAttribute('href', '/privacy#privacy-cookies');
    await noAxeViolations();
    await userEvent.click(within(notice).getByRole('button', { name: 'حسناً' }));
    expect(screen.queryByRole('region', { name: 'تنبيه ملفات تعريف الارتباط' })).toBeNull();
    expect(localStorage.getItem(COOKIE_NOTICE_KEY)).toBe(COOKIE_NOTICE_VERSION);
    cleanup();
    renderAt('/universities');
    await screen.findByRole('link', { name: 'جامعة ليدز' });
    expect(screen.queryByRole('region', { name: 'تنبيه ملفات تعريف الارتباط' })).toBeNull();
  });

  it('بالإنجليزية يربط /en/privacy، وصفحة الخصوصية تشرح الكوكيز', async () => {
    renderAt('/en/privacy');
    const notice = await screen.findByRole('region', { name: 'Cookie notice' });
    expect(
      within(notice).getByRole('link', { name: 'Details in our privacy policy' }),
    ).toHaveAttribute('href', '/en/privacy#privacy-cookies');
    expect(screen.getByRole('heading', { name: 'Cookies', level: 2 })).toHaveAttribute(
      'id',
      'privacy-cookies',
    );
  });

  it('إصدار أقدم محفوظ يعيد إظهار التنبيه', async () => {
    localStorage.setItem(COOKIE_NOTICE_KEY, '0');
    renderAt('/');
    expect(
      await screen.findByRole('region', { name: 'تنبيه ملفات تعريف الارتباط' }),
    ).toBeInTheDocument();
  });
});

describe('زر واتساب العائم', () => {
  it('يفتح محادثة بالرقم من الإعدادات ورسالة جاهزة بلغة الصفحة', async () => {
    renderAt('/');
    const ar = await screen.findByRole('link', { name: /^تحدّث معنا على واتساب/ });
    expect(ar).toHaveAttribute(
      'href',
      `https://wa.me/447700900000?text=${encodeURIComponent('مرحباً، أودّ الاستفسار عن الدراسة في الخارج.')}`,
    );
    expect(ar).toHaveAttribute('target', '_blank');
    expect(ar).toHaveAttribute('rel', 'noopener noreferrer');
    await noAxeViolations();
    cleanup();
    await setLang('en');
    renderAt('/en');
    expect(await screen.findByRole('link', { name: /^Chat with us on WhatsApp/ })).toHaveAttribute(
      'href',
      `https://wa.me/447700900000?text=${encodeURIComponent('Hello, I would like to ask about studying abroad.')}`,
    );
  });

  it('الرسالة المخصصة من الإعدادات، والإطفاء يخفي الزر', async () => {
    const withContact = (contact: object) =>
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) =>
          url === '/api/v1/content/site'
            ? Response.json({
                data: {
                  ...SITE,
                  settings: { ...SITE.settings, contact: { ...SITE.settings.contact, ...contact } },
                },
              })
            : url.startsWith('/api/v1/auth/refresh')
              ? new Response(null, { status: 401 })
              : (publicResponse(url) ?? Response.json({ data: [] })),
        ),
      );
    withContact({ whatsappMessageAr: 'أريد موعداً' });
    renderAt('/');
    expect(await screen.findByRole('link', { name: /^تحدّث معنا على واتساب/ })).toHaveAttribute(
      'href',
      `https://wa.me/447700900000?text=${encodeURIComponent('أريد موعداً')}`,
    );
    cleanup();
    withContact({ whatsappButton: false });
    renderAt('/universities');
    await screen.findByRole('link', { name: 'جامعة ليدز' });
    expect(screen.queryByRole('link', { name: /^تحدّث معنا على واتساب/ })).toBeNull();
  });
});
