# ثيم آفاق (أخضر زجاجي + ذهبي + كريمي)

حزمة مستقلة لنقل هوية «آفاق العالمية» البصرية إلى مشاريع أخرى. المصدر الحي هو `apps/web/src/theme.ts`، واختبار `theme-kit.test.ts` يفشل إن اختلفت الألوان هنا عنه.

## الملفات

| الملف              | لمن                                                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `tokens.json`      | المصدر المحايد (صيغة Design Tokens): للأدوات أو Figma Tokens Studio أو توليد ثيمات أخرى                                               |
| `tokens.css`       | أي موقع (HTML/React/Vue): متغيرات `--afaq-*` + أصناف جاهزة `afaq-hero` و`afaq-kicker` و`afaq-btn-*` + وضع داكن بـ `data-theme="dark"` |
| `mantine-theme.ts` | مشاريع Mantine (مثل HR): `afaqTheme` جاهز                                                                                             |
| `tailwind.css`     | Tailwind v4: أصناف `bg-green-8` و`text-gold-0` و`font-display`                                                                        |
| `pattern.svg`      | النقش الهندسي (نجمة ثمانية، 96×96، خط أسود يُستعمل قناعاً ويُلوَّن بلون الثيم)                                                             |
| `demo.html`        | معاينة سريعة: افتحه في المتصفح                                                                                                        |

## اللوحة

| الدرجة | أخضر                          | ذهبي                  |
| ------ | ----------------------------- | --------------------- |
| 0      | `#edf7f2`                     | `#fbf6ea` (كريمي)     |
| 1      | `#d3ebdf`                     | `#f4ebd3`             |
| 2      | `#a8d6c0`                     | `#ecdcb0`             |
| 3      | `#7cc0a0`                     | `#e5cd93`             |
| 4      | `#54a983`                     | `#dfbe79` (زر الدعوة) |
| 5      | `#38916b`                     | `#d2aa58`             |
| 6      | `#267a57` (أساسي فاتح)        | `#b48d3a`             |
| 7      | `#1f6a4c`                     | `#93722d`             |
| 8      | `#1d5b45` (البطل، أساسي داكن) | `#735823`             |
| 9      | `#164a37`                     | `#55411a`             |

الخطوط: النص **Noto Sans Arabic** (متغير)، والعناوين **El Messiri** وزن 700. كلاهما على Google Fonts وحزم `@fontsource`.

## التباين (WCAG AA = 4.5:1 للنص العادي، 3:1 للكبير)

| الاستعمال                                    | الألوان               | التباين |
| -------------------------------------------- | --------------------- | ------- |
| أبيض على green-6 (زر أساسي فاتح)             | `#ffffff` / `#267a57` | 5.2:1   |
| أبيض على green-8 (زر داكن)                   | `#ffffff` / `#1d5b45` | 8.0:1   |
| كريمي gold-0 على green-8 (نص البطل)          | `#fbf6ea` / `#1d5b45` | 7.4:1   |
| gold-3 على green-8 (نص ذهبي صغير)            | `#e5cd93` / `#1d5b45` | 5.1:1   |
| gold-4 على green-8 (أرقام وعناوين كبيرة فقط) | `#dfbe79` / `#1d5b45` | 4.5:1   |
| أسود على gold-4 (زر ذهبي)                    | `#000000` / `#dfbe79` | 11.8:1  |
| green-1 على green-8 (نص خافت)                | `#d3ebdf` / `#1d5b45` | 6.3:1   |
| green-6 رابط على الأبيض                      | `#267a57` / `#ffffff` | 5.2:1   |
| green-6 على الخلفية الكريمية                 | `#267a57` / `#fbf6ea` | 4.9:1   |
| green-4 رابط في الوضع الداكن                 | `#54a983` / `#242424` | 5.5:1   |

## قواعد الاستعمال

- **النص على الذهبي أسود دائماً**، وعلى الأخضر 6 فأغمق أبيض أو كريمي.
- **نص ذهبي صغير على الأخضر**: gold-3، لا gold-4 (يبقى gold-4 للأرقام والعناوين الكبيرة والزخرفة).
- **النقش** خافت دائماً (شفافية 0.10 إلى 0.14) وخلف المحتوى، ولا يوضع خلف نص صغير طويل في خلفية فاتحة.
- **زر ذهبي واحد** في كل شاشة لأهم دعوة، والباقي مخطّط أو أخضر.
- اتجاه RTL أولاً: استعمل الخصائص المنطقية (`inset-inline-start`، `margin-inline`) لا left/right.

## الاستعمال

**HTML/CSS عادي:** انسخ `tokens.css` و`pattern.svg` إلى المجلد نفسه، ثم:

```html
<link rel="stylesheet" href="tokens.css" />
<section class="afaq-hero">
  <p class="afaq-kicker">سطر تمهيدي</p>
  <h1>العنوان</h1>
  <a class="afaq-btn afaq-btn-accent" href="/book">احجز</a>
</section>
```

**Mantine:**

```tsx
import { MantineProvider, DirectionProvider } from '@mantine/core';
import { afaqTheme } from './theme-kit/mantine-theme';

<DirectionProvider initialDirection="rtl">
  <MantineProvider theme={afaqTheme} defaultColorScheme="auto">
    <Button color="gold.4">زر الدعوة</Button>
  </MantineProvider>
</DirectionProvider>;
```

للبطل والنقش في Mantine استورد `tokens.css` أيضاً واستعمل `className="afaq-hero"`. ولتباين النص الخافت في الوضع الفاتح اضبط `--mantine-color-dimmed: #5c636b` (انظر `apps/web/src/app.css`).

**Tailwind v4:** `@import './theme-kit/tailwind.css';` بعد `@import 'tailwindcss';`، ويمكن استيراد `tokens.css` معه للأصناف الجاهزة.

**مسار النقش:** في `tokens.css` يُشار إليه نسبياً (`url('pattern.svg')`). إن نقلته إلى `public/` غيّر المسار إلى `/pattern.svg`.
