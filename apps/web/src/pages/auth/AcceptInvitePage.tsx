import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  Container,
  PasswordInput,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MIN_PASSWORD_LENGTH } from '@afaq/shared';
import { errorText } from '../../auth/errors';
import { useHashToken } from '../../auth/hashToken';
import { authStore } from '../../auth/store';
import { useLangParam } from '../../site/lang';

export const PrivacyConsent = ({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
}) => {
  const { t } = useTranslation();
  const langParam = useLangParam();
  return (
    <Checkbox
      checked={checked}
      onChange={(e) => onChange(e.currentTarget.checked)}
      required
      label={
        <>
          {t('account.privacy.consentPrefix')}{' '}
          <Anchor
            renderRoot={(props) => (
              <Link {...props} to="/{-$lang}/privacy" params={langParam} target="_blank" />
            )}
            inherit
          >
            {t('account.privacy.link')}
          </Anchor>
        </>
      }
    />
  );
};

export const AcceptInvitePage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const token = useHashToken();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [privacy, setPrivacy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return setError(t('auth.mismatch'));
    if (!privacy) return setError(t('account.privacy.required'));
    setBusy(true);
    setError(null);
    try {
      await authStore.acceptInvite(token!, password);
      await navigate({ to: '/portal' });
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
          {t('account.invite.title')}
        </Title>
        {!token ? (
          <Alert color="red" role="alert">
            {t('auth.errors.INVALID_TOKEN')}
          </Alert>
        ) : (
          <form onSubmit={(e) => void submit(e)} noValidate>
            <Stack>
              <Text size="sm" c="dimmed">
                {t('account.invite.body')}
              </Text>
              {error && (
                <Alert color="red" role="alert">
                  {error}
                </Alert>
              )}
              <PasswordInput
                label={t('auth.password')}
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
              <PrivacyConsent checked={privacy} onChange={setPrivacy} />
              <Button type="submit" loading={busy}>
                {t('account.invite.submit')}
              </Button>
            </Stack>
          </form>
        )}
      </Stack>
    </Container>
  );
};
