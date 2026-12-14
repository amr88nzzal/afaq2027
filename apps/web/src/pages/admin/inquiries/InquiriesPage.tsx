import {
  Anchor,
  Badge,
  Button,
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
import { IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { INQUIRY_STATUSES, type InquiryRow, type InquiryStatus } from '@afaq/shared';
import { apiRequest } from '../../../api/client';
import { can, useAuth } from '../../../auth/store';
import { dateText, dateTimeText } from '../../../features/applications/format';
import { INQUIRY_COLORS } from '../../../features/consultations/format';
import { NewInquiryModal } from './NewInquiryModal';

const PAGE_SIZE = 25;
type Meta = { total: number; counts: Partial<Record<InquiryStatus, number>> };

export const InquiryStatusBadge = ({ status }: { status: InquiryStatus }) => {
  const { t } = useTranslation();
  return (
    <Badge color={INQUIRY_COLORS[status]} variant="light">
      {t(`consultations.statuses.${status}`)}
    </Badge>
  );
};

export const InquiriesPage = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const [status, setStatus] = useState<string>('all');
  const [assigned, setAssigned] = useState<'all' | 'me' | 'none'>('all');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (debounced) params.set('search', debounced);
  if (status !== 'all') params.set('status', status);
  if (assigned !== 'all') params.set('assigned', assigned);
  const list = useQuery({
    queryKey: ['admin', 'inquiries', debounced, status, assigned, page],
    queryFn: () => apiRequest<InquiryRow[], Meta>('GET', `/api/v1/admin/inquiries?${params}`),
  });
  const total = list.data?.meta?.total ?? 0;
  const counts = list.data?.meta?.counts ?? {};
  const all = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={1} size="h2">
          {t('consultations.inquiries.title')}
        </Title>
        {can(user, 'inquiries.manage') && (
          <Button leftSection={<IconPlus size={18} aria-hidden />} onClick={() => setAdding(true)}>
            {t('consultations.inquiries.add')}
          </Button>
        )}
      </Group>
      <Group align="end">
        <TextInput
          label={t('consultations.inquiries.search')}
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
            setPage(1);
          }}
          w={320}
        />
        <SegmentedControl
          aria-label={t('consultations.inquiries.assignedFilter')}
          value={assigned}
          onChange={(v) => {
            setAssigned(v as typeof assigned);
            setPage(1);
          }}
          data={[
            { value: 'all', label: t('consultations.inquiries.anyone') },
            { value: 'me', label: t('consultations.inquiries.mine') },
            { value: 'none', label: t('consultations.inquiries.unassigned') },
          ]}
        />
      </Group>
      <Tabs
        value={status}
        onChange={(v) => {
          setStatus(v ?? 'all');
          setPage(1);
        }}
        styles={{ list: { flexWrap: 'nowrap', overflowX: 'auto' } }}
      >
        <Tabs.List aria-label={t('consultations.inquiries.status')}>
          <Tabs.Tab value="all">
            {t('consultations.inquiries.all')} ({all})
          </Tabs.Tab>
          {INQUIRY_STATUSES.map((s) => (
            <Tabs.Tab key={s} value={s} style={{ whiteSpace: 'nowrap' }}>
              {t(`consultations.statuses.${s}`)} ({counts[s] ?? 0})
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs>
      <Table.ScrollContainer minWidth={860}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('consultations.inquiries.reference')}</Table.Th>
              <Table.Th>{t('consultations.inquiries.name')}</Table.Th>
              <Table.Th>{t('consultations.inquiries.source')}</Table.Th>
              <Table.Th>{t('consultations.inquiries.nextMeeting')}</Table.Th>
              <Table.Th>{t('consultations.inquiries.assignedTo')}</Table.Th>
              <Table.Th>{t('consultations.inquiries.status')}</Table.Th>
              <Table.Th>{t('consultations.inquiries.updatedAt')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.data?.data.map((q) => (
              <Table.Tr key={q.id}>
                <Table.Td>
                  <Anchor
                    dir="ltr"
                    renderRoot={(props) => (
                      <Link {...props} to="/admin/inquiries/$id" params={{ id: q.id }} />
                    )}
                  >
                    {q.reference}
                  </Anchor>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{q.fullName}</Text>
                  <Text size="xs" c="dimmed" dir="ltr" ta="start">
                    {q.email}
                  </Text>
                </Table.Td>
                <Table.Td>{t(`consultations.sources.${q.source}`)}</Table.Td>
                <Table.Td>{q.nextMeetingAt ? dateTimeText(lang, q.nextMeetingAt) : '—'}</Table.Td>
                <Table.Td>{q.assignedName ?? '—'}</Table.Td>
                <Table.Td>
                  <InquiryStatusBadge status={q.status} />
                </Table.Td>
                <Table.Td>{dateText(lang, q.updatedAt)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {list.data && total === 0 && <Text c="dimmed">{t('consultations.inquiries.empty')}</Text>}
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {t('consultations.inquiries.total', { count: total })}
        </Text>
        {total > PAGE_SIZE && (
          <Pagination total={Math.ceil(total / PAGE_SIZE)} value={page} onChange={setPage} />
        )}
      </Group>
      <NewInquiryModal opened={adding} onClose={() => setAdding(false)} />
    </Stack>
  );
};
