"""يولّد شعار آفاق العالمية المتجه (SVG) — الشعار المعتمد نهائيًا 2026-12-18.

مطابق للصورة المرجعية المعتمدة: بوابة مدبّبة زمردية خارجية وبوابة ذهبية
داخلية، قمة A زمردية (شكل شيفرون بلا عارضة) داخلها، وطريق قطري بشريطين
زمردي وذهبي يصعد من أسفل اليسار إلى قرص شمس ذهبية خلف البوابة أعلى اليمين
بأشعة قصيرة سميكة مستديرة الأطراف. البوابة تحجب الجزء الأيسر من قرص الشمس
فيظهر نحو ثلثيه، وطرف الطريق يقف عند حافة القرص والشق الأبيض بين الشريطين
على استقامة واحدة مع زاوية الطريق دون انكسار.
الاستخدام: python3 tools/brand/gen_logo.py apps/web/public/brand
الألوان: زمردي وذهبي من ثيم الموقع (apps/web/src/theme.ts).
نص الشعار الكامل عنصر <text> بخط El Messiri مع بدائل عربية؛ الرمز وحده بلا نص.
نسخة الخلفية الداكنة: الزمردي يصبح كريميًا والذهبي يبقى.
"""
import math
import os
import sys

EMERALD, EMERALD_DARK = "#0b5b43", "#07402e"
GOLD, GOLD_DARK, GOLD_LIGHT, CREAM = "#c49a35", "#a37c26", "#e3c078", "#fbf6ea"

# هندسة العلامة في مساحة 520x430
SUN_CX, SUN_CY, SUN_R = 400, 128, 52
TIP_X, TIP_Y = 368, 170  # طرف الطريق: على محيط قرص الشمس تمامًا


def rays(color):
    """أشعة شمس قصيرة سميكة مستديرة الأطراف كما في المرجع."""
    out = []
    for deg in (-122, -90, -58, -28, 0, 32, 62, 92):
        a = math.radians(deg)
        x1 = SUN_CX + (SUN_R + 13) * math.cos(a)
        y1 = SUN_CY + (SUN_R + 13) * math.sin(a)
        x2 = SUN_CX + (SUN_R + 34) * math.cos(a)
        y2 = SUN_CY + (SUN_R + 34) * math.sin(a)
        out.append(
            f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}"/>'
        )
    lines = "\n      ".join(out)
    return (
        f'<g stroke="{color}" stroke-width="13" stroke-linecap="round">\n'
        f"      {lines}\n    </g>"
    )


def mark_inner(main, main_dark, gold, gold_dark):
    """الرمز: شمس خلف البوابة، بوابتان، قمة A، وطريق قطري إلى الشمس."""
    return f"""  <!-- الشمس خلف البوابة: قناع يقتطع منها ما وراء ظل البوابة مع فجوة فاصلة -->
  <defs>
    <mask id="sun-behind-arch" maskUnits="userSpaceOnUse" x="0" y="0" width="520" height="430">
      <rect x="0" y="0" width="520" height="430" fill="#fff"/>
      <path d="M98 430 V142 L245 44 L370 126 V430 Z" fill="#000"/>
    </mask>
  </defs>
  <g mask="url(#sun-behind-arch)">
  {rays(gold)}
  <circle cx="{SUN_CX}" cy="{SUN_CY}" r="{SUN_R}" fill="{gold}"/>
  </g>
  <!-- البوابة الذهبية الداخلية: ساق يسرى مدبّبة الأسفل ووجه جانبي أيمن -->
  <path d="M158 348 L158 182 L245 118 L332 176 L332 238 L302 238 L302 192 L245 152 L188 196 L188 306 Z" fill="{gold}"/>
  <!-- قمة A الزمردية (شيفرون): ساق يسرى طويلة تنحدر يسارًا وساق يمنى قصيرة -->
  <path d="M245 178 L298 278 L264 278 L242 228 L205 342 L176 342 Z" fill="{main}"/>
  <!-- البوابة الزمردية الخارجية -->
  <path d="M108 352 L108 146 L245 56 L362 132 L362 214 L328 214 L328 150 L245 94 L142 162 L142 352 Z" fill="{main}"/>
  <!-- وجه جانبي أغمق لساق البوابة اليمنى -->
  <path d="M362 132 L362 214 L346 214 L346 142 Z" fill="{main_dark}"/>
  <!-- ساق البوابة اليمنى أسفل الطريق، مدبّبة الأسفل -->
  <path d="M332 268 L362 248 L362 388 L300 324 Z" fill="{main}"/>
  <path d="M346 258 L362 248 L362 388 L346 372 Z" fill="{main_dark}"/>
  <!-- الطريق القطري: شريط زمردي وشريط ذهبي يلتقيان في طرف واحد عند حافة قرص الشمس،
       والشق الأبيض بينهما مستقيم على زاوية الطريق نفسها -->
  <path d="M{TIP_X} {TIP_Y} L52 408 L128 408 Z" fill="{main}"/>
  <path d="M{TIP_X - 6} {TIP_Y + 14} L152 408 L234 408 Z" fill="{gold}"/>"""


HEAD = (
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    "<!-- شعار آفاق العالمية المعتمد: بوابتان وقمة A وطريق إلى الشمس -->\n"
)


def mark():
    return f"""{HEAD}<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 430" role="img" aria-label="آفاق العالمية AFAQ GLOBAL">
{mark_inner(EMERALD, EMERALD_DARK, GOLD, GOLD_DARK)}
</svg>
"""


def mark_dark():
    """للخلفيات الداكنة والخضراء: الزمردي يصبح كريميًا والذهبي يبقى."""
    return f"""{HEAD}<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 430" role="img" aria-label="آفاق العالمية AFAQ GLOBAL">
{mark_inner(CREAM, GOLD_LIGHT, GOLD, GOLD_DARK)}
</svg>
"""


def app_icon():
    """أيقونة تطبيق مربعة كريمية تحمل الرمز بألوانه الأصلية."""
    return f"""{HEAD}<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" role="img" aria-label="آفاق العالمية AFAQ GLOBAL">
  <rect x="4" y="4" width="392" height="392" rx="84" fill="{CREAM}"/>
  <g transform="translate(28 58) scale(0.66)">
{mark_inner(EMERALD, EMERALD_DARK, GOLD, GOLD_DARK)}
  </g>
</svg>
"""


def lockup(word, sub, dark):
    inner = (
        mark_inner(CREAM, GOLD_LIGHT, GOLD, GOLD_DARK)
        if dark
        else mark_inner(EMERALD, EMERALD_DARK, GOLD, GOLD_DARK)
    )
    return f"""{HEAD}<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 780" role="img" aria-label="آفاق العالمية AFAQ GLOBAL">
  <g transform="translate(30 6) scale(1.19)">
{inner}
  </g>
  <text x="340" y="632" text-anchor="middle" font-family="'El Messiri','Noto Sans Arabic Variable','Noto Sans Arabic',sans-serif" font-size="88" font-weight="700" fill="{word}">آفاق العالمية</text>
  <text x="348" y="704" text-anchor="middle" font-family="'El Messiri',Georgia,serif" font-size="36" font-weight="700" letter-spacing="12" fill="{sub}">AFAQ GLOBAL</text>
</svg>
"""


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    os.makedirs(out, exist_ok=True)
    files = {
        "afaq-mark.svg": mark(),
        "afaq-mark-on-light.svg": mark(),
        "afaq-mark-on-dark.svg": mark_dark(),
        "afaq-app-icon.svg": app_icon(),
        "afaq-logo.svg": lockup(CREAM, GOLD_LIGHT, True),
        "afaq-logo-on-light.svg": lockup(EMERALD, GOLD, False),
    }
    for name, svg in files.items():
        with open(os.path.join(out, name), "w", encoding="utf-8") as f:
            f.write(svg)
        print(name)


if __name__ == "__main__":
    main()
