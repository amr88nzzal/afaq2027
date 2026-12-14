---
title: قياس الزيارات (Umami)
summary: تشغيل إحصاء الزيارات الذي لا يستعمل الكوكيز، وربطه بالموقع، وقراءة أحداث التحويل
roles: admin
order: 43
---

**متى أحتاج هذا؟** لمعرفة عدد الزوار ومن أين جاؤوا (Google، إنستغرام، حملة UTM) وأي الصفحات والتخصصات تجلب حجوزات وتسجيلات.

**أين أجده؟** اللوحة نفسها في Umami على نطاق فرعي خاص (مثل `stats.amrodev.com`)، والربط في لوحة الإدارة ← «إعدادات الموقع» ← «قياس الزيارات».

**الخطوات**

1. **التشغيل على الخادم (مرة واحدة):** أضف إلى `.env` القيم `UMAMI_DB_PASSWORD` و`UMAMI_APP_SECRET` (كل منهما من `openssl rand -hex 32`)، ثم شغّل مع الملف الشخصي `analytics`:
   `docker compose -f infra/docker-compose.yml --env-file .env --profile analytics up -d --build`
2. **اللوحة:** في Cloudflare Zero Trust ← النفق ← Public Hostname أضف `stats.amrodev.com` إلى `http://localhost:3001`، ويُستحسن حمايته بـ Cloudflare Access (بريدك فقط). ادخل بـ `admin` / `umami` و**غيّر كلمة المرور فوراً**.
3. **الموقع:** في Umami ← Settings ← Websites ← Add website: الاسم «آفاق العالمية» والنطاق `afaq2027.amrodev.com`، ثم انسخ **Website ID**.
4. **الربط:** «إعدادات الموقع» ← «قياس الزيارات»: الصق المعرّف وفعّل المفتاح ← حفظ. يبدأ العدّ خلال دقيقة.
5. **الحملات:** أضف إلى روابط الإعلانات والمنشورات `?utm_source=instagram&utm_medium=social&utm_campaign=uk-2027`، وتظهر في Umami ← UTM.
6. **أحداث التحويل** (Umami ← Events):

| الحدث | متى |
|---|---|
| `program_search` | تغيير فلاتر بحث التخصصات (عدد الفلاتر والدولة والمرحلة والمجال، بلا النص المكتوب) |
| `shortlist_add` / `compare_view` | حفظ تخصص / فتح المقارنة بتخصصين أو أكثر |
| `apply_click` | ضغط «قدّم الآن» (من صفحة التخصص أو الجامعة أو المقارنة) |
| `consultation_click` | «اسأل مستشاراً» من صفحة التخصص |
| `whatsapp_click` | زر واتساب العائم |
| `register` | إنشاء حساب طالب |
| `consultation_booked` / `inquiry_sent` | إرسال نموذج الاستشارة بموعد / بلا موعد |
| `application_created` | إنشاء طلب في البوابة |

   للقمع: Umami ← Reports ← Funnel بخطوات مثل `/programs` ← `apply_click` ← `register` ← `application_created`.

**من يراه؟** «إعدادات الموقع» لمدير النظام. لا تُعدّ زيارات الموظفين ولا لوحة الإدارة، وفي البوابة تُرسل الأحداث فقط لا الصفحات. لا كوكيز ولا تخزين في متصفح الزائر، ولا يُحفظ عنوانه، ويُحترم «عدم التتبع» (DNT)، فلا يتغير تنبيه الكوكيز ولا يلزم طلب موافقة. التفاصيل في سياسة الخصوصية ← قسم الكوكيز.
