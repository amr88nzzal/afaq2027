import { Anchor, Group, Stack, Text, Title } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { can, useAuth } from '../../auth/store';
import { presetRange, useDashboard } from '../../features/reports/api';
import { KpiCards } from '../../features/reports/KpiCards';

/** لمحة آخر 30 يوماً لمن يملك reports.read */
const Snapshot = () => {
  const { t } = useTranslation();
  const dashboard = useDashboard(presetRange('30'));
  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Title order={2} size="h3">
          {t('admin.reports.snapshot')}
        </Title>
        <Anchor component={Link} to="/admin/reports">
          {t('admin.reports.viewAll')}
        </Anchor>
      </Group>
      <KpiCards data={dashboard.data} compact />
    </Stack>
  );
};

export const AdminHomePage = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  return (
    <Stack>
      <Title order={1} size="h2">
        {t('admin.title')}
      </Title>
      <Text>{t('admin.welcome', { name: user?.fullName ?? '' })}</Text>
      {can(user, 'reports.read') && <Snapshot />}
    </Stack>
  );
};
