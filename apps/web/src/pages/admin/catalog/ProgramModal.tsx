import {
  Button,
  Group,
  Modal,
  MultiSelect,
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
import {
  CURRENCIES,
  PROGRAM_LEVELS,
  STUDY_FIELDS,
  STUDY_MODES,
  type Currency,
  type ProgramLevel,
  type ProgramRow,
  type StudyField,
  type StudyMode,
} from '@afaq/shared';
import { MONTHS, monthName } from './format';

export type ProgramForm = {
  slug: string;
  nameAr: string;
  nameEn: string;
  level: ProgramLevel;
  field: StudyField;
  studyMode: StudyMode;
  durationMonths: number | null;
  intakes: number[];
  tuitionFee: number | null;
  currency: Currency | null;
  ieltsOverall: number | null;
  minGradePercent: number | null;
  descriptionAr: string;
  descriptionEn: string;
  isPublished: boolean;
};

export const programBody = (f: ProgramForm) => {
  const { slug, ...rest } = f;
  return slug ? { ...rest, slug } : rest;
};

export const ProgramModal = ({
  program,
  defaultCurrency,
  busy,
  onClose,
  onSubmit,
}: {
  program: ProgramRow | 'new' | null;
  defaultCurrency: Currency | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (form: ProgramForm) => void;
}) => {
  const { t, i18n } = useTranslation();
  const existing = program && program !== 'new' ? program : null;
  const [form, setForm] = useState<ProgramForm>({
    slug: existing?.slug ?? '',
    nameAr: existing?.nameAr ?? '',
    nameEn: existing?.nameEn ?? '',
    level: existing?.level ?? 'bachelor',
    field: existing?.field ?? 'business',
    studyMode: existing?.studyMode ?? 'full_time',
    durationMonths: existing?.durationMonths ?? null,
    intakes: existing?.intakes ?? [],
    tuitionFee: existing?.tuitionFee ?? null,
    currency: existing ? existing.currency : defaultCurrency,
    ieltsOverall: existing?.ieltsOverall ?? null,
    minGradePercent: existing?.minGradePercent ?? null,
    descriptionAr: existing?.descriptionAr ?? '',
    descriptionEn: existing?.descriptionEn ?? '',
    isPublished: existing?.isPublished ?? false,
  });
  const set = <K extends keyof ProgramForm>(k: K, v: ProgramForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const num = (v: string | number) => (v === '' ? null : Number(v));
  const options = <T extends string>(values: readonly T[], prefix: string) =>
    values.map((v) => ({ value: v, label: t(`${prefix}.${v}`) }));

  return (
    <Modal
      opened={!!program}
      onClose={onClose}
      title={t(existing ? 'admin.catalog.editProgram' : 'admin.catalog.addProgram')}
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
              value={form.nameAr}
              onChange={(e) => set('nameAr', e.currentTarget.value)}
            />
            <TextInput
              label={t('admin.catalog.nameEn')}
              required
              dir="ltr"
              maxLength={200}
              value={form.nameEn}
              onChange={(e) => set('nameEn', e.currentTarget.value)}
            />
            <Select
              label={t('admin.catalog.level')}
              data={options(PROGRAM_LEVELS, 'catalog.levels')}
              value={form.level}
              onChange={(v) => v && set('level', v as ProgramLevel)}
              allowDeselect={false}
            />
            <Select
              label={t('admin.catalog.field')}
              data={options(STUDY_FIELDS, 'catalog.fields')}
              value={form.field}
              onChange={(v) => v && set('field', v as StudyField)}
              allowDeselect={false}
              searchable
            />
            <Select
              label={t('admin.catalog.studyMode')}
              data={options(STUDY_MODES, 'catalog.modes')}
              value={form.studyMode}
              onChange={(v) => v && set('studyMode', v as StudyMode)}
              allowDeselect={false}
            />
            <NumberInput
              label={t('admin.catalog.duration')}
              min={1}
              max={120}
              allowDecimal={false}
              value={form.durationMonths ?? ''}
              onChange={(v) => set('durationMonths', num(v))}
            />
            <MultiSelect
              label={t('admin.catalog.intakes')}
              data={MONTHS.map((m) => ({ value: String(m), label: monthName(i18n.language, m) }))}
              value={form.intakes.map(String)}
              onChange={(v) =>
                set(
                  'intakes',
                  v.map(Number).sort((a, b) => a - b),
                )
              }
            />
            <NumberInput
              label={t('admin.catalog.ielts')}
              min={4}
              max={9}
              step={0.5}
              decimalScale={1}
              value={form.ieltsOverall ?? ''}
              onChange={(v) => set('ieltsOverall', num(v))}
            />
            <NumberInput
              label={t('admin.catalog.minGrade')}
              description={t('admin.catalog.minGradeHint')}
              min={40}
              max={100}
              allowDecimal={false}
              suffix="%"
              value={form.minGradePercent ?? ''}
              onChange={(v) => set('minGradePercent', num(v))}
            />
            <NumberInput
              label={t('admin.catalog.tuition')}
              min={0}
              max={1_000_000}
              allowDecimal={false}
              thousandSeparator=","
              value={form.tuitionFee ?? ''}
              onChange={(v) => set('tuitionFee', num(v))}
            />
            <Select
              label={t('admin.catalog.currency')}
              data={[...CURRENCIES]}
              value={form.currency}
              onChange={(v) => set('currency', (v as Currency | null) ?? null)}
              required={form.tuitionFee !== null}
              clearable
            />
            <TextInput
              label={t('admin.catalog.slug')}
              description={t('admin.catalog.slugHint')}
              dir="ltr"
              maxLength={120}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              required={!!existing}
              value={form.slug}
              onChange={(e) => set('slug', e.currentTarget.value)}
            />
          </SimpleGrid>
          <Textarea
            label={t('admin.catalog.descriptionAr')}
            autosize
            minRows={3}
            maxRows={8}
            maxLength={5000}
            value={form.descriptionAr}
            onChange={(e) => set('descriptionAr', e.currentTarget.value)}
          />
          <Textarea
            label={t('admin.catalog.descriptionEn')}
            dir="ltr"
            autosize
            minRows={3}
            maxRows={8}
            maxLength={5000}
            value={form.descriptionEn}
            onChange={(e) => set('descriptionEn', e.currentTarget.value)}
          />
          <Switch
            label={t('admin.catalog.isPublished')}
            checked={form.isPublished}
            onChange={(e) => set('isPublished', e.currentTarget.checked)}
          />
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
