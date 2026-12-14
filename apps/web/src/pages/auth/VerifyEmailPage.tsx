import { Alert, Anchor, Container, Loader, Stack, Title } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import { errorText } from '../../auth/errors';
import { useHashToken } from '../../auth/hashToken';
import { authStore } from '../../auth/store';

export const VerifyEmailPage = () => {
  const { t } = useTranslation();
  const token = useHashToken();
  const [state, setState] = useState<'working' | 'done' | 'error'>(token ? 'working' : 'error');
  const [error, setError] = useState<string>(t('auth.errors.INVALID_TOKEN'));
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    api
      .post('/api/v1/auth/email/verify', { token })
      .then(async () => {
        setState('done');
        await authStore.reloadMe().catch(() => undefined);
      })
      .catch((err: unknown) => {
        setError(errorText(t, err));
        setState('error');
      });
  }, [token, t]);

  return (
    <Container size={420} py="xl">
      <Stack>
        <Title order={1} size="h2">
          {t('account.verify.title')}
        </Title>
        {state === 'working' && <Loader aria-label={t('auth.loading')} />}
        {state === 'done' && (
          <Alert color="teal" role="status">
            {t('account.verify.done')}
          </Alert>
        )}
        {state === 'error' && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        <Anchor component={Link} to="/portal" ta="center">
          {t('account.toPortal')}
        </Anchor>
      </Stack>
    </Container>
  );
};
