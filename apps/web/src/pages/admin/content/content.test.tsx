import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BlockRow,
  MediaRow,
  Me,
  Permission,
  PostDetail,
  PostRow,
  SiteSettings,
} from '@afaq/shared';
import { MantineProvider } from '@mantine/core';
import { App } from '../../../App';
import { theme } from '../../../theme';
import { authStore } from '../../../auth/store';
import { Markdown } from '../../../features/content/Markdown';
import { setLang } from '../../../i18n';
import { createAppRouter } from '../../../routes';
import { postStatus } from './PostsPage';
import { toLocalInput } from './PostEditorPage';

const me = (permissions: Permission[]): Me => ({
  id: 'u1',
  kind: 'staff',
  email: 'ed@afaq.test',
  fullName: 'محرر',
  mustChangePassword: false,
  locale: 'ar',
  emailVerified: true,
  totpEnabled: true,
  mfaSetupRequired: false,
  permissions,
});

const about: PostDetail = {
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'page',
  slug: 'about-us',
  titleAr: 'من نحن',
  titleEn: 'About Us',
  summaryAr: null,
  summaryEn: null,
  bodyAr: '## قصتنا\n\nنساعد **الطلاب**.',
  bodyEn: null,
  coverMediaId: null,
  isPublished: true,
  publishedAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-12T10:00:00Z',
  updatedByName: 'محرر',
};
const logo: MediaRow = {
  id: '33333333-3333-4333-8333-333333333333',
  fileName: 'leeds.webp',
  mimeType: 'image/webp',
  width: 400,
  height: 200,
  sizeBytes: 12_000,
  altAr: 'شعار ليدز',
  altEn: null,
  usageCount: 0,
  createdAt: '2026-12-12T10:00:00Z',
};
const usedLogo: MediaRow = {
  ...logo,
  id: '44444444-4444-4444-8444-444444444444',
  fileName: 'used.webp',
  usageCount: 2,
};
const hero: BlockRow = {
  id: '55555555-5555-4555-8555-555555555555',
  key: 'home.hero',
  titleAr: null,
  titleEn: null,
  bodyAr: null,
  bodyEn: null,
  mediaId: null,
  linkUrl: null,
  linkLabelAr: null,
  linkLabelEn: null,
  isActive: false,
  sortOrder: 1,
  updatedAt: '2026-12-12T10:00:00Z',
};
const partners: BlockRow = {
  ...hero,
  id: '66666666-6666-4666-8666-666666666666',
  key: 'home.partners',
};
const settings: SiteSettings = {
  contact: { email: 'info@afaq.test', phone: null },
  social: {},
  seo: {},
  analytics: {},
  conversion: {},
};

let user: Me;
const calls: { url: string; method: string; body?: unknown }[] = [];

const renderAt = (path: string) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App router={createAppRouter(history)} />);
  return history;
};

beforeEach(async () => {
  authStore.reset();
  calls.length = 0;
  user = me(['content.manage', 'universities.read', 'universities.manage']);
  await setLang('ar');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const isJson = typeof init?.body === 'string';
      calls.push({ url, method, body: isJson ? JSON.parse(String(init.body)) : init?.body });
      if (url.startsWith('/api/v1/auth/refresh')) {
        return Response.json({ data: { accessToken: 'tok', expiresIn: 900, user } });
      }
      if (url === '/api/v1/admin/posts' && method === 'POST') {
        return Response.json({ data: { id: about.id, slug: about.slug } }, { status: 201 });
      }
      if (url.startsWith(`/api/v1/admin/posts/${about.id}`)) {
        return method === 'GET'
          ? Response.json({ data: about })
          : new Response(null, { status: 204 });
      }
      if (url.startsWith('/api/v1/admin/posts')) {
        const row: PostRow & Partial<PostDetail> = { ...about };
        delete row.bodyAr;
        delete row.bodyEn;
        return Response.json({ data: [row], meta: { total: 1 } });
      }
      if (url === '/api/v1/admin/media' && method === 'POST') {
        return Response.json(
          { data: { ...logo, id: '77777777-7777-4777-8777-777777777777' } },
          { status: 201 },
        );
      }
      if (url.startsWith('/api/v1/admin/media')) {
        if (method !== 'GET') return new Response(null, { status: 204 });
        return Response.json({ data: [logo, usedLogo], meta: { total: 2 } });
      }
      if (url.startsWith('/api/v1/admin/blocks')) {
        if (method !== 'GET') return new Response(null, { status: method === 'POST' ? 201 : 204 });
        return Response.json({ data: [hero, partners] });
      }
      if (url.startsWith('/api/v1/admin/settings')) {
        if (method === 'PUT') return new Response(null, { status: 204 });
        return Response.json({ data: settings });
      }
      if (url.startsWith('/api/v1/admin/countries')) return Response.json({ data: [] });
      return Response.json({ data: { status: 'ok', checks: { db: 'up' } } });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('الصفحات والمقالات', () => {
  it('القائمة تعرض الصفحة وحالتها، والقائمة الجانبية فيها أقسام المحتوى', async () => {
    renderAt('/admin/pages');
    expect(await screen.findByRole('link', { name: 'من نحن' })).toBeInTheDocument();
    expect(screen.getByText('منشور', { selector: '.mantine-Badge-label' })).toBeInTheDocument();
    for (const name of ['الصفحات', 'المقالات', 'فقرات الموقع', 'مكتبة الوسائط']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    // الإعدادات لمدير النظام فقط
    expect(screen.queryByRole('link', { name: 'إعدادات الموقع' })).not.toBeInTheDocument();
  });

  it('المقالات تطلب النوع article من الخادم', async () => {
    renderAt('/admin/articles');
    await screen.findByRole('heading', { name: 'المقالات' });
    await waitFor(() => expect(calls.some((c) => c.url.includes('kind=article'))).toBe(true));
  });

  it('إنشاء صفحة يرسل النوع والحقول بلا معرّف فارغ، ثم ينتقل إليها', async () => {
    const history = renderAt('/admin/pages/new');
    await userEvent.type(await screen.findByLabelText(/العنوان بالعربية/), 'من نحن');
    await userEvent.click(screen.getByRole('tab', { name: 'الإنجليزية' }));
    await userEvent.type(screen.getByLabelText(/العنوان بالإنجليزية/), 'About Us');
    await userEvent.click(screen.getByRole('switch', { name: 'منشور في الموقع' }));
    await userEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    await waitFor(() => expect(history.location.pathname).toBe(`/admin/pages/${about.id}`));
    const post = calls.find((c) => c.method === 'POST' && c.url === '/api/v1/admin/posts');
    expect(post?.body).toMatchObject({
      kind: 'page',
      titleAr: 'من نحن',
      titleEn: 'About Us',
      isPublished: true,
      publishedAt: null,
      coverMediaId: null,
    });
    expect(post?.body).not.toHaveProperty('slug');
  });

  it('المعاينة تعرض Markdown، والتعديل يرسل PATCH', async () => {
    renderAt(`/admin/pages/${about.id}`);
    expect(await screen.findByRole('heading', { name: 'من نحن', level: 1 })).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('radio', { name: 'معاينة' })[0]!);
    expect(await screen.findByRole('heading', { name: 'قصتنا' })).toBeInTheDocument();
    expect(screen.getByText('الطلاب').tagName).toBe('STRONG');
    await userEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    await waitFor(() => {
      const patch = calls.find((c) => c.method === 'PATCH');
      expect(patch?.url).toBe(`/api/v1/admin/posts/${about.id}`);
      expect(patch?.body).toMatchObject({ slug: 'about-us', bodyAr: about.bodyAr });
      expect(patch?.body).not.toHaveProperty('kind');
    });
  });

  it('اختيار صورة الغلاف من المكتبة', async () => {
    renderAt(`/admin/pages/${about.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'اختيار صورة: صورة الغلاف' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(
      await within(dialog).findByRole('button', { name: 'اختيار: leeds.webp' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('img', { name: 'صورة الغلاف' })).toHaveAttribute(
      'src',
      `/api/v1/media/${logo.id}`,
    );
    await userEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
        coverMediaId: logo.id,
      }),
    );
  });

  it('الحذف يطلب تأكيداً', async () => {
    const history = renderAt(`/admin/pages/${about.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'حذف' }));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'حذف' }));
    await waitFor(() => expect(history.location.pathname).toBe('/admin/pages'));
    expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith(about.id))).toBe(true);
  });

  it('لا مخالفات axe في المحرر', async () => {
    renderAt(`/admin/pages/${about.id}`);
    await screen.findByRole('heading', { name: 'من نحن', level: 1 });
    await waitFor(async () => {
      const result = await axe.run(document.body, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.html)])).toEqual([]);
    });
  });

  it('محرر الجامعات بلا content.manage ممنوع من المحتوى ويرى المكتبة', async () => {
    user = me(['universities.read', 'universities.manage']);
    renderAt('/admin/pages');
    expect(await screen.findByText('لا تملك صلاحية الوصول إلى هذه الصفحة.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'مكتبة الوسائط' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'الصفحات' })).not.toBeInTheDocument();
  });
});

describe('مكتبة الوسائط', () => {
  it('تعرض الصور والاستعمال، والمستعملة بلا زر حذف', async () => {
    renderAt('/admin/media');
    const card = await screen.findByRole('article', { name: 'leeds.webp' });
    expect(within(card).getByRole('img', { name: 'شعار ليدز' })).toBeInTheDocument();
    expect(within(card).getByText('غير مستعملة')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'حذف: leeds.webp' })).toBeInTheDocument();
    const used = screen.getByRole('article', { name: 'used.webp' });
    expect(within(used).getByText('مستعملة في 2 موضع')).toBeInTheDocument();
    expect(within(used).queryByRole('button', { name: /^حذف/ })).not.toBeInTheDocument();
  });

  it('الرفع يرسل الملف خاماً باسمه', async () => {
    renderAt('/admin/media');
    await screen.findByRole('article', { name: 'leeds.webp' });
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    expect(input.accept).toContain('image/svg+xml');
    await userEvent.upload(input, new File(['png'], 'شعار.png', { type: 'image/png' }));
    await waitFor(() => {
      const post = calls.find((c) => c.method === 'POST' && c.url === '/api/v1/admin/media');
      expect(post).toBeTruthy();
    });
    expect(await screen.findByText('تم رفع 1 صورة')).toBeInTheDocument();
  });

  it('تعديل النص البديل', async () => {
    renderAt('/admin/media');
    await userEvent.click(await screen.findByRole('button', { name: 'تفاصيل: leeds.webp' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('النص البديل بالإنجليزية'), 'Leeds logo');
    await userEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    await waitFor(() => {
      const patch = calls.find((c) => c.method === 'PATCH');
      expect(patch?.url).toBe(`/api/v1/admin/media/${logo.id}`);
      expect(patch?.body).toEqual({ altAr: 'شعار ليدز', altEn: 'Leeds logo' });
    });
  });

  it('محرر الجامعات لا يحذف من المكتبة', async () => {
    user = me(['universities.read', 'universities.manage']);
    renderAt('/admin/media');
    await screen.findByRole('article', { name: 'leeds.webp' });
    expect(screen.queryByRole('button', { name: /^حذف/ })).not.toBeInTheDocument();
  });
});

describe('الفقرات', () => {
  it('المزروعة بلا حذف، والتعديل لا يرسل المفتاح', async () => {
    renderAt('/admin/blocks');
    await screen.findByText('home.hero');
    expect(screen.queryByRole('button', { name: 'حذف: home.hero' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'حذف: home.partners' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'تعديل: home.hero' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText(/المفتاح/)).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText('العنوان بالعربية'), 'ادرس في الخارج');
    await userEvent.click(within(dialog).getByRole('switch', { name: 'مفعّلة في الموقع' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    await waitFor(() => {
      const patch = calls.find((c) => c.method === 'PATCH');
      expect(patch?.url).toBe(`/api/v1/admin/blocks/${hero.id}`);
      expect(patch?.body).toMatchObject({ titleAr: 'ادرس في الخارج', isActive: true });
      expect(patch?.body).not.toHaveProperty('key');
    });
  });
});

describe('إعدادات الموقع', () => {
  it('المحرر ممنوع', async () => {
    renderAt('/admin/settings');
    expect(await screen.findByText('لا تملك صلاحية الوصول إلى هذه الصفحة.')).toBeInTheDocument();
  });

  it('مدير الإعدادات يحفظ مجموعة التواصل كاملة', async () => {
    user = me(['settings.manage']);
    renderAt('/admin/settings');
    const email = await screen.findByLabelText('البريد الإلكتروني');
    expect(email).toHaveValue('info@afaq.test');
    await userEvent.type(screen.getByLabelText(/^الهاتف/), '+44 20 1234 5678');
    await userEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    await waitFor(() => {
      const put = calls.find((c) => c.method === 'PUT');
      expect(put?.url).toBe('/api/v1/admin/settings/contact');
      expect(put?.body).toMatchObject({ email: 'info@afaq.test', phone: '+44 20 1234 5678' });
    });
  });

  it('بالإنجليزية تظهر التبويبات بالإنجليزية واتجاه LTR', async () => {
    user = me(['settings.manage']);
    await setLang('en');
    renderAt('/admin/settings');
    expect(await screen.findByRole('tab', { name: 'Search and sharing' })).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('ltr');
  });
});

describe('أدوات', () => {
  it('postStatus يميّز المسودة والمجدول والمنشور', () => {
    const now = Date.parse('2026-12-13T00:00:00Z');
    expect(postStatus({ isPublished: false, publishedAt: null }, now)).toBe('draft');
    expect(postStatus({ isPublished: true, publishedAt: '2026-12-14T00:00:00Z' }, now)).toBe(
      'scheduled',
    );
    expect(postStatus({ isPublished: true, publishedAt: '2026-12-12T00:00:00Z' }, now)).toBe(
      'published',
    );
  });

  it('toLocalInput يعيد صيغة datetime-local', () => {
    expect(toLocalInput(null)).toBe('');
    expect(toLocalInput('2026-12-13T10:05:00Z')).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it('Markdown يتجاهل HTML الخام والروابط الخطرة', () => {
    render(
      <MantineProvider theme={theme}>
        <Markdown>
          {'<script>alert(1)</script>\n\n[x](javascript:alert(1)) [ok](https://a.test)'}
        </Markdown>
      </MantineProvider>,
    );
    expect(document.querySelector('script')).toBeNull();
    expect(screen.getByText('x').getAttribute('href') ?? '').toBe('');
    expect(screen.getByRole('link', { name: 'ok' })).toHaveAttribute('href', 'https://a.test');
  });
});
