import { z } from 'zod';
import { conversionSettingsSchema } from './conversion';
import { SLUG_RE } from './catalog';

// ───────────── الصفحات والمقالات ─────────────

/** نوعا المحتوى: صفحة ثابتة (من نحن، الشروط...) ومقال (مدونة/أخبار) */
export const POST_KINDS = ['page', 'article'] as const;
export type PostKind = (typeof POST_KINDS)[number];

/** حدود الأطوال (مطابقة لقيود CHECK في الترحيل) */
export const POST_LIMITS = { title: 200, summary: 300, body: 100_000 } as const;
export const BLOCK_BODY_MAX = 20_000;

const title = z.string().trim().min(1).max(POST_LIMITS.title);
/** نص اختياري؛ الخادم يخزّن الفارغ null */
const optText = (max: number) => z.string().trim().max(max).nullish();
const slug = z.string().trim().toLowerCase().max(120).regex(SLUG_RE);
const mediaId = z.string().uuid().nullish();
/** وقت ISO؛ في المستقبل = نشر مجدول */
const isoTime = z.iso.datetime({ offset: true }).nullish();

const postFields = z.object({
  /** اختياري: يُشتق من العنوان الإنجليزي إن غاب */
  slug: slug.optional(),
  titleAr: title,
  titleEn: title,
  /** ملخص قصير يُستعمل وصفاً لمحركات البحث وفي بطاقات المقالات */
  summaryAr: optText(POST_LIMITS.summary),
  summaryEn: optText(POST_LIMITS.summary),
  /** النص بصيغة Markdown (لا HTML خام) */
  bodyAr: optText(POST_LIMITS.body),
  bodyEn: optText(POST_LIMITS.body),
  coverMediaId: mediaId,
  isPublished: z.boolean(),
  publishedAt: isoTime,
});
export const postInputSchema = postFields.extend({
  kind: z.enum(POST_KINDS),
  isPublished: z.boolean().default(false),
});
export type PostInput = z.infer<typeof postInputSchema>;
// النوع ثابت بعد الإنشاء؛ التعديل جزئي بلا قيم افتراضية
export const postUpdateSchema = postFields
  .extend({ slug })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'empty update' });
export type PostUpdate = z.infer<typeof postUpdateSchema>;

const page = z.coerce.number().int().min(1).max(10_000).default(1);
const pageSize = z.coerce.number().int().min(1).max(100).default(25);
const search = z.string().trim().max(100).optional();

export const adminPostsQuerySchema = z.object({
  kind: z.enum(POST_KINDS),
  search,
  published: z.enum(['true', 'false']).optional(),
  page,
  pageSize,
});
export type AdminPostsQuery = z.infer<typeof adminPostsQuerySchema>;

export const publicPostsQuerySchema = z.object({
  kind: z.enum(POST_KINDS).default('article'),
  search,
  page,
  pageSize: pageSize.default(12),
});
export type PublicPostsQuery = z.infer<typeof publicPostsQuerySchema>;

export type PostRow = {
  id: string;
  kind: PostKind;
  slug: string;
  titleAr: string;
  titleEn: string;
  summaryAr: string | null;
  summaryEn: string | null;
  coverMediaId: string | null;
  isPublished: boolean;
  publishedAt: string | null;
  updatedAt: string;
  updatedByName: string | null;
};
export type PostDetail = PostRow & { bodyAr: string | null; bodyEn: string | null };
/** الشكل العام: بلا حقول الإدارة */
export type PublicPost = Omit<PostDetail, 'isPublished' | 'updatedByName' | 'id'> & {
  publishedAt: string;
};
export type PublicPostSummary = Omit<PublicPost, 'bodyAr' | 'bodyEn'>;

// ───────────── الفقرات ─────────────

/**
 * مفتاح الفقرة: مكانها في الموقع (home.hero، footer.about...). الموقع العام يطلبها بالمفتاح،
 * فالمفاتيح المزروعة في الترحيل هي ما تستعمله الواجهة.
 */
export const BLOCK_KEY_RE = /^[a-z][a-z0-9_]*(?:\.[a-z0-9_]+){1,3}$/;
export const SEED_BLOCK_KEYS = [
  'home.hero',
  'home.services',
  'home.why_us',
  'home.steps',
  'home.cta',
  'footer.about',
] as const;

const blockFields = z.object({
  titleAr: optText(POST_LIMITS.title),
  titleEn: optText(POST_LIMITS.title),
  bodyAr: optText(BLOCK_BODY_MAX),
  bodyEn: optText(BLOCK_BODY_MAX),
  mediaId,
  /** رابط زر اختياري: مسار داخلي (/consultation) أو https */
  linkUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (v) => v === '' || /^\/(?!\/)[\w\-./?=&#%]*$/.test(v) || /^https:\/\/[^\s]+$/i.test(v),
      {
        message: 'internal path or https only',
      },
    )
    .nullish(),
  linkLabelAr: optText(100),
  linkLabelEn: optText(100),
  isActive: z.boolean(),
  sortOrder: z.number().int().min(0).max(1000),
});
export const blockInputSchema = blockFields.extend({
  key: z.string().trim().toLowerCase().max(80).regex(BLOCK_KEY_RE),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});
export type BlockInput = z.infer<typeof blockInputSchema>;
export const blockUpdateSchema = blockFields
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'empty update' });
export type BlockUpdate = z.infer<typeof blockUpdateSchema>;

export type BlockRow = {
  id: string;
  key: string;
  titleAr: string | null;
  titleEn: string | null;
  bodyAr: string | null;
  bodyEn: string | null;
  mediaId: string | null;
  linkUrl: string | null;
  linkLabelAr: string | null;
  linkLabelEn: string | null;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
};
export type PublicBlock = Omit<BlockRow, 'id' | 'isActive' | 'updatedAt'>;

// ───────────── الوسائط ─────────────

/**
 * مكتبة صور عامة (شعارات الجامعات، أغلفة المقالات...). كل صورة يعيد الخادم ترميزها إلى WebP
 * (تُزال البيانات الوصفية ويُصغَّر الكبير)، فلا يُخزَّن الملف الأصلي كما رُفع.
 */
export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
export const MEDIA_MAX_DIMENSION = 2000;
export const MEDIA_ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'] as const;

export const mediaUpdateSchema = z
  .object({
    altAr: optText(300),
    altEn: optText(300),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'empty update' });
export type MediaUpdate = z.infer<typeof mediaUpdateSchema>;

export const mediaQuerySchema = z.object({
  search,
  page,
  pageSize: pageSize.default(24),
});
export type MediaQuery = z.infer<typeof mediaQuerySchema>;

export type MediaRow = {
  id: string;
  fileName: string;
  mimeType: 'image/webp';
  width: number;
  height: number;
  sizeBytes: number;
  altAr: string | null;
  altEn: string | null;
  /** عدد ما يستعمل الصورة (جامعات، محتوى، فقرات)؛ لا تُحذف وهي مستعملة */
  usageCount: number;
  createdAt: string;
};

/**
 * رابط محادثة واتساب (wa.me) من رقم بأي تنسيق: أرقام فقط بالمفتاح الدولي، ونص مكتوب مسبقاً اختياري.
 * الرقم المحلي بصفر في أوله لا يصلح لـ wa.me، فيُرجَع null بدلاً من رابط معطّل.
 */
export const whatsappLink = (
  phone: string | null | undefined,
  text?: string | null,
): string | null => {
  const digits = (phone ?? '').replace(/^\s*00/, '').replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15 || digits.startsWith('0')) return null;
  const msg = text?.trim();
  return `https://wa.me/${digits}${msg ? `?text=${encodeURIComponent(msg)}` : ''}`;
};

/** رابط الصورة العام (ثابت لكل معرّف؛ الاستبدال يعني صورة جديدة) */
export const mediaUrl = (id: string): string => `/api/v1/media/${id}`;

// ───────────── الإعدادات ─────────────

const optUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === '' || /^https:\/\/[^\s]+$/i.test(v), { message: 'https only' })
  .nullish();
const phone = z
  .string()
  .trim()
  .max(30)
  .regex(/^\+?[0-9 ()-]*$/)
  .nullish();

/** كل مجموعة إعدادات صف واحد في site_settings بقيمة JSON مفحوصة بمخططها هنا */
export const SETTINGS_SCHEMAS = {
  contact: z.object({
    email: z.string().trim().toLowerCase().email().max(254).or(z.literal('')).nullish(),
    phone,
    whatsapp: phone,
    /** زر واتساب العائم في الموقع وبوابة الطالب؛ ظاهر افتراضياً متى وُجد الرقم (false يخفيه) */
    whatsappButton: z.boolean().nullish(),
    /** الرسالة المكتوبة مسبقاً في المحادثة؛ الفارغة = الرسالة الافتراضية من الترجمة */
    whatsappMessageAr: optText(300),
    whatsappMessageEn: optText(300),
    addressAr: optText(300),
    addressEn: optText(300),
    hoursAr: optText(200),
    hoursEn: optText(200),
  }),
  social: z.object({
    facebook: optUrl,
    instagram: optUrl,
    x: optUrl,
    linkedin: optUrl,
    youtube: optUrl,
    tiktok: optUrl,
    telegram: optUrl,
  }),
  seo: z.object({
    titleAr: optText(70),
    titleEn: optText(70),
    descriptionAr: optText(300),
    descriptionEn: optText(300),
    /** صورة المشاركة الافتراضية من مكتبة الوسائط */
    ogImageMediaId: mediaId,
    /** السماح لمحركات البحث بالفهرسة؛ مغلق افتراضياً حتى ينتقل الموقع إلى نطاقه النهائي */
    allowIndexing: z.boolean().nullish(),
  }),
  /**
   * قياس الزيارات بـ Umami ذاتي الاستضافة (بلا كوكيز ولا تخزين في المتصفح). يعمل فقط حين
   * يُفعَّل ويُضبط معرّف الموقع، ولا يُحمَّل في الإدارة والبوابة.
   */
  analytics: z.object({
    enabled: z.boolean().nullish(),
    /** معرّف الموقع من لوحة Umami (Settings ← Websites) */
    umamiWebsiteId: z.string().trim().toLowerCase().uuid().or(z.literal('')).nullish(),
  }),
  /** أدوات التحويل: مفتاح المتابعة التلقائية وأسعار الصرف التقريبية لاقتراح التخصصات */
  conversion: conversionSettingsSchema,
} as const;
export type SettingsKey = keyof typeof SETTINGS_SCHEMAS;
export const SETTINGS_KEYS = Object.keys(SETTINGS_SCHEMAS) as SettingsKey[];
export type SiteSettings = { [K in SettingsKey]: z.infer<(typeof SETTINGS_SCHEMAS)[K]> };

/** ما يحتاجه الموقع العام دفعة واحدة: الإعدادات والفقرات المفعّلة */
export type PublicSite = {
  settings: SiteSettings;
  blocks: PublicBlock[];
};
