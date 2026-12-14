import {
  Anchor,
  Group,
  Pagination,
  SegmentedControl,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { APPLICATION_STATUSES, type ApplicationRow, type ApplicationStatus } from '@afaq/shared';
import { apiRequest } from '../../../api/client';
import { dateText, intakeText } from '../../../features/applications/format';
import { StatusBadge } from '../../../features/applications/StatusBadge';
import { loc } from '../catalog/format';

const PAGE_SIZE = 25;
type Meta = { total: number; counts: Partial<Record<ApplicationStatus, number>> };

export const ApplicationsPage = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const [status, setStatus] = useState<string>('all');
  const [counselor, setCounselor] = useState<'all' | 'me' | 'none'>('all');
  const [page, setPage] = useState(1);

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (debounced) params.set('search', debounced);
  if (status !== 'all') params.set('status', status);
  if (counselor !== 'all') params.set('counselor', counselor);
  const list = useQuery({
    queryKey: ['admin', 'applications', debounced, status, counselor, page],
    queryFn: () =>
      apiRequest<ApplicationRow[], Meta>('GET', `/api/v1/admin/applications?${params}`),
  });
  const total = list.data?.meta?.total ?? 0;
  const counts = list.data?.meta?.counts ?? {};
  const all = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);

  return (
    <Stack>
      <Title order={1} size="h2">
        {t('admin.applications.title')}
      </Title>
      <Group align="end">
        <TextInput
          label={t('admin.applications.search')}
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
            setPage(1);
          }}
          w={320}
        />
        <SegmentedControl
          aria-label={t('admin.applications.counselorFilter')}
          value={counselor}
          onChange={(v) => {
            setCounselor(v as typeof counselor);
            setPage(1);
          }}
          data={[
            { value: 'all', label: t('admin.applications.anyCounselor') },
            { value: 'me', label: t('admin.applications.assignedToMe') },
            { value: 'none', label: t('admin.applications.unassigned') },
          ]}
        />
      </Group>
      <Tabs
        value={status}
        onChange={(v) => {
          setStatus(v ?? 'all');
          setPage(1);
        }}
        // الحالات كثيرة: تمرير أفقي بدل التفاف مزدحم
        styles={{ list: { flexWrap: 'nowrap', overflowX: 'auto' } }}
      >
        <Tabs.List aria-label={t('applications.status')}>
          <Tabs.Tab value="all">
            {t('admin.applications.all')} ({all})
          </Tabs.Tab>
          {APPLICATION_STATUSES.filter((s) => s !== 'draft').map((s) => (
            <Tabs.Tab key={s} value={s} style={{ whiteSpace: 'nowrap' }}>
              {t(`applications.statuses.${s}`)} ({counts[s] ?? 0})
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs>
      <Table.ScrollContainer minWidth={820}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('applications.reference')}</Table.Th>
              <Table.Th>{t('applications.student')}</Table.Th>
              <Table.Th>{t('applications.program')}</Table.Th>
              <Table.Th>{t('applications.intake')}</Table.Th>
              <Table.Th>{t('applications.counselor')}</Table.Th>
              <Table.Th>{t('applications.status')}</Table.Th>
              <Table.Th>{t('applications.updatedAt')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.data?.data.map((a) => (
              <Table.Tr key={a.id}>
                <Table.Td>
                  <Anchor
                    dir="ltr"
                    renderRoot={(props) => (
                      <Link {...props} to="/admin/applications/$id" params={{ id: a.id }} />
                    )}
                  >
                    {a.reference}
                  </Anchor>
                </Table.Td>
                <Table.Td>{a.studentName}</Table.Td>
                <Table.Td>
                  <Text size="sm">{loc(lang, a.programNameAr, a.programNameEn)}</Text>
                  <Text size="xs" c="dimmed">
                    {loc(lang, a.universityNameAr, a.universityNameEn)}
                  </Text>
                </Table.Td>
                <Table.Td>{intakeText(lang, a.intakeYear, a.intakeMonth)}</Table.Td>
                <Table.Td>{a.counselorName ?? '—'}</Table.Td>
                <Table.Td>
                  <StatusBadge status={a.status} />
                </Table.Td>
                <Table.Td>{dateText(lang, a.updatedAt)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {list.data && total === 0 && <Text c="dimmed">{t('admin.applications.empty')}</Text>}
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {t('admin.applications.total', { count: total })}
        </Text>
        {total > PAGE_SIZE && (
          <Pagination total={Math.ceil(total / PAGE_SIZE)} value={page} onChange={setPage} />
        )}
      </Group>
    </Stack>
  );
};
