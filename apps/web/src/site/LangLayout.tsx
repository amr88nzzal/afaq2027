import { Outlet } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { setLang } from '../i18n';
import { SiteFooter } from './SiteFooter';

/**
 * غلاف الموقع العام (/{-$lang}/...): المسار هو مصدر اللغة، فإن اختلفت لغة الواجهة عنه
 * تُبدَّل لتطابقه (روابط /en تفتح بالإنجليزية دائماً، وبلا بادئة بالعربية).
 */
export const LangLayout = ({ lang }: { lang: 'en' | undefined }) => {
  const { i18n } = useTranslation();
  const want = lang === 'en' ? 'en' : 'ar';
  useEffect(() => {
    if (i18n.language !== want) void setLang(want);
  }, [want, i18n.language]);
  return (
    <div className="site">
      <Outlet />
      <SiteFooter />
    </div>
  );
};
