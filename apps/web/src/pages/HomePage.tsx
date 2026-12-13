import { Badge, Button, Container, Group, Stack, Text, Title } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { Health } from '@afaq/shared';
import { apiGet } from '../api/client';

export const HomePage = () => {
  const { t } = useTranslation();
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => apiGet<Health>('/health/ready'),
    meta: { silent: true },
  });
  const status = health.isPending
    ? { color: 'gray', label: t('home.statusLoading') }
    : health.data?.status === 'ok'
      ? { color: 'green', label: t('home.statusOk') }
      : { color: 'red', label: t('home.statusDown') };
  return (
    <Container size="sm" py="xl">
      <Stack gap="md">
        <Title order={2}>{t('home.title')}</Title>
        <Text c="dimmed">{t('app.tagline')}</Text>
        <Text>{t('home.body')}</Text>
        <Group>
          <Button renderRoot={(props) => <Link {...props} to="/consultation" />}>
            {t('consultations.public.homeCta')}
          </Button>
        </Group>
        <Group gap="xs">
          <Text fw={500}>{t('home.status')}</Text>
          <Badge color={status.color} variant="light">
            {status.label}
          </Badge>
        </Group>
      </Stack>
    </Container>
  );
};
