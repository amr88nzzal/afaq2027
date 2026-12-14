import { z } from 'zod';
import { PROGRAM_LEVELS, PROGRAM_SORTS, SLUG_RE, STUDY_FIELDS, STUDY_MODES } from './catalog';
import type { Lang } from './index';

/**
 * خريطة الموقع العام (المرحلة 7). العربية بلا بادئة والإنجليزية تحت /en، والمسار نفسه
 * يحدد اللغة. يستعملها الخادم (وسوم الصفحة وsitemap) والواجهة (تبديل اللغة) فلا يختلفان.
 */
export type PublicRoute =
  | { name: 'home' }
  | { name: 'universities' }
  | { name: 'university'; slug: string }
  | { name: 'programs' }
  | { name: 'program'; university: string; slug: string }
  | { name: 'shortlist' }
  | { name: 'match' }
  | { name: 'costs' }
  | { name: 'destination'; code: string }
  | { name: 'articles' }
  | { name: 'article'; slug: string }
  | { name: 'page'; slug: string }
  | { name: 'consultation' }
  | { name: 'privacy' };

export type PublicRouteName = PublicRoute['name'];

const STATIC: Record<string, PublicRouteName> = {
  '': 'home',
  universities: 'universities',
  programs: 'programs',
  shortlist: 'shortlist',
  match: 'match',
  costs: 'costs',
  articles: 'articles',
  consultation: 'consultation',
  privacy: 'privacy',
};

const COUNTRY_RE = /^[a-z]{2}$/;

/** يحلل مسار الطلب (بلا الاستعلام) إلى صفحة عامة ولغتها، أو null إن لم يكن صفحة عامة */
export const parsePublicPath = (pathname: string): { lang: Lang; route: PublicRoute } | null => {
  let path = pathname.split(/[?#]/)[0] ?? '';
  let lang: Lang = 'ar';
  if (path === '/en' || path.startsWith('/en/')) {
    lang = 'en';
    path = path.slice(3);
  }
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 0) return { lang, route: { name: 'home' } };
  if (parts.length === 1) {
    const name = STATIC[parts[0]!];
    return name ? { lang, route: { name } as PublicRoute } : null;
  }
  // صفحة التخصص: /universities/{الجامعة}/programs/{التخصص}
  if (parts.length === 4) {
    const [section, uni, sub, program] = parts as [string, string, string, string];
    const ok = (v: string) => SLUG_RE.test(v) && v.length <= 120;
    return section === 'universities' && sub === 'programs' && ok(uni) && ok(program)
      ? { lang, route: { name: 'program', university: uni, slug: program } }
      : null;
  }
  if (parts.length !== 2) return null;
  const [section, raw] = parts as [string, string];
  if (section === 'destinations') {
    return COUNTRY_RE.test(raw) ? { lang, route: { name: 'destination', code: raw } } : null;
  }
  if (!SLUG_RE.test(raw) || raw.length > 120) return null;
  if (section === 'universities') return { lang, route: { name: 'university', slug: raw } };
  if (section === 'articles') return { lang, route: { name: 'article', slug: raw } };
  if (section === 'pages') return { lang, route: { name: 'page', slug: raw } };
  return null;
};

/** يبني مسار الصفحة العامة بلغتها */
export const publicPath = (route: PublicRoute, lang: Lang): string => {
  const prefix = lang === 'en' ? '/en' : '';
  const tail = (() => {
    switch (route.name) {
      case 'home':
        return '';
      case 'university':
        return `/universities/${route.slug}`;
      case 'program':
        return `/universities/${route.university}/programs/${route.slug}`;
      case 'destination':
        return `/destinations/${route.code.toLowerCase()}`;
      case 'article':
        return `/articles/${route.slug}`;
      case 'page':
        return `/pages/${route.slug}`;
      default:
        return `/${route.name}`;
    }
  })();
  return prefix + tail || '/';
};

/** المسار نفسه باللغة الأخرى (لزر تبديل اللغة)، أو null لغير الصفحات العامة */
export const alternatePath = (pathname: string, lang: Lang): string | null => {
  const parsed = parsePublicPath(pathname);
  return parsed ? publicPath(parsed.route, lang) : null;
};

/**
 * عناوين الصفحات الثابتة وأوصافها: مصدر واحد لوسوم الخادم وعنوان المتصفح في الواجهة.
 * {brand} و{country} تُستبدلان عند الاستعمال.
 */
export const PAGE_META: Record<
  Exclude<PublicRouteName, 'university' | 'program' | 'article' | 'page'> | 'notFound',
  Record<Lang, { title: string; description: string }>
> = {
  home: {
    ar: {
      title: '{brand}: القبول الجامعي في بريطانيا وأستراليا ونيوزيلندا',
      description:
        'نرافقك من اختيار الجامعة والتخصص حتى القبول والتأشيرة في بريطانيا وأستراليا ونيوزيلندا. احجز استشارتك المجانية.',
    },
    en: {
      title: '{brand}: University admissions in the UK, Australia and New Zealand',
      description:
        'We guide you from choosing a university and course to your offer and visa in the UK, Australia and New Zealand. Book a free consultation.',
    },
  },
  universities: {
    ar: {
      title: 'دليل الجامعات',
      description: 'ابحث في الجامعات التي نتعامل معها وتخصصاتها ورسومها وشروط القبول فيها.',
    },
    en: {
      title: 'University directory',
      description:
        'Search the universities we work with, their courses, fees and entry requirements.',
    },
  },
  programs: {
    ar: {
      title: 'ابحث عن تخصصك',
      description:
        'ابحث في تخصصات جامعات بريطانيا وأستراليا ونيوزيلندا حسب المرحلة والمجال والرسوم وشرط IELTS وموعد البدء.',
    },
    en: {
      title: 'Find your course',
      description:
        'Search courses at universities in the UK, Australia and New Zealand by level, subject, fees, IELTS and start date.',
    },
  },
  shortlist: {
    ar: {
      title: 'قائمتي ومقارنة التخصصات',
      description:
        'قارن التخصصات التي حفظتها جنباً إلى جنب: الرسوم والمدة وشرط IELTS ومواعيد البدء.',
    },
    en: {
      title: 'My shortlist and course comparison',
      description:
        'Compare your saved courses side by side: fees, duration, IELTS and start dates.',
    },
  },
  match: {
    ar: {
      title: 'اقترح لي تخصصاً',
      description:
        'أدخل معدلك ودرجة IELTS وميزانيتك، واعرف في دقيقة التخصصات المناسبة لك في بريطانيا وأستراليا ونيوزيلندا.',
    },
    en: {
      title: 'Course matcher',
      description:
        'Enter your grades, IELTS score and budget to see, in a minute, the courses that fit you in the UK, Australia and New Zealand.',
    },
  },
  costs: {
    ar: {
      title: 'حاسبة تكاليف الدراسة والمعيشة',
      description:
        'احسب الرسوم ومصاريف المعيشة ورسوم التأشيرة والمبلغ المطلوب إثباته للدراسة في بريطانيا وأستراليا ونيوزيلندا، بأرقام رسمية مؤرخة.',
    },
    en: {
      title: 'Study and living cost calculator',
      description:
        'Estimate tuition, living costs, visa fees and the funds you must show to study in the UK, Australia and New Zealand, using dated official figures.',
    },
  },
  destination: {
    ar: {
      title: 'الدراسة في {country}',
      description: 'كل ما تحتاجه للدراسة في {country}: الجامعات والتخصصات وخطوات القبول.',
    },
    en: {
      title: 'Study in {country}',
      description:
        'Everything you need to study in {country}: universities, courses and admission steps.',
    },
  },
  articles: {
    ar: {
      title: 'المقالات',
      description: 'نصائح وأخبار عن الدراسة في الخارج والقبول الجامعي والتأشيرات.',
    },
    en: {
      title: 'Articles',
      description: 'Tips and news on studying abroad, university admissions and visas.',
    },
  },
  consultation: {
    ar: {
      title: 'احجز استشارة مجانية',
      description: 'اختر موعداً يناسبك مع أحد مستشارينا أو أرسل استفسارك وسنتواصل معك.',
    },
    en: {
      title: 'Book a free consultation',
      description:
        'Pick a time with one of our counselors or send your question and we will reply.',
    },
  },
  privacy: {
    ar: {
      title: 'سياسة الخصوصية',
      description: 'كيف نجمع بياناتك ونستعملها ونحميها، وحقوقك فيها.',
    },
    en: {
      title: 'Privacy policy',
      description: 'How we collect, use and protect your data, and your rights.',
    },
  },
  notFound: {
    ar: { title: 'الصفحة غير موجودة', description: '' },
    en: { title: 'Page not found', description: '' },
  },
};

/** عنوان الصفحة الكامل كما يظهر في المتصفح ونتائج البحث */
export const fullTitle = (title: string, brand: string): string =>
  title.includes(brand) ? title : `${title} | ${brand}`;

/** يقصّ الوصف عند حدود كلمة (محركات البحث تعرض نحو 160 حرفاً) */
export const clipText = (text: string, max = 160): string => {
  const flat = text
    // الروابط والصور في Markdown: يبقى نصها فقط
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*_`>[\]!]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
};

/** رمز اللغة كما يفهمه Open Graph */
export const OG_LOCALE: Record<Lang, string> = { ar: 'ar_AR', en: 'en_GB' };

/** مفتاح فقرة صفحة الوجهة (يكتبها المحرر من شاشة الفقرات): destination.gb */
export const destinationBlockKey = (code: string): string => `destination.${code.toLowerCase()}`;

/** معامل البحث في دليل الجامعات */
export const directorySearchSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional()
    .catch(undefined),
  page: z.coerce.number().int().min(1).max(500).optional().catch(undefined),
});
export type DirectorySearch = z.infer<typeof directorySearchSchema>;

/** معاملات بحث التخصصات في الرابط (تُشارك وتُفهرس صفحة البحث بلا معاملات فقط) */
export const programSearchSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional()
    .catch(undefined),
  level: z.enum(PROGRAM_LEVELS).optional().catch(undefined),
  field: z.enum(STUDY_FIELDS).optional().catch(undefined),
  mode: z.enum(STUDY_MODES).optional().catch(undefined),
  university: z.string().max(120).regex(SLUG_RE).optional().catch(undefined),
  intake: z.coerce.number().int().min(1).max(12).optional().catch(undefined),
  maxFee: z.coerce.number().int().min(0).max(1_000_000).optional().catch(undefined),
  ielts: z.coerce.number().min(4).max(9).multipleOf(0.5).optional().catch(undefined),
  sort: z.enum(PROGRAM_SORTS).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(500).optional().catch(undefined),
});
export type ProgramSearch = z.infer<typeof programSearchSchema>;

/** القائمة المختصرة المشاركة برابط: ?ids=a,b */
export const shortlistSearchSchema = z.object({
  ids: z.string().max(400).optional().catch(undefined),
});

/** الحاسبة من صفحة تخصص: ?program=<id> تملأ الرسوم والمدة والدولة */
export const costsSearchSchema = z.object({
  program: z.string().uuid().optional().catch(undefined),
});
export type CostsSearch = z.infer<typeof costsSearchSchema>;
