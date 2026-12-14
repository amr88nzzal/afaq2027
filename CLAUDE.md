# آفاق 2027 — دليل العمل

مشروع إعادة بناء موقع «آفاق العالمية» ولوحة إدارته. المرجع القديم: `amr88nzzal/Afaq` (قراءة فقط). المرجع في الأسلوب: `amr88nzzal/HR`.

## اللغة وطريقة العمل

- الردود والتوثيق بالعربية. كل قرار: خيارات والموصى به أولاً.
- أبلغ قبل حذف أو إلغاء أي شيء.
- دورة كل ميزة: سطر PLAN ← كود ← اختبارات ← مقال دليل ← PR إلى main ← CI يدوي.
- Commit يُختم بـ: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` ثم رابط `Claude-Session`.

## البنية المقترحة (pnpm workspace)

```
apps/web        واجهة React (الموقع العام + لوحة الإدارة + بوابة الطلاب)
apps/api        Express 5 + Kysely + PostgreSQL (RLS)
packages/shared مخططات Zod والأنواع المشتركة
infra/          docker-compose + nginx (نفق cloudflared على المضيف، والبوابة على 127.0.0.1 فقط)
docs/           PLAN.md + guide/articles + security
```

## التصميم

- الثيم من `design/theme-kit/` (أخضر زجاجي + ذهبي هادئ + كريمي): Mantine، primaryColor teal، gold لزر الدعوة، autoContrast، `defaultColorScheme="auto"`.
- الخطوط: Noto Sans Arabic للنص، El Messiri 700 للعناوين. النقش «شبكة الأفق» (`pattern.svg`) خافت خلف البطل فقط. وضع داكن أخضر مائل (`#10201a`).
- زر ذهبي واحد لأهم دعوة في الشاشة؛ النص على الذهبي أسود.
- RTL أولاً وخصائص CSS منطقية (inline-start/end)، i18n (ar/en) بلا نص ثابت.
- لا ألوان يدوية؛ ألوان الثيم فقط. a11y: تسميات وتباين وفحص axe.

## الأمان (من دروس المشروع القديم)

- لا مفاتيح أو كلمات مرور في المستودع؛ `.env.example` فقط.
- الصلاحيات (RBAC) والعزل على الخادم دائماً، لا في الواجهة فقط.
- تحقق Zod لكل مدخل، حدّ معدّل لتسجيل الدخول، ملفات مرفوعة بنوع وحجم محددين.
- منفذ قاعدة البيانات غير منشور على المضيف.

## الاختبارات

Vitest + Testing Library للواجهة، واختبارات تكامل للخادم على PostgreSQL حقيقي. لا دمج بدون اختبارات.

## النشر

`docker compose -f infra/docker-compose.yml --env-file .env up -d --build` والترحيلات تعمل تلقائياً. الـ CI يدوي.

- الخادم: Oracle Ubuntu (نفسه خادم HR) خلف نفق Cloudflare. التجريبي `afaq2027.amrodev.com`، والنهائي `afaq.amrodev.com` أو نطاق خاص.
- البريد: الإرسال SMTP عبر Resend (DKIM لنطاق `amrodev.com`)، والاستقبال عبر Cloudflare Email Routing. لا Google Workspace.
- لا تُنشر البوابة علناً: الخادم يثق بترويسة `CF-Connecting-IP`.
