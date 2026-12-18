import {
  Anchor,
  Badge,
  Box,
  Button,
  Center,
  Container,
  Drawer,
  Grid,
  Group,
  NumberInput,
  Pagination,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedCallback, useDisclosure, useMediaQuery } from '@mantine/hooks';
import { IconAdjustmentsHorizontal, IconBookmarks, IconSearch, IconX } from '@tabler/icons-react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PAGE_META,
  PROGRAM_LEVELS,
  PROGRAM_SORTS,
  STUDY_FIELDS,
  STUDY_MODES,
  type ProgramSearch,
} from '@afaq/shared';
import { track } from '../../analytics';
import { loc, monthName, MONTHS } from '../../pages/admin/catalog/format';
import { PROGRAMS_PAGE_SIZE, useCountries, usePrograms, useUniversities } from '../api';
import { PageHeader } from '../components';
import { usePageMeta } from '../head';
import { useLang, useLangParam } from '../lang';
import { ProgramCard } from './ProgramCard';
import { useShortlist } from './shortlist';

const IELTS = Array.from({ length: 11 }, (_, i) => String(4 + i * 0.5));
/** الفلاتر التي تُعدّ في شارة «الفلاتر» (البحث النصي والترتيب ليسا فلاتر) */
const FILTER_KEYS = [
  'country',
  'university',
  'level',
  'field',
  'mode',
  'intake',
  'maxFee',
  'ielts',
] as const;

type Go = (next: Partial<ProgramSearch>) => void;

const Filters = ({ search, go }: { search: ProgramSearch; go: Go }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const countries = useCountries();
  const unis = useUniversities({ country: search.country, pageSize: 100 });
  const currency = countries.data?.find((c) => c.code === search.country)?.currency;
  const [fee, setFee] = useState<number | string>(search.maxFee ?? '');
  const debouncedFee = useDebouncedCallback((v: number | string) => {
    go({ maxFee: typeof v === 'number' && v > 0 ? v : undefined });
  }, 500);
  useEffect(() => setFee(search.maxFee ?? ''), [search.maxFee]);
  const opt = (v: string, label: string) => ({ value: v, label });

  return (
    <Stack gap="sm">
      <Select
        label={t('site.directory.country')}
        placeholder={t('site.directory.allCountries')}
        data={(countries.data ?? []).map((c) => opt(c.code, loc(lang, c.nameAr, c.nameEn)))}
        value={search.country ?? null}
        // تغيير الدولة يُسقط الجامعة وحد الرسوم (عملة أخرى)
        onChange={(v) => go({ country: v ?? undefined, university: undefined, maxFee: undefined })}
        clearable
      />
      <Select
        label={t('site.programs.university')}
        placeholder={t('site.programs.allUniversities')}
        data={(unis.data?.data ?? []).map((u) => opt(u.slug, loc(lang, u.nameAr, u.nameEn)))}
        value={search.university ?? null}
        onChange={(v) => go({ university: v ?? undefined })}
        searchable
        clearable
        nothingFoundMessage={t('site.programs.nothingFound')}
      />
      <Select
        label={t('site.programs.level')}
        placeholder={t('site.programs.any')}
        data={PROGRAM_LEVELS.map((l) => opt(l, t(`catalog.levels.${l}`)))}
        value={search.level ?? null}
        onChange={(v) => go({ level: (v as ProgramSearch['level']) ?? undefined })}
        clearable
      />
      <Select
        label={t('site.programs.field')}
        placeholder={t('site.programs.any')}
        data={STUDY_FIELDS.map((f) => opt(f, t(`catalog.fields.${f}`)))}
        value={search.field ?? null}
        onChange={(v) => go({ field: (v as ProgramSearch['field']) ?? undefined })}
        searchable
        clearable
        nothingFoundMessage={t('site.programs.nothingFound')}
      />
      <Select
        label={t('site.programs.intake')}
        placeholder={t('site.programs.any')}
        data={MONTHS.map((m) => opt(String(m), monthName(lang, m)))}
        value={search.intake ? String(search.intake) : null}
        onChange={(v) => go({ intake: v ? Number(v) : undefined })}
        clearable
      />
      <NumberInput
        label={t('site.programs.maxFee')}
        description={
          currency
            ? t('site.programs.maxFeeHint', { currency })
            : t('site.programs.maxFeeNeedsCountry')
        }
        disabled={!currency}
        value={fee}
        onChange={(v) => {
          setFee(v);
          debouncedFee(v);
        }}
        min={0}
        max={1_000_000}
        step={1000}
        thousandSeparator=","
        allowDecimal={false}
        allowNegative={false}
        suffix={currency ? ` ${currency}` : undefined}
        dir="ltr"
      />
      <Select
        label={t('site.programs.ielts')}
        description={t('site.programs.ieltsHint')}
        placeholder={t('site.programs.any')}
        data={IELTS}
        value={search.ielts ? String(search.ielts) : null}
        onChange={(v) => go({ ielts: v ? Number(v) : undefined })}
        clearable
      />
      <Select
        label={t('site.programs.mode')}
        placeholder={t('site.programs.any')}
        data={STUDY_MODES.map((m) => opt(m, t(`catalog.modes.${m}`)))}
        value={search.mode ?? null}
        onChange={(v) => go({ mode: (v as ProgramSearch['mode']) ?? undefined })}
        clearable
      />
    </Stack>
  );
};

/** بحث التخصصات العام: الفلاتر كلها في الرابط فتُشارك النتيجة وتُحفظ عند الرجوع */
export const ProgramsPage = ({ search }: { search: ProgramSearch }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const navigate = useNavigate();
  const meta = PAGE_META.programs[lang];
  usePageMeta(meta.title, meta.description);
  const wide = useMediaQuery('(min-width: 62em)');
  const [drawer, drawerCtl] = useDisclosure(false);
  const [text, setText] = useState(search.q ?? '');
  const countries = useCountries();
  const currency = countries.data?.find((c) => c.code === search.country)?.currency;
  const programs = usePrograms(search, currency);
  const saved = useShortlist();
  const page = search.page ?? 1;
  const total = programs.data?.meta?.total ?? 0;
  const pages = Math.ceil(total / PROGRAMS_PAGE_SIZE);
  const active = FILTER_KEYS.filter((k) => search[k] !== undefined).length;

  const go: Go = (next) =>
    void navigate({
      to: '/{-$lang}/programs',
      params: lp,
      search: { ...search, page: undefined, ...next },
      replace: true,
    });
  const debouncedSearch = useDebouncedCallback(
    (q: string) => go({ q: q.trim() || undefined }),
    350,
  );

  // حدث بحث واحد لكل مجموعة فلاتر (بلا النص الحر: قد يكتب الزائر فيه اسمه أو بريده)
  const filtersKey = FILTER_KEYS.map((k) => `${k}=${search[k] ?? ''}`).join('&');
  const lastTracked = useRef<string | null>(null);
  useEffect(() => {
    if (active === 0 || lastTracked.current === filtersKey) return;
    lastTracked.current = filtersKey;
    const data: Record<string, string | number> = { filters: active };
    for (const k of ['country', 'level', 'field'] as const) if (search[k]) data[k] = search[k]!;
    track('program_search', data);
  }, [filtersKey, active, search]);

  const clearAll = () =>
    go(Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])) as Partial<ProgramSearch>);

  const filterPanel = <Filters search={search} go={go} />;

  return (
    <>
      <PageHeader
        title={meta.title}
        description={meta.description}
        banner="/images/section-universities.webp"
      />
      <Container size="lg" py="xl">
        <Grid gap="xl">
          {wide && (
            <Grid.Col span={{ base: 12, md: 3 }}>
              <Box component="section" aria-labelledby="filters-title" pos="sticky" top={80}>
                <Group justify="space-between" mb="sm">
                  <Title order={2} fz="lg" id="filters-title">
                    {t('site.programs.filters')}
                  </Title>
                  {active > 0 && (
                    <Button variant="subtle" size="compact-sm" onClick={clearAll}>
                      {t('site.programs.clear')}
                    </Button>
                  )}
                </Group>
                {filterPanel}
              </Box>
            </Grid.Col>
          )}
          <Grid.Col span={{ base: 12, md: wide ? 9 : 12 }}>
            <Stack>
              <Group align="flex-end" gap="sm" wrap="wrap">
                <TextInput
                  label={t('site.directory.search')}
                  placeholder={t('site.programs.searchPlaceholder')}
                  leftSection={<IconSearch size={16} aria-hidden />}
                  value={text}
                  onChange={(e) => {
                    setText(e.currentTarget.value);
                    debouncedSearch(e.currentTarget.value);
                  }}
                  type="search"
                  maxLength={100}
                  style={{ flex: '1 1 16rem' }}
                />
                <Select
                  label={t('site.programs.sort')}
                  data={PROGRAM_SORTS.map((s) => ({
                    value: s,
                    label: t(`site.programs.sorts.${s}`),
                  }))}
                  value={search.sort ?? 'relevance'}
                  onChange={(v) =>
                    go({ sort: v && v !== 'relevance' ? (v as ProgramSearch['sort']) : undefined })
                  }
                  allowDeselect={false}
                  w={{ base: '100%', xs: 220 }}
                />
                {!wide && (
                  <Button
                    variant="default"
                    leftSection={<IconAdjustmentsHorizontal size={18} aria-hidden />}
                    rightSection={
                      active > 0 ? (
                        <Badge size="sm" circle>
                          {active}
                        </Badge>
                      ) : undefined
                    }
                    onClick={drawerCtl.open}
                    aria-haspopup="dialog"
                  >
                    {t('site.programs.filters')}
                  </Button>
                )}
              </Group>
              <Text size="sm">
                {t('site.programs.unsure')}{' '}
                <Anchor
                  underline="always"
                  renderRoot={(props) => <Link {...props} to="/{-$lang}/match" params={lp} />}
                >
                  {t('site.tools.matchTitle')}
                </Anchor>
              </Text>
              <Group justify="space-between" gap="xs">
                <Text size="sm" c="dimmed" aria-live="polite">
                  {programs.isSuccess && t('site.programs.results', { count: total })}
                </Text>
                {saved.length > 0 && (
                  <Button
                    variant="light"
                    size="compact-md"
                    leftSection={<IconBookmarks size={16} aria-hidden />}
                    renderRoot={(props) => <Link {...props} to="/{-$lang}/shortlist" params={lp} />}
                  >
                    {t('site.programs.compareCount', { count: saved.length })}
                  </Button>
                )}
              </Group>
              {programs.isPending ? (
                <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <Skeleton key={i} h={220} radius="md" />
                  ))}
                </SimpleGrid>
              ) : programs.data?.data.length ? (
                <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
                  {programs.data.data.map((p) => (
                    <ProgramCard key={p.id} p={p} />
                  ))}
                </SimpleGrid>
              ) : (
                <Stack align="center" py="xl" gap="sm">
                  <Text c="dimmed" ta="center">
                    {t('site.programs.empty')}
                  </Text>
                  {active > 0 && (
                    <Button
                      variant="default"
                      leftSection={<IconX size={16} aria-hidden />}
                      onClick={clearAll}
                    >
                      {t('site.programs.clear')}
                    </Button>
                  )}
                  <Button
                    variant="subtle"
                    renderRoot={(props) => (
                      <Link {...props} to="/{-$lang}/consultation" params={lp} />
                    )}
                  >
                    {t('site.programs.askInstead')}
                  </Button>
                </Stack>
              )}
              {pages > 1 && (
                <Center>
                  <Pagination
                    total={pages}
                    value={page}
                    onChange={(p) => go({ page: p })}
                    getControlProps={(control) => ({
                      'aria-label': t(`site.pagination.${control}`),
                    })}
                    getItemProps={(p) => ({ 'aria-label': t('site.pagination.page', { page: p }) })}
                  />
                </Center>
              )}
            </Stack>
          </Grid.Col>
        </Grid>
      </Container>
      {!wide && (
        // تركيب يدوي كي يكون رأس الدرج div لا <header> (معلَم banner مكرر في axe)
        <Drawer.Root
          opened={drawer}
          onClose={drawerCtl.close}
          position="bottom"
          size="85%"
          // فوق زر واتساب وتنبيه الكوكيز (z-index 300)
          zIndex={400}
        >
          <Drawer.Overlay />
          <Drawer.Content>
            <Drawer.Header component="div">
              <Drawer.Title>{t('site.programs.filters')}</Drawer.Title>
              <Drawer.CloseButton aria-label={t('site.programs.closeFilters')} />
            </Drawer.Header>
            <Drawer.Body>
              <Stack>
                {filterPanel}
                <Group grow>
                  <Button variant="default" onClick={clearAll} disabled={active === 0}>
                    {t('site.programs.clear')}
                  </Button>
                  <Button onClick={drawerCtl.close}>
                    {t('site.programs.showResults', { count: total })}
                  </Button>
                </Group>
              </Stack>
            </Drawer.Body>
          </Drawer.Content>
        </Drawer.Root>
      )}
    </>
  );
};
