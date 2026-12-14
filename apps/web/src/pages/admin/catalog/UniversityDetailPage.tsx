import {
  Anchor,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { notify } from '../../../ui/notify';
import { IconArrowLeft, IconArrowRight } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProgramRow, UniversityDetail } from '@afaq/shared';
import { api } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { can, useAuth } from '../../../auth/store';
import { useCountries } from './CountriesPage';
import { loc, monthName, money } from './format';
import { programBody, ProgramModal } from './ProgramModal';
import { universityBody, UniversityModal } from './UniversityModal';

export const UniversityDetailPage = ({ id }: { id: string }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const manage = can(user, 'universities.manage');
  const [editing, setEditing] = useState(false);
  const [program, setProgram] = useState<ProgramRow | 'new' | null>(null);
  const countries = useCountries();
  const uni = useQuery({
    queryKey: ['admin', 'university', id],
    queryFn: () => api.get<UniversityDetail>(`/api/v1/admin/universities/${id}`),
  });

  const onError = (err: unknown) =>
    notify({ color: 'red', message: errorText(t, err, 'admin.errors') });
  const ok = (key = 'admin.catalog.saved') => {
    notify({ color: 'teal', message: t(key) });
    void qc.invalidateQueries({ queryKey: ['admin'] });
  };
  const saveUni = useMutation({
    mutationFn: (body: object) => api.patch(`/api/v1/admin/universities/${id}`, body),
    onSuccess: () => {
      setEditing(false);
      ok();
    },
    onError,
  });
  const removeUni = useMutation({
    mutationFn: () => api.delete(`/api/v1/admin/universities/${id}`),
    onSuccess: () => {
      ok('admin.catalog.deleted');
      void navigate({ to: '/admin/universities' });
    },
    onError,
  });
  const saveProgram = useMutation({
    mutationFn: ({ pid, body }: { pid?: string; body: object }) =>
      pid
        ? api.patch(`/api/v1/admin/programs/${pid}`, body)
        : api.post(`/api/v1/admin/universities/${id}/programs`, body),
    onSuccess: () => {
      setProgram(null);
      ok();
    },
    onError,
  });
  const removeProgram = useMutation({
    mutationFn: (pid: string) => api.delete(`/api/v1/admin/programs/${pid}`),
    onSuccess: () => ok('admin.catalog.deleted'),
    onError,
  });

  const confirmDelete = (name: string, key: string, onConfirm: () => void) =>
    modals.openConfirmModal({
      title: t('admin.catalog.delete'),
      children: <Text size="sm">{t(key, { name })}</Text>,
      labels: { confirm: t('admin.catalog.delete'), cancel: t('admin.catalog.cancel') },
      confirmProps: { color: 'red' },
      onConfirm,
    });

  const BackIcon = i18n.dir() === 'rtl' ? IconArrowRight : IconArrowLeft;
  const back = (
    <Anchor component={Link} to="/admin/universities" size="sm">
      <Group gap={4} component="span">
        <BackIcon size={16} aria-hidden />
        {t('admin.catalog.back')}
      </Group>
    </Anchor>
  );
  if (uni.isPending) return <Loader aria-label={t('auth.loading')} />;
  if (!uni.data)
    return (
      <Stack>
        {back}
        <Text>{t('admin.errors.NOT_FOUND')}</Text>
      </Stack>
    );

  const u = uni.data;
  const name = loc(lang, u.nameAr, u.nameEn);
  const country = countries.data?.find((c) => c.code === u.countryCode);

  return (
    <Stack>
      {back}
      <Group justify="space-between" align="start">
        <Stack gap={4}>
          <Title order={1} size="h2">
            {name}
          </Title>
          <Text c="dimmed">
            {[loc(lang, u.cityAr, u.cityEn), country && loc(lang, country.nameAr, country.nameEn)]
              .filter(Boolean)
              .join('، ')}
          </Text>
          <Group gap={4}>
            <Badge miw="max-content" variant="light" color={u.isPublished ? 'teal' : 'gray'}>
              {t(u.isPublished ? 'admin.catalog.published' : 'admin.catalog.draft')}
            </Badge>
            {u.isFeatured && <Badge variant="outline">{t('admin.catalog.featured')}</Badge>}
            {u.worldRanking && (
              <Badge variant="dot">
                {t('admin.catalog.ranking')}: {u.worldRanking}
              </Badge>
            )}
          </Group>
        </Stack>
        {manage && (
          <Group gap="xs">
            <Button variant="default" onClick={() => setEditing(true)}>
              {t('admin.catalog.edit')}
            </Button>
            <Button
              variant="subtle"
              color="red"
              onClick={() =>
                confirmDelete(name, 'admin.catalog.confirmDeleteUniversity', () =>
                  removeUni.mutate(),
                )
              }
            >
              {t('admin.catalog.delete')}
            </Button>
          </Group>
        )}
      </Group>
      {(u.website || loc(lang, u.descriptionAr, u.descriptionEn)) && (
        <Card withBorder>
          <Stack gap="xs">
            {u.website && (
              <Anchor href={u.website} target="_blank" rel="noopener noreferrer" dir="ltr">
                {u.website}
              </Anchor>
            )}
            <Text style={{ whiteSpace: 'pre-line' }}>
              {loc(lang, u.descriptionAr, u.descriptionEn)}
            </Text>
          </Stack>
        </Card>
      )}

      <Group justify="space-between">
        <Title order={2} size="h3">
          {t('admin.catalog.programs')}
        </Title>
        {manage && (
          <Button onClick={() => setProgram('new')}>{t('admin.catalog.addProgram')}</Button>
        )}
      </Group>
      {u.programs.length === 0 ? (
        <Text c="dimmed">{t('admin.catalog.noPrograms')}</Text>
      ) : (
        <Table.ScrollContainer minWidth={900}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('admin.catalog.name')}</Table.Th>
                <Table.Th>{t('admin.catalog.level')}</Table.Th>
                <Table.Th>{t('admin.catalog.field')}</Table.Th>
                <Table.Th>{t('admin.catalog.intakes')}</Table.Th>
                <Table.Th>{t('admin.catalog.tuition')}</Table.Th>
                <Table.Th>{t('admin.catalog.status')}</Table.Th>
                {manage && <Table.Th>{t('admin.catalog.actions')}</Table.Th>}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {u.programs.map((p) => {
                const pname = loc(lang, p.nameAr, p.nameEn);
                return (
                  <Table.Tr key={p.id}>
                    <Table.Td>{pname}</Table.Td>
                    <Table.Td>{t(`catalog.levels.${p.level}`)}</Table.Td>
                    <Table.Td>{t(`catalog.fields.${p.field}`)}</Table.Td>
                    <Table.Td>
                      {p.intakes.map((m) => monthName(lang, m)).join('، ') || '—'}
                    </Table.Td>
                    <Table.Td>
                      {p.tuitionFee !== null && p.currency
                        ? money(lang, p.tuitionFee, p.currency)
                        : '—'}
                    </Table.Td>
                    <Table.Td style={{ whiteSpace: 'nowrap' }}>
                      <Badge
                        miw="max-content"
                        variant="light"
                        color={p.isPublished ? 'teal' : 'gray'}
                      >
                        {t(p.isPublished ? 'admin.catalog.published' : 'admin.catalog.draft')}
                      </Badge>
                    </Table.Td>
                    {manage && (
                      <Table.Td>
                        <Group gap={4} wrap="nowrap">
                          <Button
                            size="xs"
                            variant="subtle"
                            aria-label={`${t('admin.catalog.edit')}: ${pname}`}
                            onClick={() => setProgram(p)}
                          >
                            {t('admin.catalog.edit')}
                          </Button>
                          <Button
                            size="xs"
                            variant="subtle"
                            color="red"
                            aria-label={`${t('admin.catalog.delete')}: ${pname}`}
                            onClick={() =>
                              confirmDelete(pname, 'admin.catalog.confirmDeleteProgram', () =>
                                removeProgram.mutate(p.id),
                              )
                            }
                          >
                            {t('admin.catalog.delete')}
                          </Button>
                        </Group>
                      </Table.Td>
                    )}
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}

      {editing && countries.data && (
        <UniversityModal
          university={u}
          countries={countries.data}
          busy={saveUni.isPending}
          onClose={() => setEditing(false)}
          onSubmit={(form) => saveUni.mutate(universityBody(form))}
        />
      )}
      {program && (
        <ProgramModal
          key={program === 'new' ? 'new' : program.id}
          program={program}
          defaultCurrency={country?.currency ?? null}
          busy={saveProgram.isPending}
          onClose={() => setProgram(null)}
          onSubmit={(form) =>
            saveProgram.mutate({
              pid: program === 'new' ? undefined : program.id,
              body: programBody(form),
            })
          }
        />
      )}
    </Stack>
  );
};
