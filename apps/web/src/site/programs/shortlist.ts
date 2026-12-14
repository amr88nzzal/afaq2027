import { useSyncExternalStore } from 'react';
import { SHORTLIST_MAX } from '@afaq/shared';

/**
 * القائمة المختصرة (التخصصات المحفوظة للمقارنة) في متصفح الزائر فقط: معرّفات تخصصات عامة
 * بلا أي بيانات شخصية، ولا تُرسل إلى الخادم إلا حين تُفتح صفحة المقارنة. تخزين يطلبه الزائر
 * بنفسه (زر «احفظ») فهو ضروري للخدمة ولا يحتاج موافقة (قسم الكوكيز في الخصوصية).
 */
const KEY = 'afaq.shortlist';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const listeners = new Set<() => void>();
let cache: string[] | null = null;

const read = (): string[] => {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    cache = Array.isArray(raw)
      ? raw
          .filter((v): v is string => typeof v === 'string' && UUID_RE.test(v))
          .slice(0, SHORTLIST_MAX)
      : [];
  } catch {
    cache = [];
  }
  return cache;
};

const write = (ids: string[]) => {
  cache = ids;
  try {
    if (ids.length) localStorage.setItem(KEY, JSON.stringify(ids));
    else localStorage.removeItem(KEY);
  } catch {
    // تصفح خاص أو تخزين ممتلئ: تبقى القائمة في الذاكرة لهذه الزيارة
  }
  listeners.forEach((l) => l());
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  // تبويب آخر غيّر القائمة
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      l();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener('storage', onStorage);
  };
};

export const shortlist = {
  get: read,
  has: (id: string) => read().includes(id),
  /** يضيف التخصص؛ false إن امتلأت القائمة */
  add: (id: string): boolean => {
    const ids = read();
    if (ids.includes(id)) return true;
    if (ids.length >= SHORTLIST_MAX) return false;
    write([...ids, id]);
    return true;
  },
  remove: (id: string) => write(read().filter((x) => x !== id)),
  /** يدمج قائمة مشارَكة برابط مع المحفوظ (حتى الحد الأقصى) */
  merge: (incoming: string[]) =>
    write(
      [...new Set([...read(), ...incoming.filter((v) => UUID_RE.test(v))])].slice(0, SHORTLIST_MAX),
    ),
  clear: () => write([]),
  /** للاختبارات */
  reset: () => {
    cache = null;
  },
};

/** يحلل ?ids=a,b من رابط مشارَك */
export const parseIds = (raw: string | undefined): string[] =>
  [...new Set((raw ?? '').split(',').filter((v) => UUID_RE.test(v)))].slice(0, SHORTLIST_MAX);

export const useShortlist = (): string[] => useSyncExternalStore(subscribe, read, () => []);
