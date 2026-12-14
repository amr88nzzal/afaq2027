import {
  Alert,
  Anchor,
  Box,
  Button,
  Card,
  Checkbox,
  Grid,
  Group,
  List,
  MultiSelect,
  NumberInput,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Title,
  Container,
} from '@mantine/core';
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconHelpCircle,
  IconSparkles,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BUDGET_CURRENCIES,
  GRADE_SCALES,
  PAGE_META,
  PROGRAM_LEVELS,
  STUDY_FIELDS,
  type BudgetCurrency,
  type GradeScale,
  type MatchFit,
  type MatchInput,
  type MatchResponse,
  type MatchResult,
  type ProgramLevel,
  type StudyField,
} from '@afaq/shared';
import { track } from '../../analytics';
import { errorText } from '../../auth/errors';
import { loc, money } from '../../pages/admin/catalog/format';
import { fetchMatches, useCountries } from '../api';
import { PageHeader } from '../components';
import { usePageMeta } from '../head';
import { useLang, useLangParam } from '../lang';
import { ProgramCard } from './ProgramCard';

const IELTS = Array.from({ length: 11 }, (_, i) => String(4 + i * 0.5));
const FITS: MatchFit[] = ['strong', 'good', 'stretch'];
const GRADE_MAX: Record<GradeScale, number> = { percent: 100, gpa4: 4, gpa5: 5 };

type FormState = {
  level: ProgramLevel | null;
  fields: StudyField[];
  countries: string[];
  grade: number | string;
  scale: GradeScale;
  ielts: string | null;
  budget: number | string;
  currency: BudgetCurrency;
};

/**
 * آخر بحث في ذاكرة الصفحة فقط (لا تخزين في المتصفح): يعود الطالب من صفحة تخصص فيجد نتائجه.
 * Last search kept in memory only, never persisted.
 */
let lastSearch: { form: FormState; result: MatchResponse } | null = null;

const toInput = (f: FormState): MatchInput | null => {
  if (!f.level) return null;
  const grade = typeof f.grade === 'number' ? { value: f.grade, scale: f.scale } : null;
  const ielts = f.ielts === 'none' ? 'none' : f.ielts ? Number(f.ielts) : null;
  const budget =
    typeof f.budget === 'number' && f.budget > 0
      ? { amount: Math.round(f.budget), currency: f.currency }
      : null;
  return { level: f.level, fields: f.fields, countries: f.countries, grade, ielts, budget };
};

/** سبب واحد بأيقونة تدل على حالته (لا يعتمد على اللون وحده) */
const Reason = ({ tone, children }: { tone: 'ok' | 'warn' | 'info'; children: ReactNode }) => (
  <List.Item
    icon={
      tone === 'ok' ? (
        <IconCircleCheck size={16} color="var(--mantine-color-teal-7)" aria-hidden />
      ) : tone === 'warn' ? (
        <IconAlertTriangle size={16} color="var(--mantine-color-yellow-8)" aria-hidden />
      ) : (
        <IconHelpCircle size={16} color="var(--mantine-color-dimmed)" aria-hidden />
      )
    }
  >
    {children}
  </List.Item>
);

const Reasons = ({ r, hasBudget }: { r: MatchResult; hasBudget: boolean }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const { academic, english, budget, annualCost } = r.match.reasons;
  const tone = (v: string) =>
    ['strong', 'meets', 'within'].includes(v)
      ? 'ok'
      : ['borderline', 'presessional', 'stretch', 'needed'].includes(v)
        ? 'warn'
        : 'info';
  return (
    <Stack gap={6}>
      <List size="sm" spacing={4} center>
        <Reason tone={tone(academic)}>{t(`site.match.reasons.academic.${academic}`)}</Reason>
        <Reason tone={tone(english)}>
          {t(`site.match.reasons.english.${english}`, { score: r.ieltsOverall ?? '' })}
        </Reason>
        {hasBudget && (
          <Reason tone={tone(budget)}>{t(`site.match.reasons.budget.${budget}`)}</Reason>
        )}
      </List>
      {annualCost && (
        <Text size="sm">
          {t('site.match.annualCost', {
            amount: money(lang, annualCost.amount, annualCost.currency),
          })}
        </Text>
      )}
    </Stack>
  );
};

/** «اقترح لي تخصصاً»: نموذج قصير ثم تخصصات مرتبة بالملاءمة مع أسبابها */
export const MatchPage = () => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const meta = PAGE_META.match[lang];
  usePageMeta(meta.title, meta.description);
  const countries = useCountries();
  const [form, setForm] = useState<FormState>(
    () =>
      lastSearch?.form ?? {
        level: null,
        fields: [],
        countries: [],
        grade: '',
        scale: 'percent',
        ielts: null,
        budget: '',
        currency: lang === 'ar' ? 'SAR' : 'USD',
      },
  );
  const [levelError, setLevelError] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const search = useMutation({
    mutationFn: fetchMatches,
    onSuccess: (result, input) => {
      lastSearch = { form, result };
      // على الشاشة الضيقة النتائج تحت النموذج: ننقل العرض إليها
      if (!window.matchMedia?.('(min-width: 62em)').matches) {
        requestAnimationFrame(() =>
          resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        );
      }
      // وصفي فقط: لا معدل ولا ميزانية في القياس
      track('match_submit', {
        level: input.level,
        countries: input.countries.length,
        results: result.data.length,
      });
    },
  });
  const result = search.data ?? lastSearch?.result;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input = toInput(form);
    setLevelError(!input);
    if (input) search.mutate(input);
  };

  const opt = (value: string, label: string) => ({ value, label });
  const hasBudget = typeof form.budget === 'number' && form.budget > 0;
  const groups = FITS.map((fit) => ({
    fit,
    rows: (result?.data ?? []).filter((r) => r.match.fit === fit),
  })).filter((g) => g.rows.length > 0);

  const formCard = (
    <Card withBorder radius="md" padding="lg" component="section" aria-labelledby="match-form">
      <form onSubmit={submit} noValidate>
        <Stack gap="md">
          <Title order={2} fz="lg" id="match-form">
            {t('site.match.formTitle')}
          </Title>
          <Select
            label={t('site.match.level')}
            placeholder={t('site.match.pick')}
            data={PROGRAM_LEVELS.map((l) => opt(l, t(`catalog.levels.${l}`)))}
            value={form.level}
            onChange={(v) => {
              set('level', v as ProgramLevel | null);
              if (v) setLevelError(false);
            }}
            error={levelError ? t('site.match.levelRequired') : undefined}
            required
          />
          <MultiSelect
            label={t('site.match.fields')}
            description={t('site.match.fieldsHint')}
            placeholder={form.fields.length ? undefined : t('site.programs.any')}
            data={STUDY_FIELDS.map((f) => opt(f, t(`catalog.fields.${f}`)))}
            value={form.fields}
            onChange={(v) => set('fields', v as StudyField[])}
            maxValues={3}
            searchable
            clearable
            nothingFoundMessage={t('site.programs.nothingFound')}
          />
          <Checkbox.Group
            label={t('site.match.countries')}
            description={t('site.match.countriesHint')}
            value={form.countries}
            onChange={(v) => set('countries', v)}
          >
            <Group gap="md" mt={6}>
              {(countries.data ?? []).map((c) => (
                <Checkbox key={c.code} value={c.code} label={loc(lang, c.nameAr, c.nameEn)} />
              ))}
            </Group>
          </Checkbox.Group>
          <Group grow align="flex-start" gap="sm">
            <NumberInput
              label={t('site.match.grade')}
              description={t('site.match.gradeHint')}
              value={form.grade}
              onChange={(v) => set('grade', v)}
              min={0}
              max={GRADE_MAX[form.scale]}
              step={form.scale === 'percent' ? 1 : 0.1}
              decimalScale={form.scale === 'percent' ? 1 : 2}
              allowNegative={false}
              clampBehavior="strict"
              dir="ltr"
            />
            <Select
              label={t('site.match.scale')}
              data={GRADE_SCALES.map((s) => opt(s, t(`site.match.scales.${s}`)))}
              value={form.scale}
              onChange={(v) => {
                const scale = (v as GradeScale) ?? 'percent';
                setForm((f) => ({
                  ...f,
                  scale,
                  grade: typeof f.grade === 'number' && f.grade > GRADE_MAX[scale] ? '' : f.grade,
                }));
              }}
              allowDeselect={false}
            />
          </Group>
          <Select
            label={t('site.match.ielts')}
            placeholder={t('site.match.ieltsSkip')}
            data={[opt('none', t('site.match.ieltsNone')), ...IELTS.map((s) => opt(s, s))]}
            value={form.ielts}
            onChange={(v) => set('ielts', v)}
            clearable
          />
          <Group grow align="flex-start" gap="sm">
            <NumberInput
              label={t('site.match.budget')}
              description={t('site.match.budgetHint')}
              value={form.budget}
              onChange={(v) => set('budget', v)}
              min={0}
              max={100_000_000}
              step={5000}
              thousandSeparator=","
              allowDecimal={false}
              allowNegative={false}
              dir="ltr"
            />
            <Select
              label={t('site.match.currency')}
              data={BUDGET_CURRENCIES.map((c) => opt(c, `${c} · ${t(`site.currencies.${c}`)}`))}
              value={form.currency}
              onChange={(v) => set('currency', (v as BudgetCurrency) ?? 'USD')}
              allowDeselect={false}
              searchable
            />
          </Group>
          <Button
            type="submit"
            color="gold.4"
            size="md"
            leftSection={<IconSparkles size={18} aria-hidden />}
            loading={search.isPending}
          >
            {t('site.match.submit')}
          </Button>
          <Text size="xs" c="dimmed">
            {t('site.match.privacy')}
          </Text>
        </Stack>
      </form>
    </Card>
  );

  return (
    <>
      <PageHeader title={meta.title} description={meta.description} />
      <Container size="lg" py="xl">
        <Grid gap="xl">
          <Grid.Col span={{ base: 12, md: 5, lg: 4 }}>
            <Box pos={{ md: 'sticky' }} top={80}>
              {formCard}
            </Box>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 7, lg: 8 }}>
            <Stack
              gap="lg"
              aria-live="polite"
              aria-busy={search.isPending}
              ref={resultsRef}
              style={{ scrollMarginTop: 80 }}
            >
              {search.isError && (
                <Alert color="red" role="alert">
                  {errorText(t, search.error)}
                </Alert>
              )}
              {search.isPending ? (
                <SimpleGrid cols={{ base: 1, lg: 2 }}>
                  {[1, 2, 3, 4].map((i) => (
                    <Skeleton key={i} h={260} radius="md" />
                  ))}
                </SimpleGrid>
              ) : !result ? (
                <Stack gap="sm" py="md">
                  <Title order={2} fz="lg">
                    {t('site.match.howTitle')}
                  </Title>
                  <List spacing="xs">
                    <List.Item>{t('site.match.how1')}</List.Item>
                    <List.Item>{t('site.match.how2')}</List.Item>
                    <List.Item>{t('site.match.how3')}</List.Item>
                  </List>
                  <Text size="sm" c="dimmed">
                    {t('site.match.costsHint')}{' '}
                    <Anchor
                      underline="always"
                      renderRoot={(props) => <Link {...props} to="/{-$lang}/costs" params={lp} />}
                    >
                      {t('site.match.costsLink')}
                    </Anchor>
                  </Text>
                </Stack>
              ) : result.data.length === 0 ? (
                <Stack align="center" py="xl" gap="sm">
                  <Text ta="center">{t('site.match.empty')}</Text>
                  <Button
                    variant="filled"
                    renderRoot={(props) => (
                      <Link {...props} to="/{-$lang}/consultation" params={lp} />
                    )}
                  >
                    {t('site.match.consult')}
                  </Button>
                </Stack>
              ) : (
                <>
                  <Text>{t('site.match.found', { count: result.data.length })}</Text>
                  {groups.map((g) => (
                    <Stack
                      key={g.fit}
                      gap="sm"
                      component="section"
                      aria-labelledby={`fit-${g.fit}`}
                    >
                      <div>
                        <Title order={2} fz="lg" id={`fit-${g.fit}`}>
                          {t(`site.match.fits.${g.fit}`)}
                        </Title>
                        <Text size="sm" c="dimmed">
                          {t(`site.match.fitsHint.${g.fit}`)}
                        </Text>
                      </div>
                      <SimpleGrid cols={{ base: 1, lg: 2 }}>
                        {g.rows.map((r) => (
                          <ProgramCard
                            key={r.id}
                            p={r}
                            headingLevel={3}
                            extra={<Reasons r={r} hasBudget={hasBudget} />}
                          />
                        ))}
                      </SimpleGrid>
                    </Stack>
                  ))}
                  <Card withBorder radius="md" padding="lg">
                    <Stack gap="xs">
                      <Text fw={700}>{t('site.match.nextTitle')}</Text>
                      <Text size="sm">{t('site.match.nextBody')}</Text>
                      <Group gap="sm">
                        <Button
                          renderRoot={(props) => (
                            <Link {...props} to="/{-$lang}/consultation" params={lp} />
                          )}
                        >
                          {t('site.match.consult')}
                        </Button>
                        <Button
                          variant="default"
                          renderRoot={(props) => (
                            <Link {...props} to="/{-$lang}/costs" params={lp} />
                          )}
                        >
                          {t('site.match.costsLink')}
                        </Button>
                      </Group>
                    </Stack>
                  </Card>
                  <Text size="xs" c="dimmed">
                    {t('site.match.disclaimer', {
                      date: new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-GB', {
                        dateStyle: 'long',
                        timeZone: 'UTC',
                      }).format(new Date(`${result.meta.fxDate}T00:00:00Z`)),
                    })}
                  </Text>
                </>
              )}
            </Stack>
          </Grid.Col>
        </Grid>
      </Container>
    </>
  );
};
