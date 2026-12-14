import { Alert, Anchor, Button, Card, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { IconAlertCircle, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { missingProfileFields, type ApplicationRow, type StudentProfile } from '@afaq/shared';
import { api } from '../../api/client';
import { intakeText } from '../../features/applications/format';
import { StatusBadge } from '../../features/applications/StatusBadge';
import { loc } from '../admin/catalog/format';

export const useMyProfile = () =>
  useQuery({
    queryKey: ['portal', 'profile'],
    queryFn: () => api.get<StudentProfile>('/api/v1/portal/profile'),
  });

/** لوحة الطالب: طلباته وتنبيه إكمال الملف */
export const PortalPage = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const profile = useMyProfile();
  const apps = useQuery({
    queryKey: ['portal', 'applications'],
    queryFn: () => api.get<ApplicationRow[]>('/api/v1/portal/applications'),
  });
  const incomplete = profile.data && missingProfileFields(profile.data).length > 0;

  return (
    <Stack>
      {incomplete && (
        <Alert color="orange" icon={<IconAlertCircle aria-hidden />}>
          <Group justify="space-between">
            <Text size="sm">{t('portal.profileIncomplete')}</Text>
            <Button component={Link} to="/portal/profile" size="xs" variant="light" color="orange">
              {t('portal.completeProfile')}
            </Button>
          </Group>
        </Alert>
      )}
      <Group justify="space-between">
        <Title order={2} size="h3">
          {t('portal.myApplications')}
        </Title>
        <Button
          component={Link}
          to="/portal/applications/new"
          leftSection={<IconPlus size={16} aria-hidden />}
        >
          {t('portal.newApplication')}
        </Button>
      </Group>
      {apps.data?.length === 0 && <Text c="dimmed">{t('portal.noApplications')}</Text>}
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        {apps.data?.map((a) => (
          <Card key={a.id} withBorder padding="md" component="article">
            <Group justify="space-between" align="start" wrap="nowrap">
              <Anchor
                fw={600}
                renderRoot={(props) => (
                  <Link {...props} to="/portal/applications/$id" params={{ id: a.id }} />
                )}
              >
                {loc(lang, a.programNameAr, a.programNameEn)}
              </Anchor>
              <StatusBadge status={a.status} />
            </Group>
            <Text size="sm">{loc(lang, a.universityNameAr, a.universityNameEn)}</Text>
            <Text size="sm" c="dimmed">
              {t('applications.intake')}: {intakeText(lang, a.intakeYear, a.intakeMonth)} ·{' '}
              <span dir="ltr">{a.reference}</span>
            </Text>
          </Card>
        ))}
      </SimpleGrid>
    </Stack>
  );
};
