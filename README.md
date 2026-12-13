# آفاق العالمية 2027

منصة القبول الجامعي (بريطانيا وأستراليا ونيوزيلندا): الموقع العام ولوحة إدارة الموظفين وبوابة الطلاب.

## البنية

```
apps/web        واجهة React 19 + Vite + Mantine (teal، RTL، ar/en)
apps/api        Express 5 + Kysely + PostgreSQL
packages/shared مخططات Zod والأنواع المشتركة
infra/          docker-compose + nginx
docs/           PLAN.md ومقالات الدليل
```

## التطوير المحلي

يحتاج Node 22 و pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm dev:api   # http://localhost:3000/health/ready
pnpm dev:web   # http://localhost:5173
```

الخادم يعمل بلا قاعدة بيانات (فحص الصحة يعرضها `skipped`، ولا مسارات مصادقة). لتوصيله بقاعدة محلية انسخ `.env.example` إلى `.env` واضبط القيم، ثم:

```bash
pnpm --filter @afaq/api migrate up                       # بحساب المالك (MIGRATE_DATABASE_URL)
pnpm --filter @afaq/api cli post-migrate                 # يفعّل دور afaq_app بكلمة APP_DB_PASSWORD
pnpm --filter @afaq/api cli create-admin you@example.com "الاسم"   # أول مدير بكلمة مؤقتة
```

للتطوير عبر http اضبط `COOKIE_SECURE=false`.

## الفحوص

```bash
pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build
# اختبارات التكامل على PostgreSQL حقيقي (خادم بصلاحيات superuser)
TEST_PG_ADMIN_URL=postgres://postgres:postgres@localhost:5432/postgres pnpm --filter @afaq/api test:integration
```

الـ CI يدوي: Actions ← CI ← Run workflow.

## النشر

```bash
cp .env.example .env   # عدّل كلمات المرور
docker compose -f infra/docker-compose.yml --env-file .env up -d --build
```

الترحيلات تعمل تلقائياً قبل الـ API، ثم يُفعَّل دور `afaq_app` الذي يتصل به الـ API (خاضع لـ RLS). أول مدير يُنشأ مرة واحدة:

```bash
docker compose -f infra/docker-compose.yml --env-file .env run --rm migrate node dist/cli.js create-admin you@example.com "الاسم"
```

منفذ القاعدة غير منشور، والبوابة على `127.0.0.1:8080` خلف نفق Cloudflare.

النسخ الاحتياطي والاستعادة والتنبيه ونقل النطاق: [docs/RUNBOOK.md](docs/RUNBOOK.md).
