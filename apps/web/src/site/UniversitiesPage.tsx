import {
  Center,
  Container,
  Group,
  Pagination,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useDebouncedCallback } from '@mantine/hooks';
import { IconSearch } from '@tabler/icons-react';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PAGE_META, type DirectorySearch } from '@afaq/shared';
import { loc } from '../pages/admin/catalog/format';
import { useCountries, useUniversities } from './api';
import { PageHeader, UniversityCard } from './components';
import { usePageMeta } from './head';
import { useLang, useLangParam } from './lang';

const PAGE_SIZE = 24;

/** دليل الجامعات: البحث والدولة والصفحة في الرابط فتُشارك النتيجة وتُحفظ عند الرجوع */
export const UniversitiesPage = ({ search }: { search: DirectorySearch }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const navigate = useNavigate();
  const meta = PAGE_META.universities[lang];
  usePageMeta(meta.title, meta.description);
  const [text, setText] = useState(search.q ?? '');
  const countries = useCountries();
  const page = search.page ?? 1;
  const unis = useUniversities({
    search: search.q,
    country: search.country,
    page,
    pageSize: PAGE_SIZE,
  });

  const go = (next: DirectorySearch) =>
    void navigate({
      to: '/{-$lang}/universities',
      params: lp,
      search: { ...search, page: undefined, ...next },
      replace: true,
    });
  const debouncedSearch = useDebouncedCallback(
    (q: string) => go({ q: q.trim() || undefined }),
    350,
  );
  const total = unis.data?.meta?.total ?? 0;
  const pages = Math.ceil(total / PAGE_SIZE);

  return (
    <>
      <PageHeader
        title={meta.title}
        description={meta.description}
        banner="/images/section-universities.webp"
      />
      <Container size="lg" py="xl">
        <Stack>
          <Group align="flex-end" grow preventGrowOverflow={false}>
            <TextInput
              label={t('site.directory.search')}
              placeholder={t('site.directory.searchPlaceholder')}
              leftSection={<IconSearch size={16} aria-hidden />}
              value={text}
              onChange={(e) => {
                setText(e.currentTarget.value);
                debouncedSearch(e.currentTarget.value);
              }}
              type="search"
              maxLength={100}
            />
            <Select
              label={t('site.directory.country')}
              placeholder={t('site.directory.allCountries')}
              data={(countries.data ?? []).map((c) => ({
                value: c.code,
                label: loc(lang, c.nameAr, c.nameEn),
              }))}
              value={search.country ?? null}
              onChange={(v) => go({ country: v ?? undefined })}
              clearable
              maw={{ sm: 260 }}
            />
          </Group>
          <Text size="sm" c="dimmed" aria-live="polite">
            {unis.isSuccess && t('site.directory.results', { count: total })}
          </Text>
          {unis.isPending ? (
            <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <Skeleton key={i} h={140} radius="md" />
              ))}
            </SimpleGrid>
          ) : unis.data?.data.length ? (
            <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
              {unis.data.data.map((u) => (
                <UniversityCard key={u.slug} uni={u} />
              ))}
            </SimpleGrid>
          ) : (
            <Text c="dimmed" ta="center" py="xl">
              {t('site.directory.empty')}
            </Text>
          )}
          {pages > 1 && (
            <Center>
              <Pagination
                total={pages}
                value={page}
                onChange={(p) => go({ ...search, page: p })}
                getControlProps={(control) => ({
                  'aria-label': t(`site.pagination.${control}`),
                })}
                getItemProps={(p) => ({ 'aria-label': t('site.pagination.page', { page: p }) })}
              />
            </Center>
          )}
        </Stack>
      </Container>
    </>
  );
};
