# المحتوى والوسائط والإعدادات (المرحلة 6)

## البيانات
| الجدول | أهم الحقول | ملاحظات |
|---|---|---|
| `posts` | `kind` (`page` أو `article`)، `slug` فريد داخل النوع، العنوان والملخص والنص بالعربية والإنجليزية، `cover_media_id`، `is_published`، `published_at`، `updated_by` | النص Markdown حتى 100 ألف حرف. أول نشر يختم `published_at`، والتاريخ المستقبلي نشر مجدول. إلغاء النشر يحفظ التاريخ الأصلي. |
| `content_blocks` | `key` فريد (`home.hero`...)، العنوان والنص ورابط الزر ونصه بلغتين، `media_id`، `is_active`، `sort_order` | ست فقرات مزروعة معطّلة يستعملها الموقع العام (المرحلة 7)، لا تُحذف (`BLOCK_REQUIRED` 409) بل تُعطَّل. المفتاح ثابت بعد الإنشاء. |
| `media` + `media_blobs` | اسم العرض، الأبعاد، الحجم، `sha256`، النص البديل بلغتين؛ والبايتات في جدول منفصل | الصورة دائماً `image/webp` أعاد الخادم ترميزها. |
| `site_settings` | `key` (`contact`، `social`، `seo`) و`value` JSON | المفاتيح ثابتة (تعديل فقط)، وشكل القيمة يفحصه مخطط Zod `SETTINGS_SCHEMAS`، والحقول المجهولة تُهمل. |
| `universities.logo_media_id` | شعار الجامعة | مفتاح أجنبي `RESTRICT`. |

## الصلاحيات (RBAC)
- `content.manage` (المحرر ومدير النظام): الصفحات والمقالات والفقرات، وحذف الصور.
- `settings.manage` **جديدة** (مدير النظام فقط افتراضياً): إعدادات الموقع.
- مكتبة الوسائط (عرض ورفع وتعديل النص البديل) لمن يملك إحدى: `content.manage` أو `universities.manage` (شعارات الجامعات) أو `settings.manage` (صورة المشاركة).

## الواجهات
| المسار | من |
|---|---|
| `GET/POST /api/v1/admin/posts?kind=`، `GET/PATCH/DELETE /admin/posts/:id` | `content.manage` |
| `GET/POST /api/v1/admin/blocks`، `PATCH/DELETE /admin/blocks/:id` | `content.manage` |
| `GET/POST /api/v1/admin/media`، `PATCH /admin/media/:id` | إحدى صلاحيات المكتبة |
| `DELETE /api/v1/admin/media/:id` | `content.manage` |
| `GET /api/v1/admin/settings`، `PUT /admin/settings/:key` | `settings.manage` |
| `GET /api/v1/content/site` (الإعدادات + الفقرات المفعّلة)، `GET /content/posts?kind=`، `GET /content/posts/:kind/:slug` | عام؛ `Cache-Control: max-age=60` |
| `GET /api/v1/media/:id` | عام؛ تخزين سنة `immutable` + `ETag` |

## رفع الصور
- **النوع من البايتات فقط:** JPEG وPNG وWebP وSVG. ما عداها (GIF، PDF، HEIC...) 415 قبل أن يصل إلى مكتبة الصور.
- **الحجم:** 5 ميغابايت للملف، و40 مليون بكسل حداً قبل فك الضغط (يمنع «قنابل» الصور).
- **إعادة الترميز (sharp):** تدوير حسب EXIF ثم حذف كل البيانات الوصفية (الموقع الجغرافي وغيره)، وتصغير ما يتجاوز 2000 بكسل، والحفظ WebP. الملف الأصلي لا يُخزَّن.
- **SVG:** يُفحص بقائمة منع (سكربت، معالجات أحداث، `foreignObject`، روابط وموارد خارجية، كيانات XML) ثم يُحوَّل نقطياً. SVG نفسه لا يصل إلى المتصفح أبداً.
- **التقديم:** `Content-Type: image/webp` ثابت، `X-Content-Type-Options: nosniff`، و`Content-Security-Policy: default-src 'none'; sandbox`.
- **التخزين:** في PostgreSQL (`bytea`) فتدخل في النسخة الاحتياطية اليومية للقاعدة، ولا تحتاج وحدة تخزين أو مفتاح تشفير (الصور عامة بطبيعتها).
- **الحذف:** لا تُحذف صورة مستعملة (شعار، غلاف، فقرة، صورة المشاركة) `MEDIA_IN_USE` 409، والمفاتيح الأجنبية `RESTRICT` حارس أخير.

## المحتوى والروابط
- النص Markdown، والعرض في الواجهة بـ `react-markdown` مع `skipHtml` (HTML الخام يُتجاهل) وروابط http(s)/mailto/tel والمسارات الداخلية فقط.
- رابط زر الفقرة: مسار داخلي يبدأ بـ `/` (لا `//`) أو `https://` فقط، في Zod وفي قيد CHECK.
- روابط التواصل الاجتماعي `https://` فقط.

## RLS
- `posts`: الموظف يرى الكل، والزائر يرى `is_published AND published_at <= now()` فقط؛ فالنشر المجدول لا يتسرّب حتى باستعلام مباشر.
- `content_blocks`: المعطّلة للموظف فقط.
- `media` و`media_blobs` و`site_settings`: قراءة عامة (محتوى عام بطبيعته)؛ لا تُرفع إلى المكتبة ملفات خاصة. المستندات الخاصة بالطلاب في جدول `documents` المشفّر (المرحلة 4).
- الكتابة في كل الجداول للموظف فقط، والصلاحية الدقيقة في الخادم.

## التدقيق
trigger `audit_row_change` على `posts` و`content_blocks` و`media` (بلا البايتات) و`site_settings`. نسخ النص قبل التعديل وبعده في سجل التدقيق تعمل سجلاً للمراجعات.

## مؤجَّل
- عرض المحتوى في الموقع العام (الصفحات والمقالات والفقرات وبيانات التواصل) ووسوم SEO من الخادم وsitemap: المرحلة 7.
- قص الصور وأحجام متعددة (srcset): عند الحاجة في المرحلة 7.
