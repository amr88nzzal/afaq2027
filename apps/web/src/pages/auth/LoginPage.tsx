import {
  Alert,
  Anchor,
  Button,
  Container,
  PasswordInput,
  Stack,
  TextInput,
  Title,
} from '@mantine/core';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { UserKind } from '@afaq/shared';
import { errorText } from '../../auth/errors';
import { authStore } from '../../auth/store';

/** وجهة آمنة بعد الدخول: مسار داخلي فقط (لا روابط خارجية) */
export const safeRedirect = (value: unknown, fallback: string): string =>
  typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : fallback;

type Props = { kind: UserKind; redirect?: string };

export const LoginPage = ({ kind, redirect }: Props) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await authStore.login(kind, email, password);
      const home = kind === 'staff' ? '/admin' : '/portal';
      await navigate({
        to: user.mustChangePassword ? '/account/password' : safeRedirect(redirect, home),
      });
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
          <Title order={2}>{t(kind === 'staff' ? 'auth.staffTitle' : 'auth.studentTitle')}</Title>
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          <TextInput
            label={t('auth.email')}
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.currentTarget.value)}
          />
          <PasswordInput
            label={t('auth.password')}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.currentTarget.value)}
          />
          <Button type="submit" loading={busy}>
            {t('auth.login')}
          </Button>
          {kind === 'student' && (
            <Anchor component={Link} to="/register" ta="center">
              {t('auth.noAccount')}
            </Anchor>
          )}
        </Stack>
      </form>
    </Container>
  );
};
