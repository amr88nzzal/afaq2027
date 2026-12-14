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
import { MIN_PASSWORD_LENGTH } from '@afaq/shared';
import { errorText } from '../../auth/errors';
import { authStore } from '../../auth/store';
import { PrivacyConsent } from './AcceptInvitePage';
import { safeRedirect } from './LoginPage';
import { track } from '../../analytics';

/** redirect: الصفحة التي طلبها الزائر قبل التسجيل (مثل «قدّم الآن» على تخصص) فيعود إليها بعده */
export const RegisterPage = ({ redirect }: { redirect?: string }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [privacy, setPrivacy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (k: keyof typeof form) => ({
    value: form[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.currentTarget.value;
      setForm((f) => ({ ...f, [k]: value }));
    },
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!privacy) {
      setError(t('account.privacy.required'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authStore.register({
        ...form,
        phone: form.phone || undefined,
        acceptPrivacy: true,
        locale: i18n.language === 'en' ? 'en' : 'ar',
      });
      track('register');
      await navigate({ to: safeRedirect(redirect, '/portal') });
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
            {t('auth.registerTitle')}
          </Title>
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          <TextInput
            label={t('auth.fullName')}
            autoComplete="name"
            required
            {...field('fullName')}
          />
          <TextInput
            label={t('auth.email')}
            type="email"
            autoComplete="email"
            required
            {...field('email')}
          />
          <TextInput label={t('auth.phone')} type="tel" autoComplete="tel" {...field('phone')} />
          <PasswordInput
            label={t('auth.password')}
            description={t('auth.passwordHint')}
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            required
            {...field('password')}
          />
          <PrivacyConsent checked={privacy} onChange={setPrivacy} />
          <Button type="submit" loading={busy}>
            {t('auth.register')}
          </Button>
          <Anchor renderRoot={(p) => <Link {...p} to="/login" search={{ redirect }} />} ta="center">
            {t('auth.haveAccount')}
          </Anchor>
        </Stack>
      </form>
    </Container>
  );
};
