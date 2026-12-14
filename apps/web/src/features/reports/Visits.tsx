import { AreaChart } from '@mantine/charts';
import {
  Alert,
  Anchor,
  Box,
  Card,
  Group,
  SimpleGrid,
  Skeleton,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { percent, VISIT_FUNNEL, type VisitsReport } from '@afaq/shared';
import { errorText } from '../../auth/errors';
import { countryName } from '../applications/format';
import { loc } from '../../pages/admin/catalog/format';
import { fmt, useVisits, type ReportRange } from './api';
import { BarList, Empty, Panel } from './Charts';

type Ready = Extract<VisitsReport, { configured: true }>;

const duration = (s: number | null) =>
  s === null ? '—' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** التغير عن الفترة السابقة بنسبة مئوية؛ null بلا أساس للمقارنة */
const change = (now: number, before: number) =>
  before > 0 ? Math.round(((now - before) / before) * 100) : null;

const Kpi = ({ label, value, delta }: { label: string; value: string; delta?: number | null }) => {
  const { t } = useTranslation();
  return (
    <Card withBorder padding="md" component="article" aria-label={label}>
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text fz={28} fw={700} dir="ltr" ta="start">
        {value}
      </Text>
      {delta !== undefined && (
        <Text size="xs" c={delta === null ? 'dimmed' : delta >= 0 ? 'teal' : 'red'}>
          {delta === null
            ? t('admin.reports.visits.noPrevious')
            : t('admin.reports.visits.vsPrevious', { value: `⁦${delta > 0 ? '+' : ''}${delta}%⁩` })}
        </Text>
      )}
    </Card>
  );
};

const Funnel = ({ d }: { d: Ready }) => {
  const { t } = useTranslation();
  const events = new Map(d.events.map((e) => [e.key, e.count]));
  const steps = [
    { key: 'visitors', count: d.totals.visitors },
    ...VISIT_FUNNEL.map((e) => ({ key: e, count: events.get(e) ?? 0 })),
  ];
  const base = d.totals.visitors;
  return (
    <Panel
      title={t('admin.reports.visits.funnel')}
      note={
        <Text size="xs" c="dimmed">
          {t('admin.reports.visits.funnelNote')}
        </Text>
      }
    >
      {base === 0 ? (
        <Empty />
      ) : (
        <BarList
          items={steps.map((s) => ({
            label: `${t(`admin.reports.visits.events.${s.key}`)} (${fmt(percent(s.count, base))}%)`,
            value: s.count,
          }))}
        />
      )}
    </Panel>
  );
};

const ProgramsTable = ({ d }: { d: Ready }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <Panel title={t('admin.reports.visits.programs')}>
      {d.programs.length === 0 ? (
        <Empty />
      ) : (
        <Table.ScrollContainer minWidth={360}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('admin.reports.visits.program')}</Table.Th>
                <Table.Th ta="end">{t('admin.reports.visits.views')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {d.programs.map((p) => (
                <Table.Tr key={p.key}>
                  <Table.Td>
                    {p.nameAr || p.nameEn ? (
                      <Anchor
                        renderRoot={(props) => <Link {...props} to={p.key as '/'} />}
                        size="sm"
                      >
                        {loc(lang, p.nameAr, p.nameEn)}
                      </Anchor>
                    ) : (
                      <Text size="sm" dir="ltr" ta="start">
                        {p.key}
                      </Text>
                    )}
                    {(p.universityAr || p.universityEn) && (
                      <Text size="xs" c="dimmed">
                        {loc(lang, p.universityAr, p.universityEn)}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td ta="end" dir="ltr">
                    {fmt(p.count)}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </Panel>
  );
};

const Ready = ({ d }: { d: Ready }) => {
  const { t, i18n } = useTranslation();
  const tt = d.totals;
  const labelOr = (key: string, prefix: string) =>
    i18n.exists(`${prefix}.${key}`) ? t(`${prefix}.${key}`) : key;
  return (
    <Stack>
      <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }}>
        <Kpi
          label={t('admin.reports.visits.visitors')}
          value={fmt(tt.visitors)}
          delta={change(tt.visitors, tt.previous.visitors)}
        />
        <Kpi
          label={t('admin.reports.visits.visits')}
          value={fmt(tt.visits)}
          delta={change(tt.visits, tt.previous.visits)}
        />
        <Kpi
          label={t('admin.reports.visits.pageviews')}
          value={fmt(tt.pageviews)}
          delta={change(tt.pageviews, tt.previous.pageviews)}
        />
        <Kpi
          label={t('admin.reports.visits.bounceRate')}
          value={tt.bounceRate === null ? '—' : `${fmt(tt.bounceRate)}%`}
        />
        <Kpi label={t('admin.reports.visits.avgVisit')} value={duration(tt.avgVisitSeconds)} />
      </SimpleGrid>
      <Panel title={t('admin.reports.visits.trend')} ltr>
        {d.series.length ? (
          <AreaChart
            h={240}
            data={d.series}
            dataKey="date"
            series={[
              { name: 'pageviews', label: t('admin.reports.visits.pageviews'), color: 'teal.6' },
              { name: 'visitors', label: t('admin.reports.visits.visitors'), color: 'orange.6' },
            ]}
            withLegend
            curveType="monotone"
            valueFormatter={fmt}
          />
        ) : (
          <Empty />
        )}
      </Panel>
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <Funnel d={d} />
        <ProgramsTable d={d} />
        <Panel title={t('admin.reports.visits.sources')}>
          <BarList items={d.referrers.map((r) => ({ label: r.key, value: r.count }))} />
        </Panel>
        <Panel title={t('admin.reports.visits.campaigns')}>
          <Stack gap="md">
            <BarList
              items={d.utmSources.map((r) => ({
                label: `${t('admin.reports.visits.utmSource')}: ${r.key}`,
                value: r.count,
              }))}
            />
            {d.utmCampaigns.length > 0 && (
              <BarList
                items={d.utmCampaigns.map((r) => ({
                  label: `${t('admin.reports.visits.utmCampaign')}: ${r.key}`,
                  value: r.count,
                }))}
              />
            )}
          </Stack>
        </Panel>
        <Panel title={t('admin.reports.visits.pages')}>
          <BarList items={d.pages.map((r) => ({ label: r.key, value: r.count }))} />
        </Panel>
        <Panel title={t('admin.reports.visits.countries')}>
          <BarList
            items={d.countries.map((r) => ({
              label: countryName(i18n.language, r.key),
              value: r.count,
            }))}
          />
        </Panel>
        <Panel title={t('admin.reports.visits.devices')}>
          <BarList
            items={d.devices.map((r) => ({
              label: labelOr(r.key, 'admin.reports.visits.deviceTypes'),
              value: r.count,
            }))}
          />
        </Panel>
        <Panel title={t('admin.reports.visits.eventsTitle')}>
          <BarList
            items={d.events.map((r) => ({
              label: labelOr(r.key, 'admin.reports.visits.events'),
              value: r.count,
            }))}
          />
        </Panel>
      </SimpleGrid>
    </Stack>
  );
};

/** قسم «الزيارات» في التقارير: أرقام Umami للفترة المختارة نفسها */
export const VisitsSection = ({ range, enabled }: { range: ReportRange; enabled: boolean }) => {
  const { t } = useTranslation();
  const visits = useVisits(range, enabled);
  const d = visits.data;
  return (
    <Box component="section" aria-labelledby="visits-title" pt="md">
      <Group justify="space-between" align="baseline" mb="sm">
        <Title order={2} size="h3" id="visits-title">
          {t('admin.reports.visits.title')}
        </Title>
        <Text size="xs" c="dimmed">
          {t('admin.reports.visits.source')}
        </Text>
      </Group>
      {visits.isError ? (
        <Alert color="red">{errorText(t, visits.error, 'admin.reports.visits.errors')}</Alert>
      ) : !d ? (
        visits.isPending && enabled ? (
          <Skeleton h={120} />
        ) : null
      ) : d.configured ? (
        <Ready d={d} />
      ) : (
        <Alert color="gray" title={t(`admin.reports.visits.notConfigured.${d.reason}`)}>
          {t('admin.reports.visits.setupHint')}
        </Alert>
      )}
    </Box>
  );
};
