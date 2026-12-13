import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/**
 * صور حقيقية بترخيص مفتوح من Wikimedia Commons. لكل هدف ملفات مرشحة اختيرت يدوياً ثم بحث
 * احتياطي؛ الترخيص يُتحقق منه وقت التشغيل من بيانات Commons نفسها، ولا يُقبل إلا CC0 أو الملك
 * العام أو CC BY / CC BY-SA (بلا NC ولا ND). النسبة (المؤلف والترخيص والرابط) تُحفظ في
 * credits.json وتنشرها seed-site-content في صفحة «مصادر الصور».
 */
export type ImageTarget = {
  /** المسار داخل مجلد الصور بلا امتداد: universities/<slug> أو blocks/<key> */
  file: string;
  subjectAr: string;
  subjectEn: string;
  titles: string[];
  search: string;
};

export type ImageCredit = {
  file: string;
  subjectAr: string;
  subjectEn: string;
  title: string;
  pageUrl: string;
  author: string;
  license: string;
  licenseUrl: string | null;
};

export const CREDITS_FILE = 'credits.json';

const uni = (slug: string, ar: string, en: string, titles: string[], search: string) => ({
  file: `universities/${slug}`,
  subjectAr: ar,
  subjectEn: en,
  titles,
  search,
});

export const IMAGE_TARGETS: ImageTarget[] = [
  uni(
    'university-of-manchester',
    'جامعة مانشستر',
    'University of Manchester',
    ['The University Of Manchester Whitworth Hall.jpg'],
    'University of Manchester Whitworth Building Oxford Road',
  ),
  uni(
    'university-of-edinburgh',
    'جامعة إدنبرة',
    'University of Edinburgh',
    ['Old College, University of Edinburgh (24923171570).jpg'],
    'Old College University of Edinburgh',
  ),
  uni(
    'university-of-bristol',
    'جامعة بريستول',
    'University of Bristol',
    ['Wills Memorial Building from road during day.jpg'],
    'Wills Memorial Building Bristol',
  ),
  uni(
    'university-of-leeds',
    'جامعة ليدز',
    'University of Leeds',
    ['Parkinson Building, University of Leeds.jpg'],
    'Parkinson Building University of Leeds',
  ),
  uni(
    'university-of-birmingham',
    'جامعة برمنغهام',
    'University of Birmingham',
    [
      'BirminghamUniversityChancellorsCourt.jpg',
      'The University of Birmingham Clocktower - geograph.org.uk - 444013.jpg',
    ],
    'University of Birmingham Chancellor Court Edgbaston',
  ),
  uni(
    'university-of-melbourne',
    'جامعة ملبورن',
    'University of Melbourne',
    ['Old Quad colonnade University of Melbourne 2018.jpg'],
    'University of Melbourne Old Quadrangle',
  ),
  uni(
    'university-of-sydney',
    'جامعة سيدني',
    'University of Sydney',
    ['University of Sydney Main Quadrangle.jpg', 'SydneyUniversity FrontLawns.jpg'],
    'University of Sydney Quadrangle',
  ),
  uni(
    'monash-university',
    'جامعة موناش',
    'Monash University',
    [],
    'Monash University Clayton campus',
  ),
  uni(
    'university-of-auckland',
    'جامعة أوكلاند',
    'University of Auckland',
    [],
    'University of Auckland ClockTower',
  ),
  uni(
    'university-of-otago',
    'جامعة أوتاغو',
    'University of Otago',
    ['University of Otago.jpg'],
    'University of Otago Clocktower Dunedin',
  ),
  {
    file: 'blocks/destination.gb',
    subjectAr: 'المملكة المتحدة',
    subjectEn: 'United Kingdom',
    titles: ['Tower Bridge from Shad Thames.jpg'],
    search: 'Tower Bridge London',
  },
  {
    file: 'blocks/destination.au',
    subjectAr: 'أستراليا',
    subjectEn: 'Australia',
    titles: [],
    search: 'Sydney Opera House Harbour Bridge',
  },
  {
    file: 'blocks/destination.nz',
    subjectAr: 'نيوزيلندا',
    subjectEn: 'New Zealand',
    titles: [],
    search: 'Lake Wakatipu Queenstown',
  },
];

const API = 'https://commons.wikimedia.org/w/api.php';
const USER_AGENT = 'afaq-seed-images/1.0 (content seeding; contact via site)';
const MIN_WIDTH = 1000;
const THUMB_WIDTH = 1920;

/** CC0 والملك العام وCC BY/BY-SA فقط؛ أي قيد غير تجاري أو منع تعديل مرفوض */
export const acceptableLicense = (short: string): boolean => {
  const s = short.trim().toLowerCase();
  if (/\b(nc|nd)\b|non-?commercial|no ?deriv/.test(s)) return false;
  return /^(cc0|public domain|pd\b|pd-)/.test(s) || /^cc[ -]by(-sa)?([ -]\d(\.\d)?)?\b/.test(s);
};

const stripHtml = (html: string) =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

type ImageInfo = {
  title: string;
  url: string;
  pageUrl: string;
  width: number;
  height: number;
  mime: string;
  license: string;
  licenseUrl: string | null;
  author: string;
};

type Fetch = typeof fetch;

const api = async (fetchImpl: Fetch, params: Record<string, string>) => {
  const qs = new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  const res = await fetchImpl(`${API}?${qs}`, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`commons api ${res.status}`);
  return (await res.json()) as {
    query?: {
      pages?: {
        title: string;
        missing?: boolean;
        imageinfo?: {
          thumburl?: string;
          url: string;
          descriptionurl: string;
          width: number;
          height: number;
          mime: string;
          extmetadata?: Record<string, { value: string } | undefined>;
        }[];
      }[];
      search?: { title: string }[];
    };
  };
};

const imageInfo = async (fetchImpl: Fetch, titles: string[]): Promise<ImageInfo[]> => {
  if (!titles.length) return [];
  const data = await api(fetchImpl, {
    action: 'query',
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: String(THUMB_WIDTH),
    titles: titles.map((t) => (t.startsWith('File:') ? t : `File:${t}`)).join('|'),
  });
  const byTitle = new Map(
    (data.query?.pages ?? [])
      .filter((p) => !p.missing && p.imageinfo?.[0])
      .map((p) => {
        const ii = p.imageinfo![0]!;
        const meta = ii.extmetadata ?? {};
        return [
          p.title,
          {
            title: p.title,
            url: ii.thumburl ?? ii.url,
            pageUrl: ii.descriptionurl,
            width: ii.width,
            height: ii.height,
            mime: ii.mime,
            license: stripHtml(meta['LicenseShortName']?.value ?? ''),
            licenseUrl: meta['LicenseUrl']?.value ?? null,
            author: stripHtml(meta['Artist']?.value ?? '') || 'Unknown',
          },
        ] as const;
      }),
  );
  // ترتيب المرشحين كما طُلب (المختار يدوياً أولاً)
  return titles
    .map((t) => byTitle.get(t.startsWith('File:') ? t : `File:${t}`))
    .filter((x): x is ImageInfo => Boolean(x));
};

/** صورة أفقية واضحة بترخيص مقبول */
export const suitable = (i: Pick<ImageInfo, 'mime' | 'width' | 'height' | 'license'>) =>
  (i.mime === 'image/jpeg' || i.mime === 'image/png') &&
  i.width >= MIN_WIDTH &&
  i.width >= i.height * 1.2 &&
  acceptableLicense(i.license);

const pick = async (fetchImpl: Fetch, t: ImageTarget): Promise<ImageInfo | null> => {
  const chosen = (await imageInfo(fetchImpl, t.titles)).find(suitable);
  if (chosen) return chosen;
  const found = await api(fetchImpl, {
    action: 'query',
    list: 'search',
    srnamespace: '6',
    srlimit: '15',
    srsearch: `${t.search} filetype:bitmap`,
  });
  const titles = (found.query?.search ?? []).map((s) => s.title);
  return (await imageInfo(fetchImpl, titles)).find(suitable) ?? null;
};

export const readCredits = async (dir: string): Promise<ImageCredit[]> => {
  try {
    return JSON.parse(await readFile(join(dir, CREDITS_FILE), 'utf8')) as ImageCredit[];
  } catch {
    return [];
  }
};

/**
 * ينزّل صورة لكل هدف ليس له صورة في credits.json بعد، ويحدّث credits.json.
 * يُشغَّل حيث يتوفر الإنترنت (الخادم)، ثم seed-site-content --images <dir>.
 */
export const fetchCommonsImages = async (
  dir: string,
  opts: { fetchImpl?: Fetch; targets?: ImageTarget[]; log?: (m: string) => void } = {},
): Promise<{ downloaded: ImageCredit[]; missing: string[] }> => {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const log = opts.log ?? (() => undefined);
  const credits = await readCredits(dir);
  const done = new Set(credits.map((c) => c.file));
  const downloaded: ImageCredit[] = [];
  const missing: string[] = [];
  for (const t of opts.targets ?? IMAGE_TARGETS) {
    if (done.has(t.file)) continue;
    try {
      const img = await pick(fetchImpl, t);
      if (!img) {
        missing.push(t.file);
        log(`no suitable image: ${t.file}`);
        continue;
      }
      const res = await fetchImpl(img.url, { headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) throw new Error(`download ${res.status}`);
      const ext = img.mime === 'image/png' ? 'png' : 'jpg';
      const path = join(dir, `${t.file}.${ext}`);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, Buffer.from(await res.arrayBuffer()));
      const credit: ImageCredit = {
        file: t.file,
        subjectAr: t.subjectAr,
        subjectEn: t.subjectEn,
        title: img.title.replace(/^File:/, ''),
        pageUrl: img.pageUrl,
        author: img.author,
        license: img.license,
        licenseUrl: img.licenseUrl,
      };
      credits.push(credit);
      downloaded.push(credit);
      log(`${t.file}: ${credit.title} (${credit.license}, ${credit.author})`);
    } catch (err) {
      missing.push(t.file);
      log(`failed ${t.file}: ${(err as Error).message}`);
    }
  }
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, CREDITS_FILE), JSON.stringify(credits, null, 2));
  return { downloaded, missing };
};

const mdEscape = (s: string) => s.replace(/([[\]()*_`\\])/g, '\\$1');

/** نص صفحة «مصادر الصور» بلغتين */
export const creditsMarkdown = (credits: ImageCredit[], lang: 'ar' | 'en'): string => {
  const intro =
    lang === 'ar'
      ? 'الصور التالية منشورة بتراخيص مفتوحة على ويكيميديا كومنز، ونشكر أصحابها:'
      : 'The following images are published under open licences on Wikimedia Commons. Our thanks to their authors:';
  const lines = credits.map((c) => {
    const subject = lang === 'ar' ? c.subjectAr : c.subjectEn;
    const license = c.licenseUrl
      ? `[${mdEscape(c.license)}](${c.licenseUrl})`
      : mdEscape(c.license);
    const sep = lang === 'ar' ? '، ' : ', ';
    return `- **${mdEscape(subject)}**: [${mdEscape(c.title)}](${c.pageUrl}) — ${mdEscape(c.author)}${sep}${license}`;
  });
  return [intro, '', ...lines].join('\n');
};
