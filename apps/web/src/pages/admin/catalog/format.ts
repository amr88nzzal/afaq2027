/** اختيار النص حسب اللغة مع الرجوع للأخرى إن كان فارغاً */
export const loc = (lang: string, ar: string | null, en: string | null): string =>
  (lang === 'en' ? en || ar : ar || en) ?? '';

const locale = (lang: string) => (lang === 'en' ? 'en-GB' : 'ar');

/** اسم الشهر من المتصفح (بلا نص ثابت) */
export const monthName = (lang: string, month: number): string =>
  new Intl.DateTimeFormat(locale(lang), { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2027, month - 1, 1)),
  );

export const money = (lang: string, amount: number, currency: string): string =>
  new Intl.NumberFormat(locale(lang), {
    style: 'currency',
    currency,
    // £ بدلاً من UK£ في العربية
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: 0,
  }).format(amount);

export const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
