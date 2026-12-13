import { Card, Group, SimpleGrid, Skeleton, Text, ThemeIcon } from '@mantine/core';
import {
  IconCalendarCheck,
  IconCash,
  IconCertificate,
  IconFileCheck,
  IconFileDescription,
  IconFolderOpen,
  IconMessageQuestion,
  IconPlaneDeparture,
  IconUserPlus,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { percent, type ReportDashboard } from '@afaq/shared';
import { fmt } from './api';

type Kpi = {
  key: string;
  value: number;
  icon: typeof IconFileCheck;
  /** سطر توضيحي تحت الرقم */
  hint?: string;
};

const KpiCard = ({ kpi }: { kpi: Kpi }) => {
  const { t } = useTranslation();
  return (
    <Card
      withBorder
      padding="md"
      component="article"
      aria-label={t(`admin.reports.kpis.${kpi.key}`)}
    >
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <div>
          <Text size="sm" c="dimmed">
            {t(`admin.reports.kpis.${kpi.key}`)}
          </Text>
          <Text fz={28} fw={700} dir="ltr" ta="start">
            {fmt(kpi.value)}
          </Text>
          {kpi.hint && (
            <Text size="xs" c="dimmed">
              {kpi.hint}
            </Text>
          )}
        </div>
        <ThemeIcon variant="light" size="lg" radius="md" aria-hidden>
          <kpi.icon size={20} />
        </ThemeIcon>
      </Group>
    </Card>
  );
};

/** بطاقات المؤشرات؛ compact = بطاقات الرئيسية الأربع فقط */
export const KpiCards = ({ data, compact }: { data?: ReportDashboard; compact?: boolean }) => {
  const { t } = useTranslation();
  if (!data) {
    return (
      <SimpleGrid cols={{ base: 1, xs: 2, md: compact ? 4 : 3 }}>
        {Array.from({ length: compact ? 4 : 9 }, (_, i) => (
          <Skeleton key={i} height={104} radius="md" />
        ))}
      </SimpleGrid>
    );
  }
  const k = data.kpis;
  // عزل اتجاه النسبة (LRI…PDI) فلا تنقلب علامة % داخل الجملة العربية
  const rate = (v: number | null) => (v === null ? '—' : `\u2066${fmt(v)}%\u2069`);
  const offerRate = percent(
    data.funnel.find((f) => f.stage === 'offer')?.count ?? 0,
    data.funnel.find((f) => f.stage === 'submitted')?.count ?? 0,
  );
  const all: Kpi[] = [
    { key: 'submitted', value: k.submitted, icon: IconFileDescription },
    {
      key: 'offers',
      value: k.offers,
      icon: IconFileCheck,
      hint: t('admin.reports.hints.offerRate', { rate: rate(offerRate) }),
    },
    { key: 'visaGranted', value: k.visaGranted, icon: IconPlaneDeparture },
    { key: 'enrolled', value: k.enrolled, icon: IconCertificate },
    {
      key: 'newInquiries',
      value: k.newInquiries,
      icon: IconMessageQuestion,
      hint: t('admin.reports.hints.converted', {
        count: k.convertedInquiries,
        rate: rate(percent(k.convertedInquiries, k.newInquiries)),
      }),
    },
    { key: 'newStudents', value: k.newStudents, icon: IconUserPlus },
    {
      key: 'meetingsCompleted',
      value: k.meetingsCompleted,
      icon: IconCalendarCheck,
      hint: t('admin.reports.hints.noShow', { count: k.meetingsNoShow }),
    },
    {
      key: 'openApplications',
      value: k.openApplications,
      icon: IconFolderOpen,
      hint: t('admin.reports.hints.unassigned', { count: k.unassignedApplications }),
    },
    {
      key: 'depositsDueSoon',
      value: k.depositsDueSoon,
      icon: IconCash,
      hint: t('admin.reports.hints.depositsDueSoon'),
    },
  ];
  const shown = compact
    ? all.filter((x) => ['submitted', 'offers', 'newInquiries', 'openApplications'].includes(x.key))
    : all;
  return (
    <SimpleGrid cols={{ base: 1, xs: 2, md: compact ? 4 : 3 }}>
      {shown.map((kpi) => (
        <KpiCard key={kpi.key} kpi={kpi} />
      ))}
    </SimpleGrid>
  );
};
