import { Group, Pagination, Select, Spoiler, Stack, Table, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AuditRow } from '@afaq/shared';
import { apiRequest } from '../../api/client';
import { dateTimeText } from '../../features/applications/format';
import { describeAudit } from '../../features/audit/describe';

const PAGE_SIZE = 50;
const ENTITIES = [
  'auth',
  'users',
  'roles',
  'role_permissions',
  'user_roles',
  'student_profiles',
  'student_data',
  'applications',
  'documents',
  'application_post_offer',
  'inquiries',
  'meetings',
  'counselor_availability',
  'counselor_time_off',
  'countries',
  'universities',
  'programs',
  'media',
  'posts',
  'content_blocks',
  'site_settings',
  'reports',
];

/** أكثر من هذا العدد من السطور يُطوى خلف «عرض الكل» */
const MAX_LINES = 4;

/** label: اسم فريد لمنطقة التفاصيل المطوية (كل صف منطقة مستقلة لقارئ الشاشة) */
const Details = ({ lines, label }: { lines: string[]; label: string }) => {
  const { t } = useTranslation();
  if (lines.length === 0) return <Text c="dimmed">—</Text>;
  const list = (
    <Stack gap={2}>
      {lines.map((line, i) => (
        <Text key={i} size="sm">
          {line}
        </Text>
      ))}
    </Stack>
  );
  if (lines.length <= MAX_LINES) return list;
  return (
    <Spoiler
      maxHeight={MAX_LINES * 22}
      showLabel={t('admin.audit.showMore')}
      hideLabel={t('admin.audit.showLess')}
      attributes={{ content: { 'aria-label': label } }}
    >
      {list}
    </Spoiler>
  );
};

const Target = ({ row, target }: { row: AuditRow; target: string | null }) => {
  const { t } = useTranslation();
  return (
    <Stack gap={0}>
      <Text size="sm">{t(`admin.audit.entities.${row.entity}`, { defaultValue: row.entity })}</Text>
      {target && (
        <Text size="xs" c="dimmed">
          {target}
        </Text>
      )}
    </Stack>
  );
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
      <Title order={1} size="h2">
        {t('admin.audit.title')}
      </Title>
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
            {audit.data?.data.map((row, index) => {
              const described = describeAudit(row, t, i18n.language);
              return (
                <Table.Tr key={row.id}>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}>
                    {dateTimeText(i18n.language, row.at)}
                  </Table.Td>
                  <Table.Td>
                    {row.actorName ??
                      (row.actorKind === 'anonymous'
                        ? t('admin.audit.values.visitor')
                        : t('admin.audit.system'))}
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" fw={600} c="teal">
                      {t(`admin.audit.actions.${row.action}`, { defaultValue: row.action })}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Target row={row} target={described.target} />
                  </Table.Td>
                  <Table.Td maw={420}>
                    <Details
                      lines={described.lines}
                      label={`${t('admin.audit.details')} ${(page - 1) * PAGE_SIZE + index + 1}`}
                    />
                  </Table.Td>
                </Table.Tr>
              );
            })}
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
