import { sql } from 'kysely';
import {
  BRAND_NAME,
  clipText,
  fullTitle,
  LANGS,
  mediaUrl,
  PAGE_META,
  parsePublicPath,
  publicPath,
  type Lang,
  type PublicRoute,
  type SiteSettings,
} from '@afaq/shared';
import type { Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { getUniversity, listCountries } from '../catalog/service.js';
import { getPost } from '../content/posts.js';
import { loadSettings } from '../content/site.js';
import { renderHead, type HeadInput } from './head.js';

/** صورة المشاركة حين لا تحدد الإعدادات صورة */
const FALLBACK_IMAGE = '/brand/logo-512.webp';

const pick = (lang: Lang, ar: string | null | undefined, en: string | null | undefined) =>
  (lang === 'en' ? en || ar : ar || en) ?? '';

const fill = (text: string, vars: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');

const pathsOf = (route: PublicRoute): Record<Lang, string> =>
  Object.fromEntries(LANGS.map((l) => [l, publicPath(route, l)])) as Record<Lang, string>;

const isNotFound = (err: unknown) => err instanceof AppError && err.status === 404;

/** يسمح بالفهرسة فقط إن فعّلها مدير النظام من الإعدادات */
export const indexingAllowed = (settings: SiteSettings): boolean =>
  settings.seo.allowIndexing === true;

const organizationLd = (settings: SiteSettings, origin: string, lang: Lang) => {
  const social = Object.values(settings.social).filter((v): v is string => !!v);
  return {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: BRAND_NAME[lang],
    alternateName: BRAND_NAME[lang === 'ar' ? 'en' : 'ar'],
    url: `${origin}${publicPath({ name: 'home' }, lang)}`,
    logo: `${origin}${FALLBACK_IMAGE}`,
    ...(settings.contact.email && { email: settings.contact.email }),
    ...(settings.contact.phone && { telephone: settings.contact.phone }),
    ...(social.length > 0 && { sameAs: social }),
  };
};

/**
 * يحسب وسوم الصفحة لمسار الطلب: الصفحات العامة بعنوانها ووصفها وروابطها البديلة،
 * والعنصر غير الموجود (أو غير المنشور: RLS يخفيه عن الزائر) بعنوان «غير موجودة» وnoindex،
 * وما سواها (الإدارة والبوابة والدخول) باسم الموقع وnoindex دائماً.
 */
export const resolveHead = async (
  ctx: Ctx,
  pathname: string,
  origin: string,
): Promise<{ html: string; status: 200 | 404 }> => {
  const settings = await loadSettings(ctx);
  const parsed = parsePublicPath(pathname);
  const lang: Lang = parsed?.lang ?? 'ar';
  const brand = BRAND_NAME[lang];
  const defaultImage = settings.seo.ogImageMediaId
    ? mediaUrl(settings.seo.ogImageMediaId)
    : FALLBACK_IMAGE;
  const base = {
    origin,
    lang,
    siteName: brand,
    image: defaultImage,
    index: indexingAllowed(settings),
  } satisfies Partial<HeadInput>;

  if (!parsed) {
    return {
      html: renderHead({ ...base, title: brand, description: '', image: null, index: false }),
      status: 200,
    };
  }
  const notFoundHead = () => ({
    html: renderHead({
      ...base,
      title: fullTitle(PAGE_META.notFound[lang].title, brand),
      description: '',
      image: null,
      index: false,
    }),
    status: 404 as const,
  });

  const { route } = parsed;
  const paths = pathsOf(route);
  try {
    switch (route.name) {
      case 'home': {
        const title = pick(lang, settings.seo.titleAr, settings.seo.titleEn);
        const description = pick(lang, settings.seo.descriptionAr, settings.seo.descriptionEn);
        return {
          html: renderHead({
            ...base,
            paths,
            title: title || fill(PAGE_META.home[lang].title, { brand }),
            description: description || PAGE_META.home[lang].description,
            jsonLd: [
              organizationLd(settings, origin, lang),
              {
                '@context': 'https://schema.org',
                '@type': 'WebSite',
                name: brand,
                url: `${origin}${paths[lang]}`,
                inLanguage: lang,
              },
            ],
          }),
          status: 200,
        };
      }
      case 'destination': {
        const country = (await listCountries(ctx, true)).find(
          (c) => c.code === route.code.toUpperCase(),
        );
        if (!country) return notFoundHead();
        const vars = { brand, country: pick(lang, country.nameAr, country.nameEn) };
        return {
          html: renderHead({
            ...base,
            paths,
            title: fullTitle(fill(PAGE_META.destination[lang].title, vars), brand),
            description: fill(PAGE_META.destination[lang].description, vars),
          }),
          status: 200,
        };
      }
      case 'university': {
        const uni = await getUniversity(ctx, { slug: route.slug });
        if (!uni.isPublished) return notFoundHead();
        const name = pick(lang, uni.nameAr, uni.nameEn);
        const city = pick(lang, uni.cityAr, uni.cityEn);
        const description = pick(lang, uni.descriptionAr, uni.descriptionEn);
        const logo = uni.logoMediaId ? mediaUrl(uni.logoMediaId) : null;
        return {
          html: renderHead({
            ...base,
            paths,
            title: fullTitle(name, brand),
            description: clipText(description || `${name}${city ? ` — ${city}` : ''}`),
            image: logo ?? defaultImage,
            jsonLd: [
              {
                '@context': 'https://schema.org',
                '@type': 'CollegeOrUniversity',
                name,
                ...(uni.website && { sameAs: uni.website }),
                ...(logo && { logo: `${origin}${logo}` }),
                address: {
                  '@type': 'PostalAddress',
                  addressCountry: uni.countryCode,
                  ...(city && { addressLocality: city }),
                },
              },
            ],
          }),
          status: 200,
        };
      }
      case 'article':
      case 'page': {
        const post = await getPost(ctx, { kind: route.name, slug: route.slug });
        if (!post.isPublished || !post.publishedAt) return notFoundHead();
        const title = pick(lang, post.titleAr, post.titleEn);
        const summary = pick(lang, post.summaryAr, post.summaryEn);
        const cover = post.coverMediaId ? mediaUrl(post.coverMediaId) : null;
        const isArticle = route.name === 'article';
        return {
          html: renderHead({
            ...base,
            paths,
            type: isArticle ? 'article' : 'website',
            title: fullTitle(title, brand),
            description: clipText(summary || title),
            image: cover ?? defaultImage,
            publishedAt: post.publishedAt,
            modifiedAt: post.updatedAt,
            jsonLd: isArticle
              ? [
                  {
                    '@context': 'https://schema.org',
                    '@type': 'Article',
                    headline: title,
                    inLanguage: lang,
                    datePublished: post.publishedAt,
                    dateModified: post.updatedAt,
                    ...(cover && { image: `${origin}${cover}` }),
                    mainEntityOfPage: `${origin}${paths[lang]}`,
                    publisher: {
                      '@type': 'Organization',
                      name: brand,
                      logo: { '@type': 'ImageObject', url: `${origin}${FALLBACK_IMAGE}` },
                    },
                  },
                ]
              : [],
          }),
          status: 200,
        };
      }
      default: {
        const metaText = PAGE_META[route.name][lang];
        return {
          html: renderHead({
            ...base,
            paths,
            title: fullTitle(metaText.title, brand),
            description: metaText.description,
          }),
          status: 200,
        };
      }
    }
  } catch (err) {
    if (isNotFound(err)) return notFoundHead();
    throw err;
  }
};

const xmlEscape = (s: string) =>
  s.replace(
    /[<>&'"]/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!,
  );

type Entry = { route: PublicRoute; lastmod?: Date | null };

/**
 * sitemap ديناميكي: الصفحات الثابتة والوجهات والجامعات المنشورة والصفحات والمقالات التي حان
 * نشرها. كل رابط بلغتيه مع روابط hreflang البديلة (يفهمها Google في sitemap).
 */
export const buildSitemap = async (ctx: Ctx, origin: string): Promise<string> => {
  const entries: Entry[] = [
    { route: { name: 'home' } },
    { route: { name: 'universities' } },
    { route: { name: 'articles' } },
    { route: { name: 'consultation' } },
    { route: { name: 'privacy' } },
  ];
  for (const c of await listCountries(ctx, true)) {
    entries.push({ route: { name: 'destination', code: c.code.toLowerCase() } });
  }
  const unis = await ctx.trx
    .selectFrom('universities')
    .select(['slug', 'updatedAt'])
    .where('isPublished', '=', true)
    .orderBy('slug')
    .execute();
  for (const u of unis)
    entries.push({ route: { name: 'university', slug: u.slug }, lastmod: u.updatedAt });
  const posts = await ctx.trx
    .selectFrom('posts')
    .select(['kind', 'slug', 'updatedAt'])
    .where('isPublished', '=', true)
    .where('publishedAt', '<=', sql<Date>`now()`)
    .orderBy('kind')
    .orderBy('slug')
    .execute();
  for (const p of posts) {
    entries.push({
      route:
        p.kind === 'article' ? { name: 'article', slug: p.slug } : { name: 'page', slug: p.slug },
      lastmod: p.updatedAt,
    });
  }

  const urls: string[] = [];
  for (const e of entries) {
    const paths = pathsOf(e.route);
    const alternates = LANGS.map(
      (l) =>
        `    <xhtml:link rel="alternate" hreflang="${l}" href="${xmlEscape(origin + paths[l])}"/>`,
    ).join('\n');
    for (const l of LANGS) {
      urls.push(
        [
          '  <url>',
          `    <loc>${xmlEscape(origin + paths[l])}</loc>`,
          ...(e.lastmod ? [`    <lastmod>${new Date(e.lastmod).toISOString()}</lastmod>`] : []),
          alternates,
          '  </url>',
        ].join('\n'),
      );
    }
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
};

/** robots.txt: يمنع كل شيء ما لم تُفعَّل الفهرسة، ويستثني الإدارة والبوابة والـ API دائماً */
export const buildRobots = (settings: SiteSettings, origin: string): string =>
  indexingAllowed(settings)
    ? [
        'User-agent: *',
        'Disallow: /admin',
        'Disallow: /portal',
        'Disallow: /api/',
        'Disallow: /account',
        '',
        `Sitemap: ${origin}/sitemap.xml`,
        '',
      ].join('\n')
    : ['User-agent: *', 'Disallow: /', ''].join('\n');
