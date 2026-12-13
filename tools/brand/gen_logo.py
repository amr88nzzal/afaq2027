"""يولّد شعار آفاق المتجه (SVG): إعادة رسم الشعار الأصلي نفسه (قبعة + كرة أرضية + كتاب + AFAQ GLOBAL).

الاستخدام: ضع Cinzel Bold في fonts/cinzel.ttf و Noto Sans Medium في fonts/noto.ttf (Google Fonts، رخصة OFL)
ثم: python3 tools/brand/gen_logo.py apps/web/public/brand
النصوص تُحوَّل إلى مسارات، فالملفات الناتجة لا تحتاج أي خط.
"""
import os
import sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = {k: TTFont(os.path.join(HERE, "fonts", f"{k}.ttf")) for k in ("cinzel", "noto")}


def text_path(s, font, size, cx, baseline, spacing=0.0):
    f = FONTS[font]
    gs = f.getGlyphSet()
    cmap = f.getBestCmap()
    upm = f["head"].unitsPerEm
    sc = size / upm
    names = [cmap[ord(c)] for c in s]
    widths = [gs[n].width * sc for n in names]
    total = sum(widths) + spacing * (len(s) - 1)
    x = cx - total / 2
    pen = SVGPathPen(gs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
    for n, w in zip(names, widths):
        tp = TransformPen(pen, (sc, 0, 0, -sc, x, baseline))
        gs[n].draw(tp)
        x += w + spacing
    return pen.getCommands(), total


GOLD_GRAD = """
  <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#F7E08A"/>
    <stop offset=".45" stop-color="#D9AE45"/>
    <stop offset="1" stop-color="#A8771F"/>
  </linearGradient>
  <linearGradient id="gd" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#C99A2E"/>
    <stop offset="1" stop-color="#7E5710"/>
  </linearGradient>
  <linearGradient id="gh" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#FFF1B8"/>
    <stop offset=".5" stop-color="#E2B954"/>
    <stop offset="1" stop-color="#9E6E1A"/>
  </linearGradient>"""


def emblem(gold, dark, glow):
    """القبعة + الكرة الأرضية + الكتاب المفتوح. الفواصل بين الأجزاء قصّ شفاف (mask) لتعمل على أي خلفية."""
    skull = "M204 136 L308 136 L305 180 C290 172 273 169 256 169 C239 169 222 172 207 180 Z"
    board = "M256 85 L382 126 L256 163 L130 126 Z"
    return f"""
  <g mask="url(#mGlobe)"><circle cx="256" cy="214" r="74" fill="{gold}"/></g>
  <path fill="{gold}" d="M256 312 C228 292 178 284 116 290 L110 272 C172 262 226 270 256 292 C286 270 340 262 402 272 L396 290 C334 284 284 292 256 312 Z"/>
  <path fill="{gold}" d="M256 330 C226 312 174 304 106 310 L100 296 C112 295 116 294 116 294 C178 288 228 296 256 318 C284 296 334 288 396 294 C396 294 400 295 412 296 L406 310 C338 304 286 312 256 330 Z"/>
  <path fill="{gold}" d="M253 296 h6 v26 h-6 z"/>
  <path fill="{gold}" mask="url(#mSkull)" d="{skull}"/>
  <path fill="{gold}" mask="url(#mBoard)" d="{board}"/>
  <path fill="none" stroke="{gold}" stroke-width="4" stroke-linecap="round" d="M250 127 C220 131 176 133 160 137 L160 178"/>
  <path fill="{gold}" d="M154 176 h12 l5 34 c-7 4 -15 4 -22 0 z"/>
"""


def globe_mask(_):
    skull = "M204 136 L308 136 L305 180 C290 172 273 169 256 169 C239 169 222 172 207 180 Z"
    board = "M256 85 L382 126 L256 163 L130 126 Z"
    r = '<rect x="-100" y="-100" width="712" height="712" fill="#fff"/>'
    return f"""
  <mask id="mGlobe" maskUnits="userSpaceOnUse" x="-100" y="-100" width="712" height="712">
    {r}
    <g fill="none" stroke="#000" stroke-width="4.5">
      <ellipse cx="256" cy="214" rx="28" ry="74"/>
      <ellipse cx="256" cy="214" rx="56" ry="74"/>
      <line x1="256" y1="140" x2="256" y2="288"/>
      <path d="M190 180 Q256 194 322 180"/>
      <line x1="182" y1="214" x2="330" y2="214"/>
      <path d="M190 248 Q256 234 322 248"/>
    </g>
    <path d="{skull}" fill="#000" stroke="#000" stroke-width="10" stroke-linejoin="round"/>
  </mask>
  <mask id="mSkull" maskUnits="userSpaceOnUse" x="-100" y="-100" width="712" height="712">
    {r}
    <path d="{board}" fill="#000" stroke="#000" stroke-width="10" stroke-linejoin="round"/>
  </mask>
  <mask id="mBoard" maskUnits="userSpaceOnUse" x="-100" y="-100" width="712" height="712">
    {r}
    <circle cx="256" cy="124" r="7" fill="#000"/>
    <circle cx="256" cy="124" r="4" fill="#fff"/>
  </mask>"""


def build(style):
    """style: metal-disc | metal-clear | flat-clear | mark-metal | mark-flat | mono"""
    mark_only = style.startswith("mark")
    metal = "metal" in style
    disc = style.endswith("disc")
    mono = style == "mono"
    light = style.endswith("-light")
    gold = "currentColor" if mono else ("url(#g)" if metal else "#D4A73C")
    ring = "currentColor" if mono else ("url(#gh)" if metal else "#D4A73C")
    if light:
        gold = ring = "url(#gd)"
    dark = "#0E0E0E" if disc else "none"
    defs = (GOLD_GRAD if (metal) else "") + globe_mask(False)
    out = []
    if disc:
        out.append('<circle cx="256" cy="256" r="246" fill="#0E0E0E"/>')
    out.append(f'<circle cx="256" cy="256" r="240" fill="none" stroke="{ring}" stroke-width="14"/>')
    out.append(f'<circle cx="256" cy="256" r="223" fill="none" stroke="{ring}" stroke-width="3"/>')
    if mark_only:
        # نسخة مصغّرة: الرمز أكبر ومتمركز، بلا نص (للأحجام الصغيرة والأيقونة)
        body = emblem(gold, dark, gold)
        out.append(f'<g transform="translate(256 256) scale(1.2) translate(-256 -212)">{body}</g>')
    else:
        out.append(f'<g transform="translate(0 -6)">{emblem(gold, dark, gold)}</g>')
        d, _ = text_path("AFAQ", "cinzel", 78, 256, 394, 3)
        out.append(f'<path fill="{gold}" d="{d}"/>')
        d, w = text_path("GLOBAL", "cinzel", 28, 256, 428, 6)
        out.append(f'<path fill="{gold}" d="{d}"/>')
        out.append(f'<path fill="{gold}" d="M{256-w/2-58} 417.5 h46 v3 h-46 z M{256+w/2+12} 417.5 h46 v3 h-46 z"/>')
        d, _ = text_path("Education & Migration", "noto", 16, 256, 452, 0.5)
        out.append(f'<path fill="{gold}" d="{d}"/>')
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="AFAQ GLOBAL"><defs>{defs}</defs>{"".join(out)}</svg>'
    return svg


# النمط المعتمد (2026-12-13): ذهبي متدرّج على خلفية شفافة
OUTPUTS = {
    "afaq-logo.svg": "metal-clear",  # الشعار الكامل للخلفيات الداكنة/الخضراء
    "afaq-logo-on-light.svg": "metal-clear-light",  # ذهبي أغمق للخلفيات الفاتحة
    "afaq-mark.svg": "mark-metal",  # الرمز بلا نص: الرأس والأيقونة
    "afaq-mark-on-light.svg": "mark-metal-light",
}

if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    os.makedirs(out, exist_ok=True)
    for name, style in OUTPUTS.items():
        with open(os.path.join(out, name), "w", encoding="utf-8") as f:
            f.write(build(style) + "\n")
        print(name)
