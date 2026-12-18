#!/usr/bin/env python3
"""استخراج أصول شعار آفاق العالمية من الصورة الأصلية المعتمدة.

لا إعادة رسم ولا إعادة تلوين: تُقصّ العلامة والشعار الكامل من الصورة
المصدر (afaq-logo-original.webp بجانب هذا الملف) كما هي بتفاصيلها
وألوانها، وتُحوّل الخلفية البيضاء إلى شفافية بحواف نظيفة، ثم تُشتق
الشارة والأيقونات من العلامة المستخرجة نفسها دون أي تمديد للنسب.

الاستخدام: python3 tools/brand/gen_logo.py [مجلد الإخراج = apps/web/public/brand]
يتطلب Pillow وnumpy. أيقونات favicon تُكتب في المجلد الأب لمجلد الإخراج.
"""

import os
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, "afaq-logo-original.webp")
CREAM = (251, 246, 234, 255)


def white_to_alpha(rgb: np.ndarray) -> Image.Image:
    """أبيض -> شفاف مع فكّ مزج الحواف المضادة للتعرّج.

    البكسلات المشبعة (الزمردي/الذهبي) تبقى معتمة بألوانها الأصلية حرفيًا،
    والبيضاء النقية (بما فيها الفراغات الداخلية بين البوابتين) تصبح شفافة،
    وبكسلات الحافة شبه البيضاء تصبح شبه شفافة بلون مفكوك المزج حتى لا
    تظهر هالة بيضاء على الخلفيات الداكنة.
    """
    img = rgb.astype(np.float64)
    dist = 255.0 - img.min(axis=2)  # البعد عن الأبيض
    alpha = np.clip((dist - 8.0) / 52.0, 0.0, 1.0)
    a = alpha[..., None]
    color = np.where(a > 0, (img - (1.0 - a) * 255.0) / np.maximum(a, 1e-6), 0.0)
    # حيث ألفا كاملة نُبقي اللون الأصلي تمامًا
    color = np.where(a >= 1.0, img, np.clip(color, 0, 255))
    rgba = np.dstack([color, alpha * 255.0]).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def content_bbox(mask: np.ndarray, pad: int = 6):
    rows = np.where(mask.any(axis=1))[0]
    cols = np.where(mask.any(axis=0))[0]
    h, w = mask.shape
    return (
        max(cols.min() - pad, 0),
        max(rows.min() - pad, 0),
        min(cols.max() + pad + 1, w),
        min(rows.max() + pad + 1, h),
    )


def fit(mark: Image.Image, box_w: int, box_h: int) -> Image.Image:
    """تصغير العلامة داخل صندوق مع الحفاظ على نسبتها الأصلية تمامًا."""
    scale = min(box_w / mark.width, box_h / mark.height)
    size = (round(mark.width * scale), round(mark.height * scale))
    return mark.resize(size, Image.LANCZOS)


def badge(mark: Image.Image, w: int, h: int, radius: int, pad: int) -> Image.Image:
    """شارة كريمية مستديرة تحمل العلامة الأصلية كما هي على الأبيض."""
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(img).rounded_rectangle([0, 0, w - 1, h - 1], radius, fill=CREAM)
    inner = fit(mark, w - 2 * pad, h - 2 * pad)
    img.alpha_composite(inner, ((w - inner.width) // 2, (h - inner.height) // 2))
    return img


def app_icon(mark: Image.Image, size: int) -> Image.Image:
    """أيقونة مربعة كريمية (بلا شفافية) بالعلامة الأصلية في المنتصف."""
    img = Image.new("RGBA", (size, size), CREAM)
    inner = fit(mark, round(size * 0.86), round(size * 0.86))
    img.alpha_composite(inner, ((size - inner.width) // 2, (size - inner.height) // 2))
    return img


def main() -> None:
    out = sys.argv[1] if len(sys.argv) > 1 else "apps/web/public/brand"
    public = os.path.dirname(os.path.abspath(out))
    os.makedirs(out, exist_ok=True)

    src = Image.open(SOURCE).convert("RGB")
    rgb = np.asarray(src)
    mask = (255 - rgb.astype(int)).max(axis=2) > 30

    # العلامة: كل المحتوى فوق فجوة ما قبل الاسم (أول فجوة أفقية كبيرة)
    rows = np.where(mask.any(axis=1))[0]
    gaps = np.where(np.diff(rows) > 20)[0]
    mark_bottom = rows[gaps[0]] if len(gaps) else rows.max()
    mark_mask = mask.copy()
    mark_mask[mark_bottom + 1 :, :] = False
    mark = white_to_alpha(rgb).crop(content_bbox(mark_mask))

    # الشعار الكامل: العلامة + الاسم كما في الصورة الأصلية
    lockup = white_to_alpha(rgb).crop(content_bbox(mask))

    def save(img: Image.Image, path: str, **kw) -> None:
        img.save(path, **kw)
        print(os.path.basename(path), img.size, os.path.getsize(path))

    mark_web = fit(mark, 720, 720)
    save(mark_web, os.path.join(out, "afaq-mark.webp"), quality=92)
    save(badge(mark, 320, 267, 38, 22), os.path.join(out, "afaq-mark-badge.webp"), quality=92)
    lockup_web = fit(lockup, 800, 900)
    save(lockup_web, os.path.join(out, "afaq-logo.webp"), quality=92)

    icon512 = app_icon(mark, 512)
    save(icon512, os.path.join(out, "logo-512.webp"), quality=92)
    save(app_icon(mark, 192), os.path.join(out, "logo-192.png"), optimize=True)
    save(app_icon(mark, 96), os.path.join(out, "logo-96.webp"), quality=92)
    save(app_icon(mark, 180).convert("RGB"), os.path.join(public, "apple-touch-icon.png"), optimize=True)
    save(app_icon(mark, 32), os.path.join(public, "favicon-32.png"), optimize=True)
    app_icon(mark, 256).save(
        os.path.join(public, "favicon.ico"),
        sizes=[(16, 16), (32, 32), (48, 48)],
    )
    print("favicon.ico", os.path.getsize(os.path.join(public, "favicon.ico")))


if __name__ == "__main__":
    main()
