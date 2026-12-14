import { describe, expect, it } from 'vitest';
import { parsePublicPath, programSearchSchema, SLUG_RE } from '@afaq/shared';
import { SEO_ARTICLES } from './articles.js';
import { SITE_POSTS } from './site.js';

/** روابط Markdown: [نص](هدف) */
const links = (md: string) => [...md.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]!);
const headings = (md: string) => md.split('\n').filter((l) => l.startsWith('## ')).length;

describe('دفعة مقالات النمو', () => {
  const articleSlugs = new Set(SITE_POSTS.filter((p) => p.kind === 'article').map((p) => p.slug));

  it('تدخل في المحتوى الأولي بمعرّفات صالحة وغير مكررة', () => {
    expect(SEO_ARTICLES.length).toBeGreaterThanOrEqual(6);
    const keys = SITE_POSTS.map((p) => `${p.kind}:${p.slug}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const a of SEO_ARTICLES) {
      expect(SITE_POSTS).toContain(a);
      expect(a.kind).toBe('article');
      expect(a.slug).toMatch(SLUG_RE);
    }
  });

  it.each(SEO_ARTICLES.map((a) => [a.slug, a] as const))(
    '%s: عنوان ووصف بطول يناسب نتائج البحث',
    (_slug, a) => {
      for (const t of [a.titleAr, a.titleEn]) expect(t.length).toBeLessThanOrEqual(90);
      // وصف الصفحة يُقص عند 160 حرفاً؛ نكتبه أقصر كي لا يُقطع
      for (const s of [a.summaryAr, a.summaryEn]) {
        expect(s.length).toBeGreaterThan(60);
        expect(s.length).toBeLessThanOrEqual(160);
      }
    },
  );

  it.each(SEO_ARTICLES.map((a) => [a.slug, a] as const))(
    '%s: النسختان متوازيتان وتذكران المصدر',
    (_slug, a) => {
      expect(headings(a.bodyAr)).toBe(headings(a.bodyEn));
      expect(headings(a.bodyAr)).toBeGreaterThanOrEqual(4);
      expect(a.bodyAr).toMatch(/\*(المصادر|شروط القبول)/);
      expect(a.bodyEn).toMatch(/\*(Sources|Entry requirements)/);
      expect(links(a.bodyAr).length).toBe(links(a.bodyEn).length);
    },
  );

  it.each(SEO_ARTICLES.map((a) => [a.slug, a] as const))(
    '%s: روابط داخلية صحيحة بلغة المقال إلى التخصصات والاستشارة',
    (_slug, a) => {
      for (const [lang, body] of [
        ['ar', a.bodyAr],
        ['en', a.bodyEn],
      ] as const) {
        const targets = links(body);
        expect(targets).toContain(lang === 'en' ? '/en/consultation' : '/consultation');
        // كل مقال يقود إلى بحث التخصصات (الربط الداخلي نحو صفحات التحويل)
        expect(targets.some((t) => /^(\/en)?\/programs\?/.test(t))).toBe(true);
        for (const t of targets) {
          expect(t.startsWith('/'), t).toBe(true);
          const parsed = parsePublicPath(t);
          expect(parsed, t).not.toBeNull();
          expect(parsed!.lang, t).toBe(lang);
          if (parsed!.route.name === 'article') {
            expect(articleSlugs.has(parsed!.route.slug), t).toBe(true);
          }
          if (parsed!.route.name === 'programs') {
            const query = Object.fromEntries(new URLSearchParams(t.split('?')[1] ?? ''));
            const search = programSearchSchema.parse(query);
            // معامل غير صالح يُسقط بصمت في الواجهة؛ نتأكد أنه بقي
            expect(Object.keys(search).sort(), t).toEqual(Object.keys(query).sort());
          }
        }
      }
    },
  );
});
