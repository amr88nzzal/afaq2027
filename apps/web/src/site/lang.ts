import { useTranslation } from 'react-i18next';
import { BRAND_NAME, type Lang } from '@afaq/shared';

/** لغة الواجهة الحالية بنوعها */
export const useLang = (): Lang => {
  const { i18n } = useTranslation();
  return i18n.language === 'en' ? 'en' : 'ar';
};

/**
 * معامل اللغة الاختياري لروابط الموقع العام (/{-$lang}/...): undefined للعربية فيبقى الرابط
 * بلا بادئة، و'en' للإنجليزية.
 */
export const useLangParam = (): { lang: 'en' | undefined } => ({
  lang: useLang() === 'en' ? 'en' : undefined,
});

export const useBrand = (): string => BRAND_NAME[useLang()];
