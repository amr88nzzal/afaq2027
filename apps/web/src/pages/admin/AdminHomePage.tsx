import { Stack, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/store';

export const AdminHomePage = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  return (
    <Stack>
      <Title order={2}>{t('admin.title')}</Title>
      <Text>{t('admin.welcome', { name: user?.fullName ?? '' })}</Text>
    </Stack>
  );
};
