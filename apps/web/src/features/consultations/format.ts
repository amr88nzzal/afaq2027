const locale = (lang: string) => (lang === 'en' ? 'en-GB' : 'ar');

/** منطقة المتصفح الزمنية (تُرسل مع الحجز لتُعرض الأوقات في البريد بتوقيت صاحبها) */
export const localZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

/** مفتاح اليوم المحلي YYYY-MM-DD لتجميع الأوقات */
export const dayKey = (iso: string): string => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const dayText = (lang: string, iso: string): string =>
  new Intl.DateTimeFormat(locale(lang), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(iso));

export const timeText = (lang: string, iso: string): string =>
  new Intl.DateTimeFormat(locale(lang), { timeStyle: 'short' }).format(new Date(iso));

export const whenText = (lang: string, iso: string): string =>
  new Intl.DateTimeFormat(locale(lang), { dateStyle: 'full', timeStyle: 'short' }).format(
    new Date(iso),
  );

/** قيمة حقل datetime-local بالتوقيت المحلي */
export const toLocalInput = (iso: string): string => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dayKey(iso)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const fromLocalInput = (value: string): string | null => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/** ألوان حالات الاستفسار والاجتماع من لوحة الثيم فقط */
export const INQUIRY_COLORS: Record<string, string> = {
  new: 'blue',
  contacted: 'cyan',
  qualified: 'teal',
  converted: 'green',
  closed: 'gray',
};
export const MEETING_COLORS: Record<string, string> = {
  scheduled: 'blue',
  completed: 'green',
  cancelled: 'gray',
  no_show: 'orange',
};
