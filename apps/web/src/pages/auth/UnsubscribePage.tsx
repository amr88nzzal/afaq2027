import { Alert, Anchor, Button, Container, Stack, Text, Title } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import { errorText } from '../../auth/errors';
import { setLang } from '../../i18n';

/** رمز الإيقاف من الجزء # (معرّف.توقيع بـ base64url) ثم يُمسح من شريط العنوان */
const readToken = (): string | null => {
  const m = /(?:^#|&)token=([A-Za-z0-9_-]{10,100}\.[A-Za-z0-9_-]{10,100})(?:&|$)/.exec(
    window.location.hash,
  );
  return m ? m[1]! : null;
};

/**
 * إيقاف تذكيرات المتابعة من رابط البريد بلا تسجيل دخول. زر صريح لا إيقاف تلقائي
 * (زر «إلغاء الاشتراك» في Gmail وYahoo يوقفها مباشرة عبر الخادم).
 */
export const UnsubscribePage = () => {
  const { t } = useTranslation();
  const [token] = useState(() => {
    const value = readToken();
    if (new URLSearchParams(window.location.search).get('lang') === 'en') setLang('en');
    if (value) window.history.replaceState(window.history.state, '', window.location.pathname);
    return value;
  });
  const [state, setState] = useState<'idle' | 'working' | 'done' | 'error'>(
    token ? 'idle' : 'error',
  );
  const [error, setError] = useState<string>(t('auth.errors.INVALID_TOKEN'));
  useEffect(() => {
    if (!token) setError(t('auth.errors.INVALID_TOKEN'));
  }, [token, t]);

  const confirm = () => {
    setState('working');
    api
      .post('/api/v1/follow-ups/unsubscribe', { token })
      .then(() => setState('done'))
      .catch((err: unknown) => {
        setError(errorText(t, err));
        setState('error');
      });
  };

  return (
    <Container size={460} py="xl">
      <Stack>
        <Title order={1} size="h2">
          {t('unsubscribe.title')}
        </Title>
        {(state === 'idle' || state === 'working') && (
          <>
            <Text>{t('unsubscribe.body')}</Text>
            <Button onClick={confirm} loading={state === 'working'}>
              {t('unsubscribe.confirm')}
            </Button>
          </>
        )}
        {state === 'done' && (
          <Alert color="teal" role="status">
            {t('unsubscribe.done')}
          </Alert>
        )}
        {state === 'error' && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        <Text size="sm" c="dimmed">
          {t('unsubscribe.accountHint')}{' '}
          <Anchor component={Link} to="/portal/account" underline="always">
            {t('unsubscribe.account')}
          </Anchor>
        </Text>
      </Stack>
    </Container>
  );
};
