import {
  Alert,
  Anchor,
  Button,
  Container,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Me, UserKind } from '@afaq/shared';
import { ApiError } from '../../api/client';
import { errorText } from '../../auth/errors';
import { authStore } from '../../auth/store';

/** وجهة آمنة بعد الدخول: مسار داخلي فقط (لا روابط خارجية) */
export const safeRedirect = (value: unknown, fallback: string): string =>
  typeof value === 'string' &&
  value.startsWith('/') &&
  !value.startsWith('//') &&
  !value.includes('\\')
    ? value
    : fallback;

type Props = { kind: UserKind; redirect?: string };

export const LoginPage = ({ kind, redirect }: Props) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // الخطوة الثانية للموظف حين يكون التحقق الثنائي مفعّلاً
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [code, setCode] = useState('');

  const goHome = async (user: Me) => {
    const home = kind === 'staff' ? '/admin' : '/portal';
    await navigate({
      to: user.mustChangePassword ? '/account/password' : safeRedirect(redirect, home),
    });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mfaToken) {
        await goHome(await authStore.loginMfa(mfaToken, code));
        return;
      }
      const result = await authStore.login(kind, email, password);
      if ('mfaToken' in result) {
        setMfaToken(result.mfaToken);
        setPassword('');
      } else await goHome(result.user);
    } catch (err) {
      // انتهت مهلة الخطوة الثانية: نعود لكلمة المرور
      if (err instanceof ApiError && err.code === 'MFA_EXPIRED') {
        setMfaToken(null);
        setCode('');
      }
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
            {t(kind === 'staff' ? 'auth.staffTitle' : 'auth.studentTitle')}
          </Title>
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          {mfaToken ? (
            <>
              <Text size="sm">{t('account.mfa.prompt')}</Text>
              <TextInput
                label={t('account.mfa.code')}
                description={t('account.mfa.codeHint')}
                autoComplete="one-time-code"
                inputMode="text"
                dir="ltr"
                required
                autoFocus
                value={code}
                onChange={(e) => setCode(e.currentTarget.value)}
              />
              <Button type="submit" loading={busy}>
                {t('account.mfa.verify')}
              </Button>
              <Button
                variant="subtle"
                onClick={() => {
                  setMfaToken(null);
                  setCode('');
                  setError(null);
                }}
              >
                {t('account.backToLogin')}
              </Button>
            </>
          ) : (
            <>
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
              <Anchor
                component={Link}
                to={kind === 'staff' ? '/admin/forgot-password' : '/forgot-password'}
                ta="center"
                size="sm"
              >
                {t('account.forgot.link')}
              </Anchor>
            </>
          )}
          {kind === 'student' && !mfaToken && (
            <Anchor
              renderRoot={(p) => <Link {...p} to="/register" search={{ redirect }} />}
              ta="center"
            >
              {t('auth.noAccount')}
            </Anchor>
          )}
        </Stack>
      </form>
    </Container>
  );
};
