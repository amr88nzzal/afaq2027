import {
  ActionIcon,
  Anchor,
  Button,
  Container,
  CopyButton,
  Group,
  Skeleton,
  Stack,
  Table,
  Text,
  Tooltip,
} from '@mantine/core';
import { IconCheck, IconLink, IconTrash } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { PAGE_META, publicPath, type PublicProgramRow } from '@afaq/shared';
import { track } from '../../analytics';
import { countryName } from '../../features/applications/format';
import { loc, monthName, money } from '../../pages/admin/catalog/format';
import { useProgramsByIds } from '../api';
import { PageHeader } from '../components';
import { usePageMeta } from '../head';
import { useLang, useLangParam } from '../lang';
import { parseIds, shortlist, useShortlist } from './shortlist';

type Row = { key: string; label: string; cell: (p: PublicProgramRow) => string };

/**
 * القائمة المختصرة والمقارنة جنباً إلى جنب. المصدر: قائمة المتصفح، أو رابط مشارَك ?ids=
 * (يُعرض كما هو مع زر لحفظه في قائمتي).
 */
export const ShortlistPage = ({ ids: sharedRaw }: { ids?: string }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const meta = PAGE_META.shortlist[lang];
  usePageMeta(meta.title, meta.description);
  const mine = useShortlist();
  const shared = useMemo(() => parseIds(sharedRaw), [sharedRaw]);
  const viewingShared = shared.length > 0;
  const ids = viewingShared ? shared : mine;
  const q = useProgramsByIds(ids);
  const programs = ids.length ? (q.data ?? []) : [];

  useEffect(() => {
    if (programs.length > 1) track('compare_view', { count: programs.length });
  }, [programs.length]);

  const dash = '—';
  const rows: Row[] = [
    {
      key: 'uni',
      label: t('site.programs.university'),
      cell: (p) => loc(lang, p.university.nameAr, p.university.nameEn),
    },
    {
      key: 'country',
      label: t('site.directory.country'),
      cell: (p) => countryName(lang, p.university.countryCode),
    },
    { key: 'level', label: t('site.programs.level'), cell: (p) => t(`catalog.levels.${p.level}`) },
    { key: 'field', label: t('site.programs.field'), cell: (p) => t(`catalog.fields.${p.field}`) },
    { key: 'mode', label: t('site.programs.mode'), cell: (p) => t(`catalog.modes.${p.studyMode}`) },
    {
      key: 'duration',
      label: t('site.university.duration'),
      cell: (p) =>
        p.durationMonths ? t('site.university.months', { count: p.durationMonths }) : dash,
    },
    {
      key: 'fee',
      label: t('site.university.fee'),
      cell: (p) =>
        p.tuitionFee != null && p.currency ? money(lang, p.tuitionFee, p.currency) : dash,
    },
    {
      key: 'ielts',
      label: t('site.university.ielts'),
      cell: (p) => (p.ieltsOverall != null ? String(p.ieltsOverall) : dash),
    },
    {
      key: 'intakes',
      label: t('site.university.intakes'),
      cell: (p) => (p.intakes.length ? p.intakes.map((m) => monthName(lang, m)).join('، ') : dash),
    },
    {
      key: 'ranking',
      label: t('site.programs.ranking'),
      cell: (p) => (p.university.worldRanking ? String(p.university.worldRanking) : dash),
    },
  ];
  const shareUrl = `${window.location.origin}${publicPath({ name: 'shortlist' }, lang)}?ids=${ids.join(',')}`;

  return (
    <>
      <PageHeader title={meta.title} description={meta.description} />
      <Container size="lg" py="xl">
        {ids.length === 0 ? (
          <Stack align="center" py="xl" gap="sm">
            <Text c="dimmed" ta="center">
              {t('site.programs.shortlistEmpty')}
            </Text>
            <Button renderRoot={(props) => <Link {...props} to="/{-$lang}/programs" params={lp} />}>
              {t('site.programs.browse')}
            </Button>
          </Stack>
        ) : q.isPending ? (
          <Skeleton h={320} />
        ) : (
          <Stack>
            <Group justify="space-between">
              <Text size="sm" c="dimmed" aria-live="polite">
                {viewingShared
                  ? t('site.programs.sharedList')
                  : t('site.programs.compareCount', { count: programs.length })}
              </Text>
              <Group gap="xs">
                {viewingShared ? (
                  <Button variant="light" onClick={() => shortlist.merge(shared)}>
                    {t('site.programs.saveShared')}
                  </Button>
                ) : (
                  <CopyButton value={shareUrl}>
                    {({ copied, copy }) => (
                      <Button
                        variant="default"
                        leftSection={
                          copied ? (
                            <IconCheck size={16} aria-hidden />
                          ) : (
                            <IconLink size={16} aria-hidden />
                          )
                        }
                        onClick={copy}
                      >
                        {copied ? t('site.programs.copied') : t('site.programs.share')}
                      </Button>
                    )}
                  </CopyButton>
                )}
                <Button
                  variant="subtle"
                  renderRoot={(props) => <Link {...props} to="/{-$lang}/programs" params={lp} />}
                >
                  {t('site.programs.addMore')}
                </Button>
              </Group>
            </Group>
            <Table.ScrollContainer minWidth={programs.length * 220 + 140}>
              <Table
                className="compare-table"
                withColumnBorders
                verticalSpacing="sm"
                layout="fixed"
              >
                <Table.Caption>{t('site.programs.compareCaption')}</Table.Caption>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Td aria-hidden />
                    {programs.map((p) => {
                      const name = loc(lang, p.nameAr, p.nameEn);
                      return (
                        <Table.Th key={p.id} scope="col">
                          <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
                            <Anchor
                              renderRoot={(props) => (
                                <Link
                                  {...props}
                                  to="/{-$lang}/universities/$slug/programs/$program"
                                  params={{ ...lp, slug: p.university.slug, program: p.slug }}
                                />
                              )}
                              fw={700}
                            >
                              {name}
                            </Anchor>
                            {!viewingShared && (
                              <Tooltip label={t('site.programs.remove')}>
                                <ActionIcon
                                  variant="subtle"
                                  color="red"
                                  aria-label={t('site.programs.removeName', { name })}
                                  onClick={() => shortlist.remove(p.id)}
                                >
                                  <IconTrash size={16} aria-hidden />
                                </ActionIcon>
                              </Tooltip>
                            )}
                          </Group>
                        </Table.Th>
                      );
                    })}
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {rows.map((r) => (
                    <Table.Tr key={r.key}>
                      <Table.Th scope="row">{r.label}</Table.Th>
                      {programs.map((p) => (
                        <Table.Td key={p.id}>{r.cell(p)}</Table.Td>
                      ))}
                    </Table.Tr>
                  ))}
                  <Table.Tr>
                    <Table.Th scope="row">{t('site.programs.next')}</Table.Th>
                    {programs.map((p) => (
                      <Table.Td key={p.id}>
                        <Button
                          size="xs"
                          onClick={() => track('apply_click', { level: p.level, from: 'compare' })}
                          renderRoot={(props) => (
                            <Link
                              {...props}
                              to="/portal/applications/new"
                              search={{ program: p.id, university: p.university.slug }}
                            />
                          )}
                          aria-label={t('site.programs.applyFor', {
                            name: loc(lang, p.nameAr, p.nameEn),
                          })}
                        >
                          {t('site.university.apply')}
                        </Button>
                      </Table.Td>
                    ))}
                  </Table.Tr>
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
            {ids.length > programs.length && (
              <Text size="sm" c="dimmed">
                {t('site.programs.unavailable')}
              </Text>
            )}
          </Stack>
        )}
      </Container>
    </>
  );
};
