import { Card, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ApplicationDetail } from '@afaq/shared';
import { loc } from '../../pages/admin/catalog/format';
import { countryName, dateText, intakeText } from './format';
import { StatusBadge } from './StatusBadge';

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <Text size="xs" c="dimmed">
      {label}
    </Text>
    <Text size="sm">{children}</Text>
  </div>
);

/** رأس الطلب: التخصص والجامعة والحالة والموعد */
export const ApplicationSummary = ({
  app,
  extra,
}: {
  app: ApplicationDetail;
  extra?: ReactNode;
}) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <Card withBorder padding="lg">
      <Stack gap="sm">
        <Group justify="space-between" align="start">
          <div>
            <Title order={2} size="h3">
              {loc(lang, app.programNameAr, app.programNameEn)}
            </Title>
            <Text>
              {loc(lang, app.universityNameAr, app.universityNameEn)} ·{' '}
              {countryName(lang, app.countryCode)}
            </Text>
          </div>
          <StatusBadge status={app.status} />
        </Group>
        <SimpleGrid cols={{ base: 2, sm: 4 }}>
          <Field label={t('applications.reference')}>
            <span dir="ltr">{app.reference}</span>
          </Field>
          <Field label={t('applications.intake')}>
            {intakeText(lang, app.intakeYear, app.intakeMonth)}
          </Field>
          <Field label={t('applications.submittedAt')}>
            {app.submittedAt ? dateText(lang, app.submittedAt) : '—'}
          </Field>
          <Field label={t('applications.updatedAt')}>{dateText(lang, app.updatedAt)}</Field>
          {extra}
        </SimpleGrid>
        {app.statement && (
          <Field label={t('applications.statement')}>
            <span style={{ whiteSpace: 'pre-wrap' }}>{app.statement}</span>
          </Field>
        )}
      </Stack>
    </Card>
  );
};

export { Field as SummaryField };
