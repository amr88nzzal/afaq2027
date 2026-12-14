import { Alert, Anchor, Button, Container, Stack, Text, TextInput, Title } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { UserKind } from '@afaq/shared';
import { api } from '../../api/client';
import { errorText } from '../../auth/errors';

/** طلب رابط الاستعادة: الرد نفسه سواء وُجد الحساب أم لا */
export const ForgotPasswordPage = ({ kind }: { kind: UserKind }) => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/v1/auth/password/forgot', { email, kind });
      setSent(true);
    } catch (err) {
      setError(errorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  const loginPath = kind === 'staff' ? '/admin/login' : '/login';
  return (
    <Container size={420} py="xl">
      <Stack>
        <Title order={1} size="h2">
          {t('account.forgot.title')}
        </Title>
        {sent ? (
          <Alert color="teal" role="status">
            {t('account.forgot.sent', { email })}
          </Alert>
        ) : (
          <form onSubmit={(e) => void submit(e)} noValidate>
            <Stack>
              <Text size="sm" c="dimmed">
                {t('account.forgot.body')}
              </Text>
              {error && (
                <Alert color="red" role="alert">
                  {error}
                </Alert>
              )}
              <TextInput
                label={t('auth.email')}
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.currentTarget.value)}
              />
              <Button type="submit" loading={busy}>
                {t('account.forgot.submit')}
              </Button>
            </Stack>
          </form>
        )}
        <Anchor component={Link} to={loginPath} ta="center">
          {t('account.backToLogin')}
        </Anchor>
      </Stack>
    </Container>
  );
};
