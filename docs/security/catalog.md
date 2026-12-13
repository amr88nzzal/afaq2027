# الجامعات والتخصصات والدول (المرحلة 3)

## البيانات
| الجدول | أهم الحقول | ملاحظات |
|---|---|---|
| `countries` | `code` (ISO من حرفين)، الاسمان، `currency`، `is_active`، `sort_order` | تُزرع GB وAU وNZ. لا حذف (دور التطبيق لا يملك DELETE)؛ التعطيل يخفي الدولة وجامعاتها. الرمز ثابت. |
| `universities` | `country_code`، `slug` فريد، الاسمان والمدينة والوصف بالعربية والإنجليزية، `website`، `world_ranking`، `is_published`، `is_featured` | الحذف مقيّد إن كان لها تخصصات (`HAS_PROGRAMS` 409). |
| `programs` | `level`، `field`، `study_mode`، `duration_months`، `intakes` (أشهر 1..12)، `tuition_fee` + `currency`، `ielts_overall`، `is_published` | `slug` فريد داخل الجامعة. قيد: الرسوم تتطلب عملة. |

القيم الثابتة (المراحل والمجالات والأنماط والعملات) في `packages/shared/src/catalog.ts` ومطابقة لقيود CHECK في الترحيل، وتسمياتها في i18n (`catalog.*`).

## الصلاحيات (RBAC)
- صلاحية جديدة `universities.read` للعرض في الإدارة، أُضيفت لمستشار القبول والمحرر والمشاهد.
- `universities.manage` للإضافة والتعديل والحذف (المحرر ومدير النظام).

## الواجهات
| المسار | من |
|---|---|
| `GET/POST /api/v1/admin/countries`، `PATCH /admin/countries/:code` | موظف بالصلاحية |
| `GET/POST /api/v1/admin/universities`، `GET/PATCH/DELETE /admin/universities/:id` | موظف بالصلاحية |
| `POST /api/v1/admin/universities/:id/programs`، `PATCH/DELETE /admin/programs/:id` | موظف بالصلاحية |
| `GET /api/v1/catalog/{countries,universities,universities/:slug,programs}` | عام بلا دخول؛ `Cache-Control: max-age=60` |

البحث العام في التخصصات يقبل `country` و`level` و`field` و`search` وترقيم الصفحات (حتى 100 لكل صفحة). كل المدخلات بـ Zod، والبحث يهرّب `%` و`_`.

## RLS
- المسارات العامة تعمل بفاعل `anonymous`.
- القراءة: الموظف يرى الكل؛ غيره يرى الدولة المفعّلة فقط، والجامعة المنشورة في دولة مفعّلة فقط، والتخصص المنشور في جامعة ظاهرة فقط. أي أن إلغاء نشر جامعة أو تعطيل دولة يخفي ما تحتها تلقائياً.
- الكتابة: للموظف فقط في القاعدة، والصلاحية الدقيقة في الخادم.
- الحقول الإدارية (`isPublished`، `updatedAt`، المعرّفات الداخلية للدول) لا تُرسل في الواجهة العامة.

## التدقيق
trigger `audit_row_change` على الجداول الثلاثة؛ كل إضافة وتعديل وحذف يظهر في «سجل التدقيق» باسم الموظف.

## مؤجَّل
- ~~شعار الجامعة~~: أُضيف في المرحلة 6 (`logo_media_id` من مكتبة الوسائط، انظر [content.md](content.md)).
- صفحات الموقع العام (دليل الجامعات وصفحة الجامعة): المرحلة 7، على الواجهة العامة الجاهزة هنا.
