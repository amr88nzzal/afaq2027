import { Code, Group, Pagination, Select, Stack, Table, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AuditRow } from '@afaq/shared';
import { apiRequest } from '../../api/client';

const PAGE_SIZE = 50;
const ENTITIES = [
  'auth',
  'users',
  'roles',
  'role_permissions',
  'user_roles',
  'countries',
  'universities',
  'programs',
  'reports',
];

/** ملخص قصير للتغيير: الحقول التي اختلفت بين قبل وبعد */
const summarize = (row: AuditRow): string => {
  const before = (row.before ?? {}) as Record<string, unknown>;
  const after = (row.after ?? {}) as Record<string, unknown>;
  if (!row.before) return Object.keys(after).length ? JSON.stringify(after) : '—';
  const changed = Object.keys({ ...before, ...after }).filter(
    (k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]),
  );
  return changed
    .map((k) => `${k}: ${JSON.stringify(before[k])} → ${JSON.stringify(after[k])}`)
    .join('، ');
};

export const AuditPage = () => {
  const { t, i18n } = useTranslation();
  const [entity, setEntity] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (entity) params.set('entity', entity);
  const audit = useQuery({
    queryKey: ['admin', 'audit', entity, page],
    queryFn: () =>
      apiRequest<AuditRow[], { total: number }>('GET', `/api/v1/admin/audit?${params}`),
  });
  const total = audit.data?.meta?.total ?? 0;
  return (
    <Stack>
      <Title order={2}>{t('admin.audit.title')}</Title>
      <Select
        label={t('admin.audit.entityFilter')}
        data={ENTITIES.map((e) => ({ value: e, label: t(`admin.audit.entities.${e}`) }))}
        value={entity}
        onChange={(v) => {
          setEntity(v);
          setPage(1);
        }}
        clearable
        maw={260}
      />
      <Table.ScrollContainer minWidth={800}>
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('admin.audit.at')}</Table.Th>
              <Table.Th>{t('admin.audit.actor')}</Table.Th>
              <Table.Th>{t('admin.audit.action')}</Table.Th>
              <Table.Th>{t('admin.audit.entity')}</Table.Th>
              <Table.Th>{t('admin.audit.details')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {audit.data?.data.length === 0 && (
              <Table.Tr>
                <Table.Td colSpan={5}>
                  <Text c="dimmed">{t('admin.audit.empty')}</Text>
                </Table.Td>
              </Table.Tr>
            )}
            {audit.data?.data.map((row) => (
              <Table.Tr key={row.id}>
                <Table.Td>{new Date(row.at).toLocaleString(i18n.language)}</Table.Td>
                <Table.Td>{row.actorName ?? t('admin.audit.system')}</Table.Td>
                <Table.Td>
                  <Text size="sm" fw={600} c="teal">
                    {t(`admin.audit.actions.${row.action}`, { defaultValue: row.action })}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {t(`admin.audit.entities.${row.entity}`, { defaultValue: row.entity })}
                </Table.Td>
                <Table.Td>
                  <Code dir="ltr" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {summarize(row)}
                  </Code>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Group justify="flex-end">
        <Pagination
          total={Math.max(1, Math.ceil(total / PAGE_SIZE))}
          value={page}
          onChange={setPage}
        />
      </Group>
    </Stack>
  );
};
