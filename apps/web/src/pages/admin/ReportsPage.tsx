import {
  Alert,
  Button,
  Group,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReportExport } from '@afaq/shared';
import { errorText } from '../../auth/errors';
import { can, useAuth } from '../../auth/store';
import {
  browserTimeZone,
  downloadReport,
  presetRange,
  REPORT_PRESETS,
  useDashboard,
  type ReportPreset,
  type ReportRange,
} from '../../features/reports/api';
import {
  CounselorsTable,
  CountryPanel,
  FunnelPanel,
  InquiriesPanel,
  MonthlyChart,
  StatusPanel,
  UniversitiesTable,
} from '../../features/reports/Charts';
import { KpiCards } from '../../features/reports/KpiCards';
import { VisitsSection } from '../../features/reports/Visits';
import { notify } from '../../ui/notify';
import { DateField } from '../../ui/dates';

export const ReportsPage = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [preset, setPreset] = useState<ReportPreset>('90');
  const [range, setRange] = useState<ReportRange>(() => presetRange('90'));
  const [busy, setBusy] = useState<ReportExport | null>(null);
  const invalid = range.from > range.to;
  const dashboard = useDashboard(range, !invalid);

  const exports: ReportExport[] = [
    'summary',
    ...(can(user, 'applications.read') ? (['applications'] as const) : []),
    ...(can(user, 'inquiries.read') ? (['inquiries'] as const) : []),
  ];
  const runExport = (report: ReportExport) => {
    setBusy(report);
    downloadReport(report, range, i18n.language)
      .catch((err) => notify({ color: 'red', message: errorText(t, err, 'admin.reports.errors') }))
      .finally(() => setBusy(null));
  };
  const setDate = (key: keyof ReportRange, value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    setPreset('custom');
    setRange((r) => ({ ...r, [key]: value }));
  };

  const d = dashboard.data;
  return (
    <Stack>
      <div>
        <Title order={1} size="h2">
          {t('admin.reports.title')}
        </Title>
        <Text c="dimmed" size="sm">
          {t('admin.reports.subtitle', { tz: browserTimeZone() })}
        </Text>
      </div>

      <Group align="end" justify="space-between" gap="sm">
        <Group align="end" gap="sm">
          <SegmentedControl
            aria-label={t('admin.reports.range')}
            value={preset}
            onChange={(v) => {
              const p = v as ReportPreset;
              setPreset(p);
              if (p !== 'custom') setRange(presetRange(p));
            }}
            data={REPORT_PRESETS.map((p) => ({ value: p, label: t(`admin.reports.presets.${p}`) }))}
          />
          <DateField
            label={t('admin.reports.from')}
            value={range.from}
            max={range.to}
            clearable={false}
            onChange={(v) => v && setDate('from', v)}
          />
          <DateField
            label={t('admin.reports.to')}
            value={range.to}
            min={range.from}
            clearable={false}
            onChange={(v) => v && setDate('to', v)}
          />
        </Group>
        <Group gap="xs" role="group" aria-label={t('admin.reports.export')}>
          <Text size="sm" c="dimmed" aria-hidden>
            {t('admin.reports.export')}
          </Text>
          {exports.map((r) => (
            <Button
              key={r}
              variant="default"
              size="sm"
              leftSection={<IconDownload size={16} aria-hidden />}
              loading={busy === r}
              disabled={invalid || (busy !== null && busy !== r)}
              onClick={() => runExport(r)}
            >
              {t(`admin.reports.exports.${r}`)}
            </Button>
          ))}
        </Group>
      </Group>

      {invalid && <Alert color="orange">{t('admin.reports.invalidRange')}</Alert>}
      {dashboard.isError && (
        <Alert color="red">{errorText(t, dashboard.error, 'admin.reports.errors')}</Alert>
      )}

      <KpiCards data={d} />
      {d && (
        <>
          <MonthlyChart data={d} />
          <SimpleGrid cols={{ base: 1, md: 2 }}>
            <FunnelPanel data={d} />
            <StatusPanel data={d} />
            <CountryPanel data={d} />
            <InquiriesPanel data={d} />
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, lg: 2 }}>
            <UniversitiesTable data={d} />
            <CounselorsTable data={d} />
          </SimpleGrid>
          <Text size="xs" c="dimmed">
            {t('admin.reports.definitions')}
          </Text>
        </>
      )}
      <VisitsSection range={range} enabled={!invalid} />
    </Stack>
  );
};
