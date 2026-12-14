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
  type ProgramLevel,
  type PublicRoute,
  type SiteSettings,
} from '@afaq/shared';
import type { Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { getPublicProgram, getUniversity, listCountries } from '../catalog/service.js';
import { getPost } from '../content/posts.js';
import { loadSettings } from '../content/site.js';
import { absoluteUrl, renderHead, type HeadInput } from './head.js';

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

/** اسم المرحلة في البيانات المنظّمة (مطابق لترجمة الواجهة catalog.levels) */
const LEVEL_LABEL: Record<ProgramLevel, Record<Lang, string>> = {
  foundation: { ar: 'سنة تأسيسية', en: 'Foundation' },
  diploma: { ar: 'دبلوم', en: 'Diploma' },
  bachelor: { ar: 'بكالوريوس', en: "Bachelor's" },
  master: { ar: 'ماجستير', en: "Master's" },
  phd: { ar: 'دكتوراه', en: 'PhD' },
};

const breadcrumbLd = (origin: string, lang: Lang, items: [string, string][]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [[BRAND_NAME[lang], publicPath({ name: 'home' }, lang)], ...items].map(
    ([name, path], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: `${origin}${path}`,
    }),
  ),
});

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
              breadcrumbLd(origin, lang, [
                [PAGE_META.universities[lang].title, publicPath({ name: 'universities' }, lang)],
                [name, paths[lang]],
              ]),
            ],
          }),
          status: 200,
        };
      }
      case 'program': {
        const p = await getPublicProgram(ctx, route.university, route.slug);
        const name = pick(lang, p.nameAr, p.nameEn);
        const uniName = pick(lang, p.university.nameAr, p.university.nameEn);
        const level = LEVEL_LABEL[p.level][lang];
        const description = pick(lang, p.descriptionAr, p.descriptionEn);
        const title = lang === 'ar' ? `${name} في ${uniName}` : `${name} at ${uniName}`;
        const logo = p.university.logoMediaId ? mediaUrl(p.university.logoMediaId) : null;
        const uniUrl = `${origin}${publicPath({ name: 'university', slug: p.university.slug }, lang)}`;
        return {
          html: renderHead({
            ...base,
            paths,
            title: fullTitle(title, brand),
            description: clipText(description || `${level} · ${title}`),
            image: logo ?? defaultImage,
            jsonLd: [
              {
                '@context': 'https://schema.org',
                '@type': 'Course',
                name,
                description: clipText(description || `${level} · ${title}`, 500),
                inLanguage: 'en',
                educationalLevel: level,
                url: `${origin}${paths[lang]}`,
                provider: {
                  '@type': 'CollegeOrUniversity',
                  name: uniName,
                  url: uniUrl,
                  address: { '@type': 'PostalAddress', addressCountry: p.university.countryCode },
                },
                ...(p.tuitionFee != null &&
                  p.currency && {
                    offers: {
                      '@type': 'Offer',
                      category: 'Paid',
                      price: p.tuitionFee,
                      priceCurrency: p.currency,
                    },
                  }),
                hasCourseInstance: {
                  '@type': 'CourseInstance',
                  courseMode: p.studyMode === 'online' ? 'Online' : 'Onsite',
                  ...(p.durationMonths && { courseWorkload: `P${p.durationMonths}M` }),
                },
              },
              breadcrumbLd(origin, lang, [
                [PAGE_META.programs[lang].title, publicPath({ name: 'programs' }, lang)],
                [uniName, publicPath({ name: 'university', slug: p.university.slug }, lang)],
                [name, paths[lang]],
              ]),
            ],
          }),
          status: 200,
        };
      }
      case 'shortlist': {
        // قائمة شخصية في متصفح الزائر: لا تُفهرس أبداً
        const metaText = PAGE_META.shortlist[lang];
        return {
          html: renderHead({
            ...base,
            paths,
            index: false,
            title: fullTitle(metaText.title, brand),
            description: metaText.description,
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
                    ...(summary && { description: clipText(summary) }),
                    inLanguage: lang,
                    datePublished: post.publishedAt,
                    dateModified: post.updatedAt,
                    // Google يطلب صورة للمقال في النتائج الغنية: الغلاف أو صورة الموقع الافتراضية
                    image: absoluteUrl(origin, cover ?? defaultImage),
                    mainEntityOfPage: `${origin}${paths[lang]}`,
                    // الكاتب هو الجهة (فريق المستشارين)، لا أسماء أشخاص غير موثّقة
                    author: {
                      '@type': 'Organization',
                      name: brand,
                      url: `${origin}${publicPath({ name: 'home' }, lang)}`,
                    },
                    publisher: {
                      '@type': 'Organization',
                      name: brand,
                      logo: { '@type': 'ImageObject', url: `${origin}${FALLBACK_IMAGE}` },
                    },
                  },
                  breadcrumbLd(origin, lang, [
                    [PAGE_META.articles[lang].title, publicPath({ name: 'articles' }, lang)],
                    [title, paths[lang]],
                  ]),
                ]
              : [breadcrumbLd(origin, lang, [[title, paths[lang]]])],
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
    { route: { name: 'programs' } },
    { route: { name: 'match' } },
    { route: { name: 'costs' } },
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
  const programs = await ctx.trx
    .selectFrom('programs as p')
    .innerJoin('universities as u', 'u.id', 'p.universityId')
    .select(['u.slug as university', 'p.slug', 'p.updatedAt'])
    .where('p.isPublished', '=', true)
    .where('u.isPublished', '=', true)
    .orderBy('u.slug')
    .orderBy('p.slug')
    .execute();
  for (const p of programs) {
    entries.push({
      route: { name: 'program', university: p.university, slug: p.slug },
      lastmod: p.updatedAt,
    });
  }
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
