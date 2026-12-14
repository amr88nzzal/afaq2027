import {
  Alert,
  Anchor,
  Box,
  Button,
  Card,
  Container,
  Grid,
  Group,
  List,
  NumberInput,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconExternalLink, IconSparkles } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BUDGET_CURRENCIES,
  COST_COUNTRIES,
  COUNTRY_COSTS,
  convert,
  effectiveFx,
  estimateCosts,
  isCostCountry,
  isLondon,
  PAGE_META,
  type BudgetCurrency,
  type CostCountry,
} from '@afaq/shared';
import { track } from '../../analytics';
import { countryName } from '../../features/applications/format';
import { loc, money } from '../../pages/admin/catalog/format';
import { useProgramsByIds, usePublicSite } from '../api';
import { PageHeader } from '../components';
import { usePageMeta } from '../head';
import { useLang, useLangParam } from '../lang';

const dateText = (lang: string, iso: string) =>
  new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));

/**
 * حاسبة تكاليف الدراسة والمعيشة: الرسوم من التخصص (أو يدوياً) والمعيشة والتأشيرة من الأرقام
 * الرسمية المؤرخة في packages/shared/src/conversion.ts. كل الحساب في المتصفح ولا يُرسل شيء.
 */
export const CostsPage = ({ programId }: { programId?: string }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const meta = PAGE_META.costs[lang];
  usePageMeta(meta.title, meta.description);
  const site = usePublicSite();
  const fx = effectiveFx(site.data?.settings.conversion);
  const linked = useProgramsByIds(programId ? [programId] : []);
  const program = programId ? linked.data?.[0] : undefined;

  const [country, setCountry] = useState<CostCountry>('GB');
  const [london, setLondon] = useState(false);
  const [tuition, setTuition] = useState<number | string>(20000);
  const [months, setMonths] = useState<number | string>(12);
  const [display, setDisplay] = useState<BudgetCurrency>(lang === 'ar' ? 'SAR' : 'USD');

  // تعبئة من التخصص مرة واحدة حين يصل
  const filled = useRef<string | null>(null);
  useEffect(() => {
    if (!program || filled.current === program.id) return;
    filled.current = program.id;
    const code = program.university.countryCode;
    if (isCostCountry(code)) setCountry(code);
    setLondon(isLondon(program.university.cityEn));
    if (
      program.tuitionFee != null &&
      program.currency === COUNTRY_COSTS[code as CostCountry]?.currency
    )
      setTuition(program.tuitionFee);
    if (program.durationMonths) setMonths(program.durationMonths);
  }, [program]);

  const costs = COUNTRY_COSTS[country];
  const fee = typeof tuition === 'number' ? tuition : 0;
  const duration = typeof months === 'number' && months > 0 ? months : 12;
  const est = useMemo(
    () =>
      estimateCosts({
        country,
        london: country === 'GB' && london,
        tuitionPerYear: fee,
        durationMonths: duration,
        online: program?.studyMode === 'online',
      }),
    [country, london, fee, duration, program?.studyMode],
  );

  // حدث واحد لكل دولة/مدة بعد توقف الكتابة (بلا مبالغ)
  const [settled] = useDebouncedValue(`${country}:${duration}`, 1500);
  const lastTracked = useRef<string | null>(null);
  useEffect(() => {
    if (lastTracked.current === null) {
      lastTracked.current = settled;
      return;
    }
    if (lastTracked.current === settled) return;
    lastTracked.current = settled;
    track('cost_calculate', { country, months: duration, program: !!program });
  }, [settled, country, duration, program]);

  const local = (n: number) => money(lang, n, est.currency);
  const approx = (n: number) =>
    est.currency === display
      ? ''
      : t('site.costs.approx', {
          amount: money(lang, Math.round(convert(n, est.currency, display, fx.perUsd)), display),
        });

  const rows: { label: string; hint?: string; value: number | null; strong?: boolean }[] = [
    {
      label: t('site.costs.rows.tuition'),
      hint: t('site.costs.rows.tuitionHint', { amount: local(fee), count: duration }),
      value: est.tuitionTotal,
    },
    {
      label: t('site.costs.rows.living'),
      hint: t('site.costs.rows.livingHint', { amount: local(est.livingMonthly), count: duration }),
      value: est.livingTotal,
    },
    {
      label: t(costs.visaFeeFrom ? 'site.costs.rows.visaFrom' : 'site.costs.rows.visa'),
      value: est.visaFee,
    },
    {
      label: t(`site.costs.rows.health.${country}`),
      hint:
        est.healthTotal === null
          ? t('site.costs.rows.healthUnknown')
          : t('site.costs.rows.healthHint', { amount: local(costs.healthPerYear ?? 0) }),
      value: est.healthTotal,
    },
    { label: t('site.costs.rows.total'), value: est.total, strong: true },
  ];

  const countryOptions = COST_COUNTRIES.map((c) => ({ value: c, label: countryName(lang, c) }));

  return (
    <>
      <PageHeader title={meta.title} description={meta.description} />
      <Container size="lg" py="xl">
        <Grid gap="xl">
          <Grid.Col span={{ base: 12, md: 5, lg: 4 }}>
            <Card
              withBorder
              radius="md"
              padding="lg"
              component="section"
              aria-labelledby="cost-form"
            >
              <Stack gap="md">
                <Title order={2} fz="lg" id="cost-form">
                  {t('site.costs.formTitle')}
                </Title>
                {program && (
                  <Alert color="teal" variant="light">
                    {t('site.costs.forProgramNote', {
                      program: loc(lang, program.nameAr, program.nameEn),
                      university: loc(lang, program.university.nameAr, program.university.nameEn),
                    })}
                  </Alert>
                )}
                <Select
                  label={t('site.costs.country')}
                  data={countryOptions}
                  value={country}
                  onChange={(v) => v && isCostCountry(v) && setCountry(v)}
                  allowDeselect={false}
                />
                {country === 'GB' && (
                  <Switch
                    label={t('site.costs.london')}
                    description={t('site.costs.londonHint')}
                    checked={london}
                    onChange={(e) => setLondon(e.currentTarget.checked)}
                  />
                )}
                <NumberInput
                  label={t('site.costs.tuition')}
                  description={t('site.costs.tuitionHint')}
                  value={tuition}
                  onChange={setTuition}
                  min={0}
                  max={1_000_000}
                  step={1000}
                  thousandSeparator=","
                  allowDecimal={false}
                  allowNegative={false}
                  suffix={` ${costs.currency}`}
                  dir="ltr"
                />
                <NumberInput
                  label={t('site.costs.months')}
                  description={t('site.costs.monthsHint')}
                  value={months}
                  onChange={setMonths}
                  min={1}
                  max={120}
                  allowDecimal={false}
                  allowNegative={false}
                  clampBehavior="strict"
                  dir="ltr"
                />
                <Select
                  label={t('site.costs.display')}
                  data={BUDGET_CURRENCIES.map((c) => ({
                    value: c,
                    label: `${c} · ${t(`site.currencies.${c}`)}`,
                  }))}
                  value={display}
                  onChange={(v) => v && setDisplay(v as BudgetCurrency)}
                  allowDeselect={false}
                  searchable
                />
              </Stack>
            </Card>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 7, lg: 8 }}>
            <Stack gap="lg">
              <Box component="section" aria-labelledby="cost-result">
                <Title order={2} fz="lg" id="cost-result" mb="sm">
                  {t('site.costs.resultTitle', { country: countryName(lang, country) })}
                </Title>
                <Table.ScrollContainer minWidth={420}>
                  <Table verticalSpacing="sm" aria-live="polite">
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>{t('site.costs.item')}</Table.Th>
                        <Table.Th ta="end">{t('site.costs.amount')}</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {rows.map((r) => (
                        <Table.Tr key={r.label}>
                          <Table.Td>
                            <Text fw={r.strong ? 700 : 500}>{r.label}</Text>
                            {r.hint && (
                              <Text size="xs" c="dimmed">
                                {r.hint}
                              </Text>
                            )}
                          </Table.Td>
                          <Table.Td ta="end">
                            {r.value === null ? (
                              <Text size="sm" c="dimmed">
                                {t('site.costs.variable')}
                              </Text>
                            ) : (
                              <>
                                <Text
                                  fw={r.strong ? 700 : 500}
                                  dir="ltr"
                                  component="span"
                                  display="block"
                                >
                                  {local(r.value)}
                                </Text>
                                {approx(r.value) && (
                                  <Text size="xs" c="dimmed">
                                    {approx(r.value)}
                                  </Text>
                                )}
                              </>
                            )}
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
              </Box>

              <Grid gap="md">
                <Grid.Col span={{ base: 12, sm: 6 }}>
                  <Card withBorder radius="md" padding="md" h="100%">
                    <Text size="sm" c="dimmed">
                      {t('site.costs.firstYear')}
                    </Text>
                    <Text fw={700} fz="xl" dir="ltr" ta="start">
                      {local(est.firstYear)}
                    </Text>
                    {approx(est.firstYear) && (
                      <Text size="xs" c="dimmed">
                        {approx(est.firstYear)}
                      </Text>
                    )}
                  </Card>
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 6 }}>
                  <Card withBorder radius="md" padding="md" h="100%">
                    <Text size="sm" c="dimmed">
                      {t('site.costs.proof')}
                    </Text>
                    <Text fw={700} fz="xl" dir="ltr" ta="start">
                      {local(est.proofOfFunds)}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {t(`site.costs.proofHint.${country}`, { months: costs.proofMonthsMax })}
                    </Text>
                  </Card>
                </Grid.Col>
              </Grid>

              <Group gap="sm">
                <Button
                  color="gold.4"
                  size="md"
                  leftSection={<IconSparkles size={18} aria-hidden />}
                  renderRoot={(props) => <Link {...props} to="/{-$lang}/match" params={lp} />}
                >
                  {t('site.costs.toMatch')}
                </Button>
                <Button
                  variant="default"
                  size="md"
                  renderRoot={(props) => (
                    <Link {...props} to="/{-$lang}/consultation" params={lp} />
                  )}
                >
                  {t('site.match.consult')}
                </Button>
              </Group>

              <Box component="section" aria-labelledby="cost-sources">
                <Title order={2} fz="md" id="cost-sources" mb={6}>
                  {t('site.costs.sourcesTitle')}
                </Title>
                <List size="sm" spacing={6}>
                  {costs.sources.map((s) => (
                    <List.Item key={s.url}>
                      <Anchor
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        underline="always"
                      >
                        {lang === 'ar' ? s.labelAr : s.labelEn}
                        <IconExternalLink
                          size={14}
                          aria-label={t('site.costs.newTab')}
                          style={{ marginInlineStart: 4, verticalAlign: 'middle' }}
                        />
                      </Anchor>
                      <Text span size="xs" c="dimmed">
                        {' '}
                        {t('site.costs.checkedOn', { date: dateText(lang, s.checkedOn) })}
                      </Text>
                    </List.Item>
                  ))}
                </List>
                <Text size="xs" c="dimmed" mt="sm">
                  {t('site.costs.disclaimer', { date: dateText(lang, fx.date) })}
                </Text>
              </Box>
            </Stack>
          </Grid.Col>
        </Grid>
      </Container>
    </>
  );
};
