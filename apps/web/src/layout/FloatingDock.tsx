import { Button } from '@mantine/core';
import { IconBrandWhatsapp } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { whatsappLink } from '@afaq/shared';
import { usePublicSite } from '../site/api';
import { CookieNotice } from './CookieNotice';
import { track } from '../analytics';

/**
 * زر «تحدّث معنا» على واتساب: الرقم والرسالة الجاهزة من إعدادات الموقع (التواصل)،
 * ويختفي إن أُطفئ من الإعدادات أو لم يكن الرقم بالصيغة الدولية.
 */
export const WhatsAppButton = () => {
  const { t, i18n } = useTranslation();
  const contact = usePublicSite().data?.settings?.contact;
  if (!contact || contact.whatsappButton === false) return null;
  const custom = i18n.language === 'en' ? contact.whatsappMessageEn : contact.whatsappMessageAr;
  const href = whatsappLink(contact.whatsapp, custom || t('whatsapp.defaultMessage'));
  if (!href) return null;
  return (
    // معلَم مستقل (axe region): كل محتوى الصفحة داخل معالم يتنقل بينها قارئ الشاشة
    <aside className="wa-float-wrap" aria-label={t('whatsapp.region')}>
      <Button
        component="a"
        href={href}
        onClick={() => track('whatsapp_click')}
        target="_blank"
        rel="noopener noreferrer"
        color="whatsapp.5"
        radius="xl"
        size="lg"
        className="wa-float"
        // يبدأ بالنص الظاهر نفسه (WCAG 2.5.3) ويبقى الاسم كاملاً حين يُخفى النص على الجوال
        aria-label={t('whatsapp.aria')}
        leftSection={<IconBrandWhatsapp size={26} stroke={1.75} aria-hidden />}
      >
        <span className="wa-float-label">{t('whatsapp.label')}</span>
      </Button>
    </aside>
  );
};

/**
 * العناصر العائمة أسفل الشاشة في حاوية واحدة حتى لا تتراكب: تنبيه الكوكيز في زاوية بداية السطر
 * وزر واتساب في زاوية نهايته (يسار العربية ويمين الإنجليزية)، وعلى الجوال الزر فوق التنبيه.
 * تأتي في آخر الصفحة فتبقى في نهاية ترتيب التنقل بلوحة المفاتيح.
 */
export const FloatingDock = ({ whatsapp }: { whatsapp: boolean }) => (
  <div className="float-dock">
    <CookieNotice />
    {whatsapp && <WhatsAppButton />}
  </div>
);
