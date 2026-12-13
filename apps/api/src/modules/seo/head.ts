import { LANGS, OG_LOCALE, type Lang } from '@afaq/shared';

/**
 * بناء وسوم <head> للصفحة العامة نصاً جاهزاً للحقن. دالة نقية بلا قاعدة بيانات كي تُختبر
 * وحدها: كل قيمة تمر بالتهريب، وJSON-LD يُهرَّب فيه < و> و& حتى لا يُغلق الوسم من داخل النص.
 */
export type HeadInput = {
  /** أصل الموقع بلا / أخيرة: https://afaq2027.amrodev.com */
  origin: string;
  lang: Lang;
  siteName: string;
  title: string;
  description: string;
  /** مسار الصفحة بكل لغة؛ غيابه = صفحة بلا رابط قانوني (غير عامة أو غير موجودة) */
  paths?: Record<Lang, string> | null;
  /** مسار الصورة أو رابطها المطلق */
  image?: string | null;
  type?: 'website' | 'article';
  index: boolean;
  publishedAt?: string | null;
  modifiedAt?: string | null;
  jsonLd?: Record<string, unknown>[];
};

const ESC: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c]!);

/** JSON داخل <script>: لا يُسمح بـ </script> ولا بفواصل الأسطر التي تكسر JavaScript القديم */
export const safeJson = (value: unknown): string =>
  JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

export const absoluteUrl = (origin: string, pathOrUrl: string): string =>
  /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${origin}${pathOrUrl}`;

export const renderHead = (h: HeadInput): string => {
  const out: string[] = [];
  const meta = (name: string, content: string | null | undefined) => {
    if (content) out.push(`<meta name="${name}" content="${escapeHtml(content)}" />`);
  };
  const prop = (property: string, content: string | null | undefined) => {
    if (content) out.push(`<meta property="${property}" content="${escapeHtml(content)}" />`);
  };

  out.push(`<title>${escapeHtml(h.title)}</title>`);
  meta('description', h.description);
  meta('robots', h.index ? 'index, follow' : 'noindex, nofollow');

  const url = h.paths ? absoluteUrl(h.origin, h.paths[h.lang]) : null;
  if (h.paths && url) {
    out.push(`<link rel="canonical" href="${escapeHtml(url)}" />`);
    for (const l of LANGS) {
      const href = escapeHtml(absoluteUrl(h.origin, h.paths[l]));
      out.push(`<link rel="alternate" hreflang="${l}" href="${href}" />`);
    }
    // العربية لغة الموقع الافتراضية
    out.push(
      `<link rel="alternate" hreflang="x-default" href="${escapeHtml(absoluteUrl(h.origin, h.paths.ar))}" />`,
    );
  }

  prop('og:site_name', h.siteName);
  prop('og:type', h.type ?? 'website');
  prop('og:title', h.title);
  prop('og:description', h.description);
  prop('og:url', url);
  prop('og:locale', OG_LOCALE[h.lang]);
  for (const l of LANGS) if (l !== h.lang) prop('og:locale:alternate', OG_LOCALE[l]);
  const image = h.image ? absoluteUrl(h.origin, h.image) : null;
  prop('og:image', image);
  if (h.type === 'article') {
    prop('article:published_time', h.publishedAt);
    prop('article:modified_time', h.modifiedAt);
  }
  meta('twitter:card', image ? 'summary_large_image' : 'summary');

  for (const ld of h.jsonLd ?? []) {
    out.push(`<script type="application/ld+json">${safeJson(ld)}</script>`);
  }
  return out.join('\n    ');
};
