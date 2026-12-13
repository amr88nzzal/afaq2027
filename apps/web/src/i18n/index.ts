import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { parsePublicPath, type Lang } from '@afaq/shared';
import { ar } from './ar';
import { en } from './en';

export type { Lang };
const KEY = 'afaq.lang';

const stored = (): Lang => {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'ar' || v === 'en') return v;
  } catch {
    /* التخزين قد يكون محجوباً */
  }
  return 'ar';
};

export const dirOf = (lang: Lang): 'rtl' | 'ltr' => (lang === 'ar' ? 'rtl' : 'ltr');

export const applyDocumentLang = (lang: Lang): void => {
  document.documentElement.lang = lang;
  document.documentElement.dir = dirOf(lang);
};

export const setLang = async (lang: Lang): Promise<void> => {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* تجاهل */
  }
  await i18n.changeLanguage(lang);
  applyDocumentLang(lang);
};

/** الصفحات العامة: اللغة من الرابط (/en)، وغيرها: آخر اختيار للمستخدم */
const initial = (): Lang => {
  if (typeof window !== 'undefined') {
    const parsed = parsePublicPath(window.location.pathname);
    if (parsed) return parsed.lang;
  }
  return stored();
};

void i18n.use(initReactI18next).init({
  resources: { ar: { translation: ar }, en: { translation: en } },
  lng: initial(),
  fallbackLng: 'ar',
  interpolation: { escapeValue: false },
});
applyDocumentLang(initial());

export { i18n };
