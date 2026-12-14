import { Alert, Button, Container, PasswordInput, Stack, Title } from '@mantine/core';
import { notify } from '../../ui/notify';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MIN_PASSWORD_LENGTH } from '@afaq/shared';
import { errorText } from '../../auth/errors';
import { authStore, useAuth } from '../../auth/store';

export const ChangePasswordPage = () => {
  const { t } = useTranslation();
  const auth = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const redirected = useRef(false);
  useEffect(() => {
    if (auth.status === 'loading') void authStore.restore();
    // مرة واحدة فقط (انظر RequireAuth)
    if (auth.status === 'anonymous' && !redirected.current) {
      redirected.current = true;
      void navigate({ to: '/login', replace: true });
    }
  }, [auth.status, navigate]);

  const required = auth.status === 'authenticated' && auth.user.mustChangePassword;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next !== confirm) {
      setError(t('auth.mismatch'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authStore.changePassword(current, next);
      notify({ color: 'teal', message: t('auth.changed') });
      const kind = authStore.get().user?.kind;
      await navigate({ to: kind === 'staff' ? '/admin' : '/portal' });
    } catch (err) {
      setError(errorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Container size={420} py="xl">
      <form onSubmit={(e) => void submit(e)} noValidate>
        <Stack>
          <Title order={1} size="h2">
            {t('auth.changeTitle')}
          </Title>
          {required && <Alert color="yellow">{t('auth.changeRequired')}</Alert>}
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          <PasswordInput
            label={t('auth.currentPassword')}
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => setCurrent(e.currentTarget.value)}
          />
          <PasswordInput
            label={t('auth.newPassword')}
            description={t('auth.passwordHint')}
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            required
            value={next}
            onChange={(e) => setNext(e.currentTarget.value)}
          />
          <PasswordInput
            label={t('auth.confirmPassword')}
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.currentTarget.value)}
          />
          <Button type="submit" loading={busy}>
            {t('auth.changeTitle')}
          </Button>
        </Stack>
      </form>
    </Container>
  );
};
