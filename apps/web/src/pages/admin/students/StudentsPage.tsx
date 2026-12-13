import {
  Anchor,
  Badge,
  Button,
  Group,
  Pagination,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { StudentRow } from '@afaq/shared';
import { apiRequest } from '../../../api/client';
import { can, useAuth } from '../../../auth/store';
import { countryName, dateText } from '../../../features/applications/format';
import { InviteStudentModal } from './InviteStudentModal';

const PAGE_SIZE = 25;

export const StudentsPage = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [inviting, setInviting] = useState(false);
  const { user } = useAuth();
  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (debounced) params.set('search', debounced);
  const list = useQuery({
    queryKey: ['admin', 'students', debounced, page],
    queryFn: () =>
      apiRequest<StudentRow[], { total: number }>('GET', `/api/v1/admin/students?${params}`),
  });
  const total = list.data?.meta?.total ?? 0;

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>{t('admin.students.title')}</Title>
        {can(user, 'students.manage') && (
          <Button onClick={() => setInviting(true)}>{t('admin.students.invite')}</Button>
        )}
      </Group>
      <InviteStudentModal opened={inviting} onClose={() => setInviting(false)} />
      <TextInput
        label={t('admin.students.search')}
        type="search"
        value={search}
        onChange={(e) => {
          setSearch(e.currentTarget.value);
          setPage(1);
        }}
        maw={320}
      />
      <Table.ScrollContainer minWidth={720}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('applications.profile.fullName')}</Table.Th>
              <Table.Th>{t('applications.profile.email')}</Table.Th>
              <Table.Th>{t('applications.profile.phone')}</Table.Th>
              <Table.Th>{t('applications.profile.nationality')}</Table.Th>
              <Table.Th>{t('admin.students.applications')}</Table.Th>
              <Table.Th>{t('admin.students.registered')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.data?.data.map((s) => (
              <Table.Tr key={s.id}>
                <Table.Td>
                  <Group gap="xs" wrap="nowrap">
                    <Anchor
                      renderRoot={(props) => (
                        <Link {...props} to="/admin/students/$id" params={{ id: s.id }} />
                      )}
                    >
                      {s.fullName}
                    </Anchor>
                    {s.status === 'disabled' && (
                      <Badge color="gray" variant="light">
                        {t('admin.students.disabled')}
                      </Badge>
                    )}
                  </Group>
                </Table.Td>
                <Table.Td dir="ltr" style={{ textAlign: 'start' }}>
                  {s.email}
                </Table.Td>
                <Table.Td dir="ltr" style={{ textAlign: 'start' }}>
                  {s.phone ?? '—'}
                </Table.Td>
                <Table.Td>{countryName(lang, s.nationality)}</Table.Td>
                <Table.Td>{s.applicationCount}</Table.Td>
                <Table.Td>{dateText(lang, s.createdAt)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {list.data && total === 0 && <Text c="dimmed">{t('admin.students.empty')}</Text>}
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {t('admin.students.total', { count: total })}
        </Text>
        {total > PAGE_SIZE && (
          <Pagination total={Math.ceil(total / PAGE_SIZE)} value={page} onChange={setPage} />
        )}
      </Group>
    </Stack>
  );
};
