/**
 * فحص صارم لملف SVG قبل تحويله إلى صورة نقطية (مأخوذ من مستودع HR): لا سكربت ولا موارد خارجية
 * ولا كيانات. الصورة المحفوظة دائماً WebP، فلا يصل SVG نفسه إلى المتصفح أبداً.
 * Strict SVG gate before rasterising; the stored image is always WebP.
 */
export const looksLikeSvg = (buf: Buffer): boolean => {
  const head = buf
    .subarray(0, 4096)
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimStart();
  return head.startsWith('<') && /<svg[\s>/]/i.test(head);
};

const FORBIDDEN: [RegExp, string][] = [
  [/<\s*script/i, 'script'],
  [/<\s*foreignObject/i, 'foreignObject'],
  [/<\s*(iframe|object|embed|audio|video|animate|set|use)\b/i, 'embed'],
  [/\son[a-z]+\s*=/i, 'event-handler'],
  [/javascript\s*:/i, 'javascript-url'],
  [/<!ENTITY/i, 'entity'],
  [/<!DOCTYPE[^>]*\[/i, 'doctype-subset'],
  [/@import\b/i, 'css-import'],
  [/(xlink:)?href\s*=\s*["']\s*(?!data:image\/(png|jpeg);base64,|#)/i, 'external-href'],
  [/url\(\s*["']?\s*(?!#)/i, 'external-url'],
];

/** يعيد رموز المشكلات (فارغة = آمن) */
export const checkSvg = (buf: Buffer): string[] => {
  const text = buf.toString('utf8');
  return FORBIDDEN.filter(([re]) => re.test(text)).map(([, code]) => code);
};
