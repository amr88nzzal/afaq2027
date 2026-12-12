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

الخادم يعمل بلا قاعدة بيانات (فحص الصحة يعرضها `skipped`). لتوصيله بقاعدة محلية انسخ `.env.example` إلى `.env` واضبط `DATABASE_URL` ثم `pnpm --filter @afaq/api migrate up`.

## الفحوص

```bash
pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build
```

الـ CI يدوي: Actions ← CI ← Run workflow.

## النشر

```bash
cp .env.example .env   # عدّل كلمات المرور
docker compose -f infra/docker-compose.yml --env-file .env up -d --build
```

الترحيلات تعمل تلقائياً قبل الـ API. منفذ القاعدة غير منشور، والبوابة على `127.0.0.1:8080` خلف نفق Cloudflare.
