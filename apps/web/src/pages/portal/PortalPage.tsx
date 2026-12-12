import { Container, Stack, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/store';

export const PortalPage = () => {
  const { t } = useTranslation();
  const auth = useAuth();
  return (
    <Container size="sm" py="xl">
      <Stack>
        <Title order={2}>{t('portal.title')}</Title>
        <Text>{t('portal.welcome', { name: auth.user?.fullName ?? '' })}</Text>
        <Text c="dimmed">{t('portal.soon')}</Text>
      </Stack>
    </Container>
  );
};
