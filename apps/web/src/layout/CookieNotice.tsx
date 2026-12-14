import { Anchor, Button, Group, Paper, Text } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLangParam } from '../site/lang';

/** يُرفع الإصدار إن تغيّر ما نستعمله (مثلاً إضافة كوكيز اختيارية) فيظهر التنبيه للجميع من جديد */
export const COOKIE_NOTICE_KEY = 'afaq.cookieNotice';
export const COOKIE_NOTICE_VERSION = '1';

const readDismissed = () => {
  try {
    return localStorage.getItem(COOKIE_NOTICE_KEY) === COOKIE_NOTICE_VERSION;
  } catch {
    return false;
  }
};

/**
 * تنبيه الكوكيز: الموقع يستعمل الضروري فقط (كوكي جلسة httpOnly لتسجيل الدخول، وتفضيل اللغة
 * والمظهر في المتصفح)، ولا تحليلات أو إعلانات، فيكفي إعلام بلا طلب موافقة. ليس نافذة حوارية:
 * لا يحبس التركيز ولا يحجب الصفحة، ويبقى في نهاية ترتيب التنقل بلوحة المفاتيح.
 */
export const CookieNotice = () => {
  const { t } = useTranslation();
  const lp = useLangParam();
  const [dismissed, setDismissed] = useState(readDismissed);
  if (dismissed) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(COOKIE_NOTICE_KEY, COOKIE_NOTICE_VERSION);
    } catch {
      // التخزين محظور (تصفح خاص صارم): يُخفى في هذه الزيارة فقط
    }
    setDismissed(true);
  };
  return (
    <Paper
      component="section"
      aria-label={t('cookies.label')}
      className="cookie-notice"
      shadow="lg"
      radius="md"
      p="md"
      withBorder
    >
      <Group gap="sm" justify="space-between" wrap="wrap">
        <Text size="sm" className="cookie-notice-text">
          {t('cookies.text')}{' '}
          <Anchor
            inherit
            data-inherit="true"
            renderRoot={(p) => (
              <Link {...p} to="/{-$lang}/privacy" params={lp} hash="privacy-cookies" />
            )}
          >
            {t('cookies.more')}
          </Anchor>
        </Text>
        <Button size="sm" onClick={dismiss}>
          {t('cookies.ok')}
        </Button>
      </Group>
    </Paper>
  );
};
