import { Alert, Anchor, Button, Container, PasswordInput, Stack, Title } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MIN_PASSWORD_LENGTH } from '@afaq/shared';
import { api } from '../../api/client';
import { errorText } from '../../auth/errors';
import { useHashToken } from '../../auth/hashToken';

export const ResetPasswordPage = () => {
  const { t } = useTranslation();
  const token = useHashToken();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError(t('auth.mismatch'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/v1/auth/password/reset', { token, password });
      setDone(true);
    } catch (err) {
      setError(errorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Container size={420} py="xl">
      <Stack>
        <Title order={1} size="h2">
          {t('account.reset.title')}
        </Title>
        {!token ? (
          <Alert color="red" role="alert">
            {t('auth.errors.INVALID_TOKEN')}
          </Alert>
        ) : done ? (
          <Alert color="teal" role="status">
            {t('account.reset.done')}
          </Alert>
        ) : (
          <form onSubmit={(e) => void submit(e)} noValidate>
            <Stack>
              {error && (
                <Alert color="red" role="alert">
                  {error}
                </Alert>
              )}
              <PasswordInput
                label={t('auth.newPassword')}
                description={t('auth.passwordHint')}
                autoComplete="new-password"
                minLength={MIN_PASSWORD_LENGTH}
                required
                value={password}
                onChange={(e) => setPassword(e.currentTarget.value)}
              />
              <PasswordInput
                label={t('auth.confirmPassword')}
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.currentTarget.value)}
              />
              <Button type="submit" loading={busy}>
                {t('account.reset.submit')}
              </Button>
            </Stack>
          </form>
        )}
        <Anchor component={Link} to="/login" ta="center">
          {t('account.studentLogin')}
        </Anchor>
        <Anchor component={Link} to="/admin/login" ta="center" size="sm">
          {t('account.staffLogin')}
        </Anchor>
      </Stack>
    </Container>
  );
};
