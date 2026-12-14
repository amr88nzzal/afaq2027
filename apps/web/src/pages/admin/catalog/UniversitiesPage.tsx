import {
  Anchor,
  Badge,
  Button,
  Group,
  Pagination,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { notify } from '../../../ui/notify';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { UniversityRow } from '@afaq/shared';
import { api, apiRequest } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { can, useAuth } from '../../../auth/store';
import { useCountries } from './CountriesPage';
import { loc } from './format';
import { universityBody, UniversityModal } from './UniversityModal';

const PAGE_SIZE = 25;

export const UniversitiesPage = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const manage = can(user, 'universities.manage');
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const [country, setCountry] = useState<string | null>(null);
  const [status, setStatus] = useState<'all' | 'true' | 'false'>('all');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);

  const countries = useCountries();
  const countryName = new Map(
    (countries.data ?? []).map((c) => [c.code, loc(lang, c.nameAr, c.nameEn)]),
  );
  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (debounced) params.set('search', debounced);
  if (country) params.set('country', country);
  if (status !== 'all') params.set('published', status);
  const list = useQuery({
    queryKey: ['admin', 'universities', debounced, country, status, page],
    queryFn: () =>
      apiRequest<UniversityRow[], { total: number }>('GET', `/api/v1/admin/universities?${params}`),
  });
  const total = list.data?.meta?.total ?? 0;

  const create = useMutation({
    mutationFn: (body: object) => api.post<{ id: string }>('/api/v1/admin/universities', body),
    onSuccess: (data) => {
      notify({ color: 'teal', message: t('admin.catalog.saved') });
      setAdding(false);
      void qc.invalidateQueries({ queryKey: ['admin'] });
      void navigate({ to: '/admin/universities/$id', params: { id: data.id } });
    },
    onError: (err) => notify({ color: 'red', message: errorText(t, err, 'admin.errors') }),
  });

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={1} size="h2">
          {t('admin.catalog.universities')}
        </Title>
        {manage && (
          <Button onClick={() => setAdding(true)} disabled={!countries.data?.length}>
            {t('admin.catalog.addUniversity')}
          </Button>
        )}
      </Group>
      <Group align="end">
        <TextInput
          label={t('admin.catalog.search')}
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
            setPage(1);
          }}
          maw={280}
        />
        <Select
          label={t('admin.catalog.country')}
          placeholder={t('admin.catalog.allCountries')}
          data={(countries.data ?? []).map((c) => ({
            value: c.code,
            label: loc(lang, c.nameAr, c.nameEn),
          }))}
          value={country}
          onChange={(v) => {
            setCountry(v);
            setPage(1);
          }}
          clearable
          maw={220}
        />
        <SegmentedControl
          aria-label={t('admin.catalog.status')}
          value={status}
          onChange={(v) => {
            setStatus(v as typeof status);
            setPage(1);
          }}
          data={[
            { value: 'all', label: t('admin.catalog.all') },
            { value: 'true', label: t('admin.catalog.published') },
            { value: 'false', label: t('admin.catalog.draft') },
          ]}
        />
      </Group>
      <Table.ScrollContainer minWidth={640}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('admin.catalog.name')}</Table.Th>
              <Table.Th>{t('admin.catalog.country')}</Table.Th>
              <Table.Th>{t('admin.catalog.city')}</Table.Th>
              <Table.Th>{t('admin.catalog.programCount')}</Table.Th>
              <Table.Th>{t('admin.catalog.status')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.data?.data.map((u) => (
              <Table.Tr key={u.id}>
                <Table.Td>
                  <Anchor
                    renderRoot={(props) => (
                      <Link {...props} to="/admin/universities/$id" params={{ id: u.id }} />
                    )}
                  >
                    {loc(lang, u.nameAr, u.nameEn)}
                  </Anchor>
                </Table.Td>
                <Table.Td>{countryName.get(u.countryCode) ?? u.countryCode}</Table.Td>
                <Table.Td>{loc(lang, u.cityAr, u.cityEn) || '—'}</Table.Td>
                <Table.Td>{u.programCount}</Table.Td>
                <Table.Td>
                  <Group gap={4} wrap="nowrap">
                    <Badge
                      miw="max-content"
                      variant="light"
                      color={u.isPublished ? 'teal' : 'gray'}
                    >
                      {t(u.isPublished ? 'admin.catalog.published' : 'admin.catalog.draft')}
                    </Badge>
                    {u.isFeatured && <Badge variant="outline">{t('admin.catalog.featured')}</Badge>}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {list.data && total === 0 && <Text c="dimmed">{t('admin.catalog.empty')}</Text>}
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {t('admin.catalog.total', { count: total })}
        </Text>
        {total > PAGE_SIZE && (
          <Pagination total={Math.ceil(total / PAGE_SIZE)} value={page} onChange={setPage} />
        )}
      </Group>
      {adding && countries.data && (
        <UniversityModal
          university="new"
          countries={countries.data}
          busy={create.isPending}
          onClose={() => setAdding(false)}
          onSubmit={(form) => create.mutate(universityBody(form))}
        />
      )}
    </Stack>
  );
};
