import { Alert, Button, Group, Text } from '@mantine/core';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import { errorText } from '../../auth/errors';
import { useAuth } from '../../auth/store';
import { notify } from '../../ui/notify';

/** تنبيه الطالب غير المؤكَّد: التقديم ممنوع حتى يؤكّد بريده */
export const VerifyEmailBanner = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const resend = useMutation({
    mutationFn: () => api.post('/api/v1/auth/email/resend'),
    onSuccess: () => notify({ color: 'teal', message: t('account.verify.resent') }),
    onError: (err) => notify({ color: 'red', message: errorText(t, err) }),
  });
  if (!user || user.kind !== 'student' || user.emailVerified) return null;
  return (
    <Alert color="orange" role="status">
      <Group justify="space-between" wrap="wrap">
        <Text size="sm">{t('account.verify.banner', { email: user.email })}</Text>
        <Button
          size="xs"
          variant="light"
          loading={resend.isPending}
          onClick={() => resend.mutate()}
        >
          {t('account.verify.resend')}
        </Button>
      </Group>
    </Alert>
  );
};
