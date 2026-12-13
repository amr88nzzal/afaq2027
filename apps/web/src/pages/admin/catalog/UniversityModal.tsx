import {
  Button,
  Group,
  Modal,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Textarea,
  TextInput,
} from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CountryRow, UniversityRow } from '@afaq/shared';
import { MediaField } from '../../../features/content/MediaPicker';
import { loc } from './format';

export type UniversityForm = {
  countryCode: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  cityAr: string;
  cityEn: string;
  website: string;
  descriptionAr: string;
  descriptionEn: string;
  worldRanking: number | null;
  logoMediaId: string | null;
  coverMediaId: string | null;
  isPublished: boolean;
  isFeatured: boolean;
};

/** يحوّل النموذج إلى جسم الطلب: المعرّف الفارغ يُترك ليشتقه الخادم */
export const universityBody = (f: UniversityForm) => {
  const { slug, ...rest } = f;
  return slug ? { ...rest, slug } : rest;
};

export const UniversityModal = ({
  university,
  countries,
  busy,
  onClose,
  onSubmit,
}: {
  university: UniversityRow | 'new' | null;
  countries: CountryRow[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (form: UniversityForm) => void;
}) => {
  const { t, i18n } = useTranslation();
  const existing = university && university !== 'new' ? university : null;
  const [form, setForm] = useState<UniversityForm>({
    countryCode: existing?.countryCode ?? countries[0]?.code ?? '',
    slug: existing?.slug ?? '',
    nameAr: existing?.nameAr ?? '',
    nameEn: existing?.nameEn ?? '',
    cityAr: existing?.cityAr ?? '',
    cityEn: existing?.cityEn ?? '',
    website: existing?.website ?? '',
    descriptionAr: existing?.descriptionAr ?? '',
    descriptionEn: existing?.descriptionEn ?? '',
    worldRanking: existing?.worldRanking ?? null,
    logoMediaId: existing?.logoMediaId ?? null,
    coverMediaId: existing?.coverMediaId ?? null,
    isPublished: existing?.isPublished ?? false,
    isFeatured: existing?.isFeatured ?? false,
  });
  const set = <K extends keyof UniversityForm>(k: K, v: UniversityForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const text = (k: keyof UniversityForm) => ({
    value: form[k] as string,
    onChange: (e: { currentTarget: { value: string } }) => set(k, e.currentTarget.value as never),
  });

  return (
    <Modal
      opened={!!university}
      onClose={onClose}
      title={t(existing ? 'admin.catalog.editUniversity' : 'admin.catalog.addUniversity')}
      centered
      size="xl"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(form);
        }}
      >
        <Stack>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              label={t('admin.catalog.nameAr')}
              required
              maxLength={200}
              {...text('nameAr')}
            />
            <TextInput
              label={t('admin.catalog.nameEn')}
              required
              dir="ltr"
              maxLength={200}
              {...text('nameEn')}
            />
            <Select
              label={t('admin.catalog.country')}
              required
              data={countries.map((c) => ({
                value: c.code,
                label: loc(i18n.language, c.nameAr, c.nameEn),
              }))}
              value={form.countryCode}
              onChange={(v) => v && set('countryCode', v)}
              allowDeselect={false}
            />
            <NumberInput
              label={t('admin.catalog.ranking')}
              min={1}
              max={5000}
              allowDecimal={false}
              value={form.worldRanking ?? ''}
              onChange={(v) => set('worldRanking', v === '' ? null : Number(v))}
            />
            <TextInput label={t('admin.catalog.cityAr')} maxLength={100} {...text('cityAr')} />
            <TextInput
              label={t('admin.catalog.cityEn')}
              dir="ltr"
              maxLength={100}
              {...text('cityEn')}
            />
            <TextInput
              label={t('admin.catalog.website')}
              type="url"
              dir="ltr"
              placeholder="https://"
              maxLength={500}
              {...text('website')}
            />
            <TextInput
              label={t('admin.catalog.slug')}
              description={t('admin.catalog.slugHint')}
              dir="ltr"
              maxLength={120}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              required={!!existing}
              {...text('slug')}
            />
          </SimpleGrid>
          <Textarea
            label={t('admin.catalog.descriptionAr')}
            autosize
            minRows={3}
            maxRows={8}
            maxLength={5000}
            {...text('descriptionAr')}
          />
          <Textarea
            label={t('admin.catalog.descriptionEn')}
            dir="ltr"
            autosize
            minRows={3}
            maxRows={8}
            maxLength={5000}
            {...text('descriptionEn')}
          />
          <MediaField
            label={t('admin.catalog.logo')}
            value={form.logoMediaId}
            onChange={(v) => set('logoMediaId', v)}
          />
          <MediaField
            label={t('admin.catalog.cover')}
            description={t('admin.catalog.coverHint')}
            value={form.coverMediaId}
            onChange={(v) => set('coverMediaId', v)}
          />
          <Group>
            <Switch
              label={t('admin.catalog.isPublished')}
              checked={form.isPublished}
              onChange={(e) => set('isPublished', e.currentTarget.checked)}
            />
            <Switch
              label={t('admin.catalog.isFeatured')}
              checked={form.isFeatured}
              onChange={(e) => set('isFeatured', e.currentTarget.checked)}
            />
          </Group>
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
