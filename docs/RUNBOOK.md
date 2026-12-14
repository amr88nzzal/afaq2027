# دليل التشغيل

> ما يُنفَّذ على الخادم (Oracle Ubuntu خلف نفق Cloudflare) لا من الكود. الأوامر من مجلد المستودع على الخادم.
> اختصار: `dc="docker compose -f infra/docker-compose.yml --env-file .env"`

## 1. النشر والتحديث

```bash
git pull
$dc up -d --build                    # migrate ثم api ثم gateway (وbackup إن كان مفعّلاً بـ --profile backup)
curl -fsS https://afaq2027.amrodev.com/health/ready
```

`/health/live`: العملية تعمل. `/health/ready`: يرد 503 إن تعطلت القاعدة أو مجلد المستندات (حرجان)، و200 بحالة `degraded` إن تأخر طابور الإشعارات أو النسخ الاحتياطي:

```json
{"data":{"status":"ok","checks":{"db":"up","notifications":"up","files":"up","backup":"up"}}}
```

**التراجع:** خذ نسخة قبل كل ترقية (`$dc --profile backup exec backup /opt/backup/run.sh backup`)، ثم `git checkout <الإصدار السابق>` وأعد البناء. إن أضافت الترقية ترحيلات فاستعد النسخة (القسم 2) بدل `migrate down`.

## 2. النسخ الاحتياطي والاستعادة

خدمة `backup` تأخذ كل يوم عند `BACKUP_HOUR_UTC` (الافتراضي 01:00 UTC، أي 04:00 بتوقيت السعودية): `pg_dump` للقاعدة (تشمل صور الوسائط والصلاحيات وسياسات RLS) + أرشيف مستندات الطلاب (مشفّرة أصلاً)، الاثنان مشفّران AES-256 بعبارة سرية مع بصمة SHA-256، وتدوير 7 يومية و4 أسبوعية و6 شهرية. كل أحد تُجري **استعادة تجريبية** في قاعدة مؤقتة وتفحص الجداول والترحيلات ووجود موظف وRLS وصلاحيات `afaq_app` وسلامة أرشيف المستندات. النتيجة في `status.json` يقرؤها الـ API فتظهر في `/health/ready` ويصل التنبيه عند الفشل أو مرور أكثر من 26 ساعة بلا نسخة ناجحة.

### الإعداد لمرة واحدة

```bash
sudo install -d -m 700 /etc/afaq /etc/afaq/rclone
openssl rand -base64 48 | sudo tee /etc/afaq/backup.passphrase >/dev/null
sudo chmod 600 /etc/afaq/backup.passphrase
sudo cat /etc/afaq/backup.passphrase     # احفظها في مدير كلمات المرور: بدونها لا استعادة
$dc --profile backup up -d --build backup
$dc --profile backup exec backup /opt/backup/run.sh backup     # أول نسخة الآن
$dc --profile backup exec backup /opt/backup/run.sh verify     # وأول استعادة تجريبية
```

احفظ أيضاً `FILES_ENCRYPTION_KEYS` من `.env` خارج الخادم: النسخة تحوي المستندات مشفّرة به.

**وجهة خارج الخادم (موصى بها):** نسخة على الخادم نفسه لا تنفع إن ضاع الخادم. أنشئ `rclone.conf` على جهازك (`rclone config`، مثلاً Google Drive لحساب Workspace) وانسخه إلى `/etc/afaq/rclone/rclone.conf`، ثم في `.env`: `BACKUP_REMOTE=gdrive:afaq-backups` وأعد تشغيل `backup`.

**نبض خارجي (موصى به):** حساب مجاني في healthchecks.io بفحص يومي، وضع رابطه في `BACKUP_PING_URL`. إن لم يصل النبض (فشل النسخ أو توقف الخادم كله) يراسلك الموقع.

### الحالة والأوامر

```bash
$dc --profile backup exec backup cat /backups/status.json
$dc --profile backup exec backup ls -lh /backups
$dc --profile backup logs --tail 50 backup
```

### الاستعادة الفعلية (⚠️ تستبدل البيانات الحالية)

```bash
$dc stop api
$dc --profile backup exec backup /opt/backup/restore.sh --yes latest        # أو الطابع: 20261213T010000Z
$dc up -d migrate api                                                       # migrate يعيد كلمة afaq_app
curl -fsS https://afaq2027.amrodev.com/health/ready
```

على خادم جديد: انسخ ملفات النسخة إلى وحدة `afaq_backups` (أو نزّلها بـ `rclone copy`)، وضع العبارة و`.env` نفسه (بالمفاتيح نفسها)، ثم `up -d postgres` والأوامر أعلاه. السكربت ينشئ دور `afaq_app` إن لم يوجد.

اختبار ذهاب وإياب كامل يعمل في CI (`infra/backup/test-restore.sh`): نسخة، تحقق، إتلاف، استعادة، مطابقة، دخول `afaq_app` بعزل RLS، ورفض العبارة الخاطئة والنسخة العابثة.

## 3. المراقبة والتنبيه

الـ API يفحص كل 5 دقائق (`ALERT_INTERVAL_MINUTES`) ويرسل مباشرة (لا عبر طابور الإشعارات) عند ظهور عطل، وتذكيراً كل 6 ساعات ما دام قائماً، ورسالة عند التعافي:

| الفحص | يعني العطل |
|---|---|
| `db` | القاعدة لا ترد |
| `files` | وحدة المستندات غير مركّبة أو للقراءة فقط |
| `notifications` | رسالة معلّقة أكثر من 15 دقيقة أو فشلت نهائياً اليوم: SMTP أو تيليجرام لا يعمل |
| `backup` | آخر نسخة ناجحة أقدم من 26 ساعة، أو فشل آخر نسخ أو آخر استعادة تجريبية |

في `.env` (أحدهما أو كلاهما) ثم `$dc up -d api`:

```bash
ALERT_TELEGRAM_CHAT_ID=123456789     # رقم محادثتك مع البوت، أو رقم مجموعة يبدأ بـ -100
ALERT_EMAIL=you@amrodev.com          # يحتاج SMTP_URL
```

لمعرفة رقم المحادثة: أرسل أي رسالة للبوت، ثم افتح `https://api.telegram.org/bot<TOKEN>/getUpdates` وخذ `chat.id`. هو رقم لا اسم مستخدم.

**إن توقف الخادم كله** فلن يرسل الـ API شيئاً: لذلك النبض الخارجي في القسم 2، ويُنصح بفحص خارجي على `https://<النطاق>/health/ready` كل 5 دقائق (Cloudflare Health Checks أو UptimeRobot المجاني).

## 4. النقل إلى النطاق النهائي

من `afaq2027.amrodev.com` إلى `afaq.amrodev.com` أو نطاق خاص:

1. **Cloudflare:** في Zero Trust ← Tunnels ← النفق الحالي ← Public Hostname، أضف المضيف الجديد إلى الخدمة نفسها `http://localhost:8080`. لنطاق خاص: أضفه إلى Cloudflare أولاً وغيّر خوادم الأسماء عند المسجّل.
2. **`.env`:** `PUBLIC_URL=https://afaq.amrodev.com` ثم `$dc up -d api` (روابط البريد وsitemap والوسوم تُبنى منه).
3. **تحويل القديم:** في Cloudflare ← Rules ← Redirect Rules: من `afaq2027.amrodev.com/*` إلى `https://afaq.amrodev.com/${1}` بـ 301، واحذف المضيف القديم من النفق بعد أسبوع.
4. **الفهرسة:** لوحة الإدارة ← الإعدادات ← SEO ← «السماح بالفهرسة» عند الإطلاق، ثم أضف الموقع إلى Google Search Console وأرسل `/sitemap.xml`. القائمة الكاملة (Rich Results وBing والمتابعة) في [seo/content-plan.md](seo/content-plan.md) القسم 5.
5. **تحقق:** `curl -fsS https://afaq.amrodev.com/health/ready`، دخول موظف وطالب، بريد استعادة كلمة المرور يحمل الرابط الجديد.

الجلسات مرتبطة بالمضيف: سيسجّل الجميع الدخول مرة واحدة بعد النقل. روابط البريد القديمة (دعوات، تأكيد) تعمل عبر التحويل.

## 4ب. قياس الزيارات (Umami)

اختياري، بلا كوكيز. الخطوات الكاملة في [guide/articles/analytics.md](guide/articles/analytics.md):

1. `.env`: `UMAMI_DB_PASSWORD` و`UMAMI_APP_SECRET` (`openssl rand -hex 32`)، و`UMAMI_PORT` (افتراضياً 3001).
2. `$dc --profile analytics up -d --build` (تُضاف `--profile analytics` لكل `up` لاحق، وإلا تبقى الخدمة كما هي).
3. اللوحة بلا نطاق (لا مضيف جديد على `amrodev.com`): من جهازك `ssh -N -L 3001:127.0.0.1:3001 <مستخدم>@<الخادم>` ثم افتح `http://localhost:3001`. غيّر كلمة مرور `admin/umami` فوراً.
4. أنشئ الموقع في Umami والصق Website ID في الإدارة ← إعدادات الموقع ← قياس الزيارات.
5. تحقق: `curl -fsS https://afaq2027.amrodev.com/u/script.js | head -c 80` يرجع JavaScript.
6. قسم «الزيارات» في التقارير: Umami ← Settings ← API keys ← Create، ضع المفتاح في `.env` باسم `UMAMI_API_KEY` ثم `$dc up -d api`. بلا مفتاح يظهر في التقارير تنبيه «غير مفعّل» فقط.

قاعدة Umami (`umamidata`) لا تدخل في النسخ الاحتياطي اليومي؛ فقدانها يفقد الإحصاءات فقط. لنسخها: `docker compose ... exec umami-db pg_dump -U umami umami | gzip > umami.sql.gz`.

## 5. قائمة أمان الخادم قبل الإطلاق

يُنفَّذ مرة على الخادم (خارج الكود؛ نتائج فحص التطبيق في `docs/security/pentest-2026-12.md`):

- [ ] SSH بالمفاتيح فقط (`PasswordAuthentication no`)، و`ufw` يغلق كل المنافذ الواردة عدا SSH (النفق صادر فقط).
- [ ] `unattended-upgrades` مفعّل، و`docker` محدّث.
- [ ] `.env` بصلاحية 600، و`/etc/afaq/backup.passphrase` بصلاحية 600.
- [ ] أسرار الإنتاج مختلفة عن التجريبي: `JWT_SECRET` و`POSTGRES_PASSWORD` و`APP_DB_PASSWORD` (`openssl rand -base64 48`).
- [ ] Cloudflare: SSL «Full (strict)»، «Always Use HTTPS»، WAF Managed Rules، وBot Fight Mode.
- [ ] كل موظف بحساب خاص، ومدير النظام بتحقق ثنائي (إلزامي)، ولا حسابات تجريبية.
- [ ] أول نسخة احتياطية وأول استعادة تجريبية نجحتا، ووصل تنبيه تجريبي (أوقف `postgres` دقيقة واحدة في نافذة صيانة).

## 6. أعطال البريد وتيليجرام

### بريد يرتد من Yahoo/Outlook (5.7.9 أو «sender is unauthenticated»)

Yahoo وOutlook يرفضان رسالة مرسلها `@amrodev.com` إن لم تكن موقَّعة DKIM باسم النطاق نفسه. Gmail الشخصي يوقّع باسم `gmail.com` فقط، وCloudflare Email Routing للاستقبال والتوجيه لا للإرسال. لذلك يُرسل التطبيق عبر مزود SMTP يوقّع للنطاق. الموصى به **Resend** (مجاني: 100 رسالة يومياً، 3000 شهرياً)، وبديله Brevo (300 يومياً).

1. أنشئ حساباً في resend.com ← Domains ← Add Domain ← `amrodev.com`. اختر «Sign in to Cloudflare» ليضيف السجلات تلقائياً، أو أضفها يدوياً في Cloudflare ← DNS كما يعرضها Resend (كلها **DNS only**):
   - `TXT  resend._domainkey` ← مفتاح DKIM.
   - `MX   send` ← `feedback-smtp.<region>.amazonses.com` أولوية 10، و`TXT send` ← `v=spf1 include:amazonses.com ~all`.
   سجلات `send` على نطاق فرعي، فلا تمس سجلات MX وSPF الحالية لـ Email Routing على `@`.
2. **DMARC:** `TXT _dmarc` ← `v=DMARC1; p=none; rua=mailto:<بريدك المُوجَّه>@amrodev.com` (يمكن رفعه لاحقاً إلى `quarantine`).
3. بعد أن يظهر النطاق **Verified**: API Keys ← Create (صلاحية Sending access لهذا النطاق)، ثم في `.env`:
   ```bash
   SMTP_URL=smtps://resend:re_xxxxxxxx@smtp.resend.com:465
   MAIL_FROM="Afaq Global <no-reply@amrodev.com>"
   ```
   ثم `$dc up -d api`.
4. **تحقق:** `$dc exec api node dist/cli.js mail-test you@yahoo.com`، ثم في Yahoo افتح الرسالة ← View raw message وابحث عن `dkim=pass` و`dmarc=pass`.

الرسالة المرتدة تصل لصندوق المرسل لا للتطبيق، فالتطبيق يعدّها «أُرسلت». بعد الإصلاح أعد إرسال الدعوة من شاشة الموظفين.

### البوت لا يرد على /start

الموقع يستقبل رسائل البوت بالاستطلاع (`getUpdates`)، وتيليجرام يسمح بمستقبِل واحد لكل توكن. إن كان التوكن من مشروع سابق فذاك المشروع يأخذ الرسائل (webhook مضبوط، أو عملية تستطلع). منذ هذا الإصلاح يكتب الـ API السبب في السجل ويظهر `telegram: degraded` في `/health/ready`:

```bash
$dc logs api --since 1h | grep -i telegram       # السبب بوضوح: webhook / another process / token invalid / username mismatch
$dc exec api node dist/cli.js telegram-check     # اسم البوت الحقيقي للتوكن، وأي webhook
```

- **`PROBLEM: TELEGRAM_BOT_USERNAME ... belongs to "@X"`**: صحّح `TELEGRAM_BOT_USERNAME=X` في `.env` ثم `$dc up -d api`.
- **`webhook: https://...`**: الـ webhook يخص المشروع القديم. الأفضل (موصى به): بوت جديد للموقع من @BotFather (`/newbot`) وضع توكنه واسمه في `.env`، فيبقى القديم يعمل. أو، إن لم يعد القديم يحتاجه: `$dc exec api node dist/cli.js telegram-check --delete-webhook` ثم `$dc up -d api`.
- **لا webhook والسجل يقول `another process is polling`**: عملية أخرى تستطلع بالتوكن نفسه. أوقف الـ API ثم افحص: `$dc stop api && $dc run --rm --no-deps api node dist/cli.js telegram-check --poll-test; $dc up -d api`. استمرار 409 يعني أن المشروع القديم يستطلع: ابحث عنه على الخادم (`docker ps`، `pm2 ls`، `systemctl list-units | grep -i bot`) وأوقفه، أو استعمل بوتاً جديداً.

بعد الإصلاح: من صفحة الحساب «ربط تيليجرام» ← «فتح البوت» ← Start، أو أرسل الرمز وحده للبوت.

