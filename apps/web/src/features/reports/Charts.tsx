import '@mantine/charts/styles.css';
import { BarChart, DonutChart } from '@mantine/charts';
import { Badge, Card, Group, Progress, Stack, Table, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { percent, type ReportDashboard } from '@afaq/shared';
import { fmt } from './api';

const PALETTE = [
  'teal.6',
  'blue.6',
  'orange.6',
  'grape.6',
  'cyan.6',
  'pink.6',
  'lime.7',
  'indigo.6',
];

/** بطاقة رسم موحّدة: الرسم LTR دائماً ليبقى محور الأرقام مقروءاً (كما في HRMS) */
export const Panel = ({
  title,
  note,
  children,
  ltr,
}: {
  title: string;
  note?: React.ReactNode;
  children: React.ReactNode;
  ltr?: boolean;
}) => (
  <Card withBorder padding="md" h="100%" component="section" aria-label={title}>
    <Group justify="space-between" mb="sm" wrap="nowrap">
      <Text fw={600} component="h2">
        {title}
      </Text>
      {note}
    </Group>
    {ltr ? <div dir="ltr">{children}</div> : children}
  </Card>
);

export const Empty = () => {
  const { t } = useTranslation();
  return (
    <Text c="dimmed" size="sm" ta="center" py="xl">
      {t('admin.reports.empty')}
    </Text>
  );
};

/** شريط نسبي مع رقمه: بديل مقروء للرسوم الصغيرة */
export const BarList = ({ items }: { items: { label: string; value: number }[] }) => {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <Empty />;
  return (
    <Stack gap="xs">
      {items.map((i) => (
        <div key={i.label}>
          <Group justify="space-between" gap="xs" wrap="nowrap">
            <Text size="sm">{i.label}</Text>
            <Text size="sm" fw={600} dir="ltr">
              {fmt(i.value)}
            </Text>
          </Group>
          <Progress value={(i.value / max) * 100} size="sm" aria-hidden />
        </div>
      ))}
    </Stack>
  );
};

export const MonthlyChart = ({ data }: { data: ReportDashboard }) => {
  const { t } = useTranslation();
  const rows = data.monthly.map((m) => ({ ...m, month: m.month.slice(2) }));
  const any = data.monthly.some((m) => m.submitted || m.offers || m.inquiries);
  return (
    <Panel title={t('admin.reports.charts.monthly')} ltr>
      {any ? (
        <BarChart
          h={260}
          data={rows}
          dataKey="month"
          series={[
            { name: 'inquiries', label: t('admin.reports.series.inquiries'), color: 'blue.6' },
            { name: 'submitted', label: t('admin.reports.series.submitted'), color: 'teal.6' },
            { name: 'offers', label: t('admin.reports.series.offers'), color: 'orange.6' },
          ]}
          withLegend
          valueFormatter={fmt}
        />
      ) : (
        <Empty />
      )}
    </Panel>
  );
};

export const FunnelPanel = ({ data }: { data: ReportDashboard }) => {
  const { t } = useTranslation();
  const base = data.funnel[0]?.count ?? 0;
  return (
    <Panel
      title={t('admin.reports.charts.funnel')}
      note={
        <Text size="xs" c="dimmed">
          {t('admin.reports.funnelNote')}
        </Text>
      }
    >
      {base === 0 ? (
        <Empty />
      ) : (
        <Stack gap="sm">
          {data.funnel.map((f) => {
            const pct = percent(f.count, base) ?? 0;
            return (
              <div key={f.stage}>
                <Group justify="space-between" gap="xs" wrap="nowrap">
                  <Text size="sm">{t(`admin.reports.funnel.${f.stage}`)}</Text>
                  <Text size="sm" fw={600} dir="ltr">
                    {fmt(f.count)} · {fmt(pct)}%
                  </Text>
                </Group>
                <Progress
                  value={pct}
                  size="lg"
                  aria-label={`${t(`admin.reports.funnel.${f.stage}`)}: ${fmt(pct)}%`}
                />
              </div>
            );
          })}
        </Stack>
      )}
    </Panel>
  );
};

export const StatusPanel = ({ data }: { data: ReportDashboard }) => {
  const { t } = useTranslation();
  return (
    <Panel title={t('admin.reports.charts.status')}>
      <BarList
        items={data.byStatus.map((s) => ({
          label: t(`applications.statuses.${s.status}`),
          value: s.count,
        }))}
      />
    </Panel>
  );
};

export const CountryPanel = ({ data }: { data: ReportDashboard }) => {
  const { t, i18n } = useTranslation();
  const names = new Intl.DisplayNames([i18n.language], { type: 'region' });
  const rows = data.byCountry.map((c, i) => ({
    name: names.of(c.code) ?? c.code,
    value: c.count,
    color: PALETTE[i % PALETTE.length]!,
  }));
  const total = rows.reduce((s, r) => s + r.value, 0);
  return (
    <Panel
      title={t('admin.reports.charts.country')}
      note={<Badge variant="light">{fmt(total)}</Badge>}
    >
      {total === 0 ? (
        <Empty />
      ) : (
        <Group justify="center" wrap="wrap">
          <div dir="ltr">
            <DonutChart
              data={rows}
              withTooltip
              tooltipDataSource="segment"
              size={160}
              thickness={24}
              aria-hidden
            />
          </div>
          <Stack gap={4}>
            {rows.map((r) => (
              <Group key={r.name} gap={6} wrap="nowrap">
                <span
                  aria-hidden
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 3,
                    background: `var(--mantine-color-${r.color.replace('.', '-')})`,
                  }}
                />
                <Text size="sm">
                  {r.name} ·{' '}
                  <span dir="ltr">
                    {fmt(r.value)} ({fmt(percent(r.value, total))}%)
                  </span>
                </Text>
              </Group>
            ))}
          </Stack>
        </Group>
      )}
    </Panel>
  );
};

export const InquiriesPanel = ({ data }: { data: ReportDashboard }) => {
  const { t } = useTranslation();
  return (
    <Panel title={t('admin.reports.charts.inquiries')}>
      <Stack gap="md">
        <div>
          <Text size="sm" c="dimmed" mb={4}>
            {t('admin.reports.bySource')}
          </Text>
          <BarList
            items={data.inquiriesBySource.map((s) => ({
              label: t(`consultations.sources.${s.source}`),
              value: s.count,
            }))}
          />
        </div>
        <div>
          <Text size="sm" c="dimmed" mb={4}>
            {t('admin.reports.byStatus')}
          </Text>
          <BarList
            items={data.inquiriesByStatus.map((s) => ({
              label: t(`consultations.statuses.${s.status}`),
              value: s.count,
            }))}
          />
        </div>
      </Stack>
    </Panel>
  );
};

export const UniversitiesTable = ({ data }: { data: ReportDashboard }) => {
  const { t, i18n } = useTranslation();
  return (
    <Panel title={t('admin.reports.charts.universities')}>
      {data.topUniversities.length === 0 ? (
        <Empty />
      ) : (
        <Table.ScrollContainer minWidth={360}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('admin.reports.table.university')}</Table.Th>
                <Table.Th>{t('admin.reports.table.applications')}</Table.Th>
                <Table.Th>{t('admin.reports.table.offers')}</Table.Th>
                <Table.Th>{t('admin.reports.table.rate')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.topUniversities.map((u) => (
                <Table.Tr key={u.nameEn + u.nameAr}>
                  <Table.Td>{i18n.language === 'en' ? u.nameEn : u.nameAr}</Table.Td>
                  <Table.Td dir="ltr">{fmt(u.count)}</Table.Td>
                  <Table.Td dir="ltr">{fmt(u.offers)}</Table.Td>
                  <Table.Td dir="ltr">{fmt(percent(u.offers, u.count))}%</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </Panel>
  );
};

export const CounselorsTable = ({ data }: { data: ReportDashboard }) => {
  const { t } = useTranslation();
  return (
    <Panel title={t('admin.reports.charts.counselors')}>
      {data.byCounselor.length === 0 ? (
        <Empty />
      ) : (
        <Table.ScrollContainer minWidth={360}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('admin.reports.table.counselor')}</Table.Th>
                <Table.Th>{t('admin.reports.table.open')}</Table.Th>
                <Table.Th>{t('admin.reports.table.submitted')}</Table.Th>
                <Table.Th>{t('admin.reports.table.offers')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.byCounselor.map((c) => (
                <Table.Tr key={c.counselorId ?? 'none'}>
                  <Table.Td>
                    {c.name ?? (
                      <Text span c="dimmed" size="sm">
                        {t('admin.reports.unassigned')}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td dir="ltr">{fmt(c.open)}</Table.Td>
                  <Table.Td dir="ltr">{fmt(c.submitted)}</Table.Td>
                  <Table.Td dir="ltr">{fmt(c.offers)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </Panel>
  );
};
