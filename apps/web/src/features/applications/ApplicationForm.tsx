import { Button, Group, Select, SimpleGrid, Stack, Textarea } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { ApplicationInput, PublicProgramRow } from '@afaq/shared';
import { apiRequest } from '../../api/client';
import { loc, monthName, MONTHS } from '../../pages/admin/catalog/format';

type Props = {
  busy: boolean;
  submitLabel: string;
  /** يظهر حقل الرسالة الشخصية (للطالب) */
  withStatement?: boolean;
  /** مصدر البحث في التخصصات (الكتالوج العام افتراضياً) */
  catalogPath?: string;
  /** تخصص محدد مسبقاً (زر «قدّم الآن» في الموقع العام) */
  initialProgram?: PublicProgramRow | null;
  onSubmit: (input: ApplicationInput) => void;
  onCancel?: () => void;
};

/** اختيار التخصص وموعد البدء؛ البحث من الخادم مع تأخير بسيط */
export const ApplicationForm = ({
  busy,
  submitLabel,
  withStatement,
  catalogPath = '/api/v1/catalog/programs',
  initialProgram,
  onSubmit,
  onCancel,
}: Props) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const [programId, setProgramId] = useState<string | null>(initialProgram?.id ?? null);
  const [picked, setPicked] = useState<PublicProgramRow | null>(initialProgram ?? null);
  const thisYear = new Date().getUTCFullYear();
  const [year, setYear] = useState<string | null>(String(thisYear + 1));
  // تخصص بموعد بدء واحد: يُختار شهره تلقائياً
  const onlyIntake = (p: PublicProgramRow | null | undefined) =>
    p?.intakes.length === 1 ? String(p.intakes[0]) : null;
  const [month, setMonth] = useState<string | null>(onlyIntake(initialProgram));
  const [statement, setStatement] = useState('');

  const programs = useQuery({
    queryKey: ['programs-search', catalogPath, debounced],
    queryFn: () =>
      apiRequest<PublicProgramRow[]>(
        'GET',
        `${catalogPath}?${new URLSearchParams({ pageSize: '20', ...(debounced && { search: debounced }) })}`,
      ),
  });
  const label = (p: PublicProgramRow) =>
    `${loc(lang, p.nameAr, p.nameEn)} — ${loc(lang, p.university.nameAr, p.university.nameEn)}`;
  const options = (programs.data?.data ?? []).map((p) => ({ value: p.id, label: label(p) }));
  if (picked && !options.some((o) => o.value === picked.id)) {
    options.unshift({ value: picked.id, label: label(picked) });
  }
  // أشهر البدء المعلنة للتخصص إن وُجدت، وإلا كل الأشهر
  const months = picked?.intakes.length ? picked.intakes : MONTHS;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!programId || !year || !month) return;
    onSubmit({
      programId,
      intakeYear: Number(year),
      intakeMonth: Number(month),
      ...(withStatement && statement.trim() && { statement: statement.trim() }),
    });
  };

  return (
    <form onSubmit={submit}>
      <Stack>
        <Select
          label={t('portal.program')}
          placeholder={t('portal.programSearch')}
          data={options}
          value={programId}
          onChange={(v) => {
            setProgramId(v);
            const p = programs.data?.data.find((x) => x.id === v) ?? null;
            setPicked(p);
            if (onlyIntake(p)) setMonth(onlyIntake(p));
            else if (p?.intakes.length && month && !p.intakes.includes(Number(month)))
              setMonth(null);
          }}
          searchable
          searchValue={search}
          onSearchChange={setSearch}
          filter={({ options: o }) => o}
          nothingFoundMessage={t('portal.noPrograms')}
          required
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Select
            label={t('portal.intakeYear')}
            data={[0, 1, 2, 3].map((i) => String(thisYear + i))}
            value={year}
            onChange={setYear}
            required
          />
          <Select
            label={t('portal.intakeMonth')}
            data={months.map((m) => ({ value: String(m), label: monthName(lang, m) }))}
            value={month}
            onChange={setMonth}
            required
          />
        </SimpleGrid>
        {withStatement && (
          <Textarea
            label={t('portal.statement')}
            description={t('portal.statementHint')}
            value={statement}
            onChange={(e) => setStatement(e.currentTarget.value)}
            autosize
            minRows={4}
            maxLength={5000}
          />
        )}
        <Group justify="flex-end">
          {onCancel && (
            <Button variant="default" onClick={onCancel}>
              {t('portal.cancel')}
            </Button>
          )}
          <Button type="submit" loading={busy} disabled={!programId || !year || !month}>
            {submitLabel}
          </Button>
        </Group>
      </Stack>
    </form>
  );
};
