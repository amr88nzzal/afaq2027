import type { PublicPostSummary, PublicSite } from '@afaq/shared';

/** بيانات الموقع العام في الاختبارات: إعدادات وفقرات ودول وجامعات ومقالات */
export const SITE: PublicSite = {
  settings: {
    contact: { email: 'info@afaq.test', phone: '+44 20 0000 0000', whatsapp: '+447700900000' },
    social: { instagram: 'https://instagram.com/afaq' },
    seo: {},
    analytics: {},
    conversion: {},
  },
  blocks: [],
};
export const COUNTRIES = [
  {
    code: 'GB',
    nameAr: 'المملكة المتحدة',
    nameEn: 'United Kingdom',
    currency: 'GBP',
    sortOrder: 1,
    universityCount: 2,
  },
  {
    code: 'AU',
    nameAr: 'أستراليا',
    nameEn: 'Australia',
    currency: 'AUD',
    sortOrder: 2,
    universityCount: 0,
  },
];
export const UNIVERSITY = {
  id: 'u1',
  countryCode: 'GB',
  slug: 'university-of-leeds',
  nameAr: 'جامعة ليدز',
  nameEn: 'University of Leeds',
  cityAr: 'ليدز',
  cityEn: 'Leeds',
  website: 'https://www.leeds.ac.uk',
  descriptionAr: 'جامعة بحثية في شمال إنجلترا.',
  descriptionEn: 'A research university in the north of England.',
  worldRanking: 82,
  logoMediaId: null,
  coverMediaId: null,
  isFeatured: true,
  programCount: 2,
};
export const PROGRAMS = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    universityId: 'u1',
    slug: 'msc-data-science',
    nameAr: 'ماجستير علم البيانات',
    nameEn: 'MSc Data Science',
    level: 'master',
    field: 'computing',
    studyMode: 'full_time',
    durationMonths: 12,
    intakes: [9],
    tuitionFee: 31000,
    currency: 'GBP',
    ieltsOverall: 6.5,
    minGradePercent: null,
    descriptionAr: null,
    descriptionEn: null,
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    universityId: 'u1',
    slug: 'bsc-business',
    nameAr: 'بكالوريوس إدارة الأعمال',
    nameEn: 'BSc Business',
    level: 'bachelor',
    field: 'business',
    studyMode: 'full_time',
    durationMonths: 36,
    intakes: [9, 1],
    tuitionFee: null,
    currency: null,
    ieltsOverall: null,
    minGradePercent: null,
    descriptionAr: null,
    descriptionEn: null,
    updatedAt: '2026-12-01T00:00:00Z',
  },
];
export const ARTICLE: PublicPostSummary = {
  kind: 'article',
  slug: 'study-in-uk',
  titleAr: 'الدراسة في بريطانيا',
  titleEn: 'Studying in the UK',
  summaryAr: 'دليل مختصر للبدء',
  summaryEn: 'A short guide to get started',
  coverMediaId: null,
  publishedAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

export const ARTICLE_2: PublicPostSummary = {
  ...ARTICLE,
  slug: 'uk-student-visa-guide',
  titleAr: 'تأشيرة الطالب البريطانية',
  titleEn: 'UK Student visa',
};

/** يرد على طلبات الموقع العام، أو undefined لغيرها */
export const publicResponse = (url: string): Response | undefined => {
  if (url === '/api/v1/content/site') return Response.json({ data: SITE });
  if (url === '/api/v1/catalog/countries') return Response.json({ data: COUNTRIES });
  if (url.startsWith('/api/v1/catalog/universities/university-of-leeds')) {
    return Response.json({ data: { ...UNIVERSITY, programs: PROGRAMS } });
  }
  if (url.startsWith('/api/v1/catalog/universities/')) {
    return Response.json({ error: { code: 'NOT_FOUND', status: 404 } }, { status: 404 });
  }
  if (url.startsWith('/api/v1/catalog/universities')) {
    const country = new URL(url, 'http://x').searchParams.get('country');
    const rows = !country || country === 'GB' ? [UNIVERSITY] : [];
    return Response.json({ data: rows, meta: { total: rows.length, page: 1, pageSize: 24 } });
  }
  if (url.startsWith('/api/v1/content/posts/article/study-in-uk')) {
    return Response.json({
      data: { ...ARTICLE, bodyAr: '## مقدمة\n\nنص المقال.', bodyEn: '## Intro\n\nBody.' },
    });
  }
  if (url.startsWith('/api/v1/content/posts/')) {
    return Response.json({ error: { code: 'NOT_FOUND', status: 404 } }, { status: 404 });
  }
  // «مقالات أخرى» أسفل المقال تطلب أحدث 4
  if (url.startsWith('/api/v1/content/posts?kind=article') && url.endsWith('pageSize=4')) {
    return Response.json({ data: [ARTICLE, ARTICLE_2], meta: { total: 2, page: 1, pageSize: 4 } });
  }
  if (url.startsWith('/api/v1/content/posts?kind=article')) {
    return Response.json({ data: [ARTICLE], meta: { total: 1, page: 1, pageSize: 12 } });
  }
  if (url.startsWith('/api/v1/content/posts?kind=page')) {
    return Response.json({ data: [], meta: { total: 0, page: 1, pageSize: 20 } });
  }
  return undefined;
};
