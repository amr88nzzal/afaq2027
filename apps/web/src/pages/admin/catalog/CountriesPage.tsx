import {
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  NumberInput,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { notify } from '../../../ui/notify';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CURRENCIES, type CountryRow, type Currency } from '@afaq/shared';
import { api } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { can, useAuth } from '../../../auth/store';
import { loc } from './format';

export const useCountries = () =>
  useQuery({
    queryKey: ['admin', 'countries'],
    queryFn: () => api.get<CountryRow[]>('/api/v1/admin/countries'),
  });

export const CountriesPage = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const manage = can(user, 'universities.manage');
  const countries = useCountries();
  const [editing, setEditing] = useState<CountryRow | 'new' | null>(null);
  const save = useMutation({
    mutationFn: ({ code, body }: { code?: string; body: Record<string, unknown> }) =>
      code
        ? api.patch(`/api/v1/admin/countries/${code}`, body)
        : api.post('/api/v1/admin/countries', body),
    onSuccess: () => {
      notify({ color: 'teal', message: t('admin.catalog.saved') });
      setEditing(null);
      void qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (err) => notify({ color: 'red', message: errorText(t, err, 'admin.errors') }),
  });

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={1} size="h2">
          {t('admin.catalog.countries')}
        </Title>
        {manage && (
          <Button onClick={() => setEditing('new')}>{t('admin.catalog.addCountry')}</Button>
        )}
      </Group>
      <Alert variant="light" color="gray">
        {t('admin.catalog.countryHint')}
      </Alert>
      <Table.ScrollContainer minWidth={560}>
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('admin.catalog.name')}</Table.Th>
              <Table.Th>{t('admin.catalog.codeShort')}</Table.Th>
              <Table.Th>{t('admin.catalog.currency')}</Table.Th>
              <Table.Th>{t('admin.catalog.universities')}</Table.Th>
              <Table.Th>{t('admin.catalog.status')}</Table.Th>
              {manage && <Table.Th>{t('admin.catalog.actions')}</Table.Th>}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {countries.data?.map((c) => (
              <Table.Tr key={c.code}>
                <Table.Td>{loc(i18n.language, c.nameAr, c.nameEn)}</Table.Td>
                <Table.Td dir="ltr">{c.code}</Table.Td>
                <Table.Td dir="ltr">{c.currency}</Table.Td>
                <Table.Td>{c.universityCount}</Table.Td>
                <Table.Td>
                  <Badge variant="light" color={c.isActive ? 'teal' : 'gray'}>
                    {t(c.isActive ? 'admin.catalog.active' : 'admin.catalog.inactive')}
                  </Badge>
                </Table.Td>
                {manage && (
                  <Table.Td>
                    <Button
                      size="xs"
                      variant="subtle"
                      onClick={() => setEditing(c)}
                      aria-label={`${t('admin.catalog.edit')}: ${loc(i18n.language, c.nameAr, c.nameEn)}`}
                    >
                      {t('admin.catalog.edit')}
                    </Button>
                  </Table.Td>
                )}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <CountryModal
        key={editing === 'new' ? 'new' : (editing?.code ?? 'none')}
        country={editing}
        busy={save.isPending}
        onClose={() => setEditing(null)}
        onSubmit={(body) => {
          if (editing && editing !== 'new') {
            // الرمز ثابت بعد الإنشاء فلا يُرسل في التعديل
            const rest: Partial<CountryForm> = { ...body };
            delete rest.code;
            save.mutate({ code: editing.code, body: rest });
          } else save.mutate({ body });
        }}
      />
    </Stack>
  );
};

type CountryForm = {
  code: string;
  nameAr: string;
  nameEn: string;
  currency: Currency;
  isActive: boolean;
  sortOrder: number;
};

const CountryModal = ({
  country,
  busy,
  onClose,
  onSubmit,
}: {
  country: CountryRow | 'new' | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (body: CountryForm) => void;
}) => {
  const { t } = useTranslation();
  const existing = country && country !== 'new' ? country : null;
  const [form, setForm] = useState<CountryForm>({
    code: existing?.code ?? '',
    nameAr: existing?.nameAr ?? '',
    nameEn: existing?.nameEn ?? '',
    currency: existing?.currency ?? 'GBP',
    isActive: existing?.isActive ?? true,
    sortOrder: existing?.sortOrder ?? 0,
  });
  const set = <K extends keyof CountryForm>(k: K, v: CountryForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  return (
    <Modal
      opened={!!country}
      onClose={onClose}
      title={t(existing ? 'admin.catalog.editCountry' : 'admin.catalog.addCountry')}
      centered
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(form);
        }}
      >
        <Stack>
          <TextInput
            label={t('admin.catalog.code')}
            dir="ltr"
            required
            disabled={!!existing}
            maxLength={2}
            pattern="[A-Za-z]{2}"
            value={form.code}
            onChange={(e) => set('code', e.currentTarget.value.toUpperCase())}
          />
          <TextInput
            label={t('admin.catalog.nameAr')}
            required
            value={form.nameAr}
            onChange={(e) => set('nameAr', e.currentTarget.value)}
          />
          <TextInput
            label={t('admin.catalog.nameEn')}
            required
            dir="ltr"
            value={form.nameEn}
            onChange={(e) => set('nameEn', e.currentTarget.value)}
          />
          <Select
            label={t('admin.catalog.currency')}
            data={[...CURRENCIES]}
            value={form.currency}
            onChange={(v) => v && set('currency', v as Currency)}
            allowDeselect={false}
          />
          <NumberInput
            label={t('admin.catalog.sortOrder')}
            min={0}
            max={1000}
            value={form.sortOrder}
            onChange={(v) => set('sortOrder', Number(v) || 0)}
          />
          <Switch
            label={t('admin.catalog.isActive')}
            checked={form.isActive}
            onChange={(e) => set('isActive', e.currentTarget.checked)}
          />
          <Text size="xs" c="dimmed">
            {t('admin.catalog.countryHint')}
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('admin.catalog.cancel')}
            </Button>
            <Button type="submit" loading={busy}>
              {t('admin.catalog.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
};
