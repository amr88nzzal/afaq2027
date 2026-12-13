import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  acceptableLicense,
  creditsMarkdown,
  fetchCommonsImages,
  IMAGE_TARGETS,
  readCredits,
  suitable,
  type ImageTarget,
} from './commons.js';

describe('تراخيص الصور', () => {
  it('يقبل CC0 والملك العام وCC BY/BY-SA ويرفض NC وND', () => {
    for (const ok of [
      'CC0',
      'Public domain',
      'PD-self',
      'CC BY 2.0',
      'CC BY-SA 4.0',
      'CC BY-SA 3.0',
    ]) {
      expect(acceptableLicense(ok), ok).toBe(true);
    }
    for (const bad of ['CC BY-NC 2.0', 'CC BY-NC-SA 4.0', 'CC BY-ND 2.0', 'Fair use', '', 'GFDL']) {
      expect(acceptableLicense(bad), bad).toBe(false);
    }
  });

  it('الصورة المقبولة أفقية بعرض كافٍ', () => {
    const base = { mime: 'image/jpeg', width: 2000, height: 1300, license: 'CC BY-SA 4.0' };
    expect(suitable(base)).toBe(true);
    expect(suitable({ ...base, height: 2600 })).toBe(false);
    expect(suitable({ ...base, width: 800, height: 500 })).toBe(false);
    expect(suitable({ ...base, mime: 'image/tiff' })).toBe(false);
  });

  it('لكل جامعة مستوردة ووجهة هدف صورة واحد', () => {
    const files = IMAGE_TARGETS.map((t) => t.file);
    expect(new Set(files).size).toBe(files.length);
    expect(files.filter((f) => f.startsWith('universities/'))).toHaveLength(10);
  });
});

describe('تنزيل صور Commons', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'afaq-commons-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const info = (title: string, license: string, width = 2400, height = 1600) => ({
    title,
    imageinfo: [
      {
        thumburl: `https://upload.example/${encodeURIComponent(title)}`,
        url: 'https://upload.example/original',
        descriptionurl: `https://commons.wikimedia.org/wiki/${title.replace(/ /g, '_')}`,
        width,
        height,
        mime: 'image/jpeg',
        extmetadata: {
          LicenseShortName: { value: license },
          LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' },
          Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Jo">Jo Example</a>' },
        },
      },
    ],
  });

  it('يتخطى المرشح غير المرخص ويلجأ للبحث، ويحفظ الصورة والنسبة، ولا يعيد التنزيل', async () => {
    const calls: string[] = [];
    const fakeFetch = (async (input: string | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith('https://upload.example/')) return new Response(Buffer.from('JPEGDATA'));
      const q = new URL(url).searchParams;
      if (q.get('list') === 'search') {
        return Response.json({ query: { search: [{ title: 'File:Found campus.jpg' }] } });
      }
      const titles = q.get('titles')!.split('|');
      return Response.json({
        query: {
          pages: titles.map((t) =>
            t === 'File:Picked.jpg' ? info(t, 'CC BY-NC 2.0') : info(t, 'CC BY-SA 4.0'),
          ),
        },
      });
    }) as typeof fetch;
    const targets: ImageTarget[] = [
      {
        file: 'universities/test-university',
        subjectAr: 'جامعة تجريبية',
        subjectEn: 'Test University',
        titles: ['Picked.jpg'],
        searches: ['test campus'],
      },
    ];

    const r = await fetchCommonsImages(dir, { fetchImpl: fakeFetch, targets, delayMs: 0 });
    expect(r.missing).toEqual([]);
    expect(r.downloaded[0]).toMatchObject({
      title: 'Found campus.jpg',
      author: 'Jo Example',
      license: 'CC BY-SA 4.0',
    });
    expect((await stat(join(dir, 'universities', 'test-university.jpg'))).size).toBe(8);
    expect(await readCredits(dir)).toHaveLength(1);

    calls.length = 0;
    const again = await fetchCommonsImages(dir, {
      fetchImpl: fakeFetch,
      targets,
      delayMs: 0,
    });
    expect(again.downloaded).toEqual([]);
    expect(calls).toEqual([]);
    expect(JSON.parse(await readFile(join(dir, 'credits.json'), 'utf8'))).toHaveLength(1);
  });

  it('يعيد المحاولة عند 429، ويستبدل صورة موضوعها غير مقبول أو حذفها المراجع', async () => {
    let throttled = 1;
    const fakeFetch = (async (input: string | URL) => {
      const url = String(input);
      if (url.startsWith('https://upload.example/')) return new Response(Buffer.from('IMG'));
      if (throttled-- > 0)
        return new Response('', { status: 429, headers: { 'retry-after': '0' } });
      const q = new URL(url).searchParams;
      if (q.get('list') === 'search') {
        return Response.json({
          query: {
            search: [{ title: 'File:Gromit sculpture at campus.jpg' }, { title: 'File:Hall.jpg' }],
          },
        });
      }
      const titles = q.get('titles')!.split('|');
      return Response.json({ query: { pages: titles.map((t) => info(t, 'CC BY 2.0')) } });
    }) as typeof fetch;
    const targets: ImageTarget[] = [
      { file: 'universities/a', subjectAr: 'أ', subjectEn: 'A', titles: [], searches: ['a'] },
      { file: 'universities/b', subjectAr: 'ب', subjectEn: 'B', titles: [], searches: ['b'] },
    ];
    // نسبة قديمة لتمثال (من نسخة سابقة) وأخرى حُذف ملفها
    await writeFile(
      join(dir, 'credits.json'),
      JSON.stringify([
        { file: 'universities/a', title: 'Gromit sculpture.jpg' },
        { file: 'universities/b', title: 'Deleted.jpg' },
      ]),
    );
    const r = await fetchCommonsImages(dir, { fetchImpl: fakeFetch, targets, delayMs: 0 });
    expect(r.missing).toEqual([]);
    expect(r.downloaded.map((d) => d.title)).toEqual(['Hall.jpg', 'Hall.jpg']);
  });

  it('صفحة المصادر تذكر الموضوع والمؤلف والترخيص بلغتها', () => {
    const credits = [
      {
        file: 'universities/x',
        subjectAr: 'جامعة س',
        subjectEn: 'X University',
        title: 'X [campus].jpg',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:X.jpg',
        author: 'Jo',
        license: 'CC BY 2.0',
        licenseUrl: 'https://creativecommons.org/licenses/by/2.0',
      },
    ];
    expect(creditsMarkdown(credits, 'ar')).toContain('**جامعة س**: [X \\[campus\\].jpg]');
    expect(creditsMarkdown(credits, 'en')).toContain(
      '— Jo, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0)',
    );
  });
});
