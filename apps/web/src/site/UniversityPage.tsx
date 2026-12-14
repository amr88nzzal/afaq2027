import {
  Anchor,
  Badge,
  Button,
  Card,
  Container,
  Group,
  SegmentedControl,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconExternalLink, IconMapPin } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  clipText,
  mediaUrl,
  PROGRAM_LEVELS,
  type ProgramLevel,
  type ProgramRow,
} from '@afaq/shared';
import { track } from '../analytics';
import { ApiError } from '../api/client';
import { countryName } from '../features/applications/format';
import { loc, monthName, money } from '../pages/admin/catalog/format';
import { useUniversity } from './api';
import { PageHeader, Section, UniversityLogo } from './components';
import { usePageMeta } from './head';
import { useLang, useLangParam } from './lang';
import { SiteNotFound } from './NotFound';

type PublicProgram = Omit<ProgramRow, 'isPublished'>;

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div>
    <Text size="xs" c="dimmed">
      {label}
    </Text>
    <Text size="sm" fw={500}>
      {value}
    </Text>
  </div>
);

const ProgramCard = ({ p, slug }: { p: PublicProgram; slug: string }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const description = loc(lang, p.descriptionAr, p.descriptionEn);
  return (
    <Card withBorder radius="md" padding="lg" component="article" aria-labelledby={`p-${p.id}`}>
      <Stack gap="sm">
        <Group gap="xs">
          <Badge variant="light">{t(`catalog.levels.${p.level}`)}</Badge>
          <Badge variant="outline" color="gray">
            {t(`catalog.fields.${p.field}`)}
          </Badge>
          <Badge variant="outline" color="gray">
            {t(`catalog.modes.${p.studyMode}`)}
          </Badge>
        </Group>
        <Title order={3} fz="lg" id={`p-${p.id}`}>
          <Anchor
            renderRoot={(props) => (
              <Link
                {...props}
                to="/{-$lang}/universities/$slug/programs/$program"
                params={{ ...lp, slug, program: p.slug }}
              />
            )}
            inherit
          >
            {loc(lang, p.nameAr, p.nameEn)}
          </Anchor>
        </Title>
        {description && (
          <Text size="sm" c="dimmed" lineClamp={3}>
            {clipText(description, 260)}
          </Text>
        )}
        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
          {p.durationMonths && (
            <Fact
              label={t('site.university.duration')}
              value={t('site.university.months', { count: p.durationMonths })}
            />
          )}
          {p.tuitionFee != null && p.currency && (
            <Fact label={t('site.university.fee')} value={money(lang, p.tuitionFee, p.currency)} />
          )}
          {p.ieltsOverall != null && (
            <Fact label={t('site.university.ielts')} value={String(p.ieltsOverall)} />
          )}
          {p.intakes.length > 0 && (
            <Fact
              label={t('site.university.intakes')}
              value={p.intakes.map((m) => monthName(lang, m)).join('، ')}
            />
          )}
        </SimpleGrid>
        <Group gap="xs">
          <Button
            size="sm"
            renderRoot={(props) => (
              <Link
                {...props}
                to="/portal/applications/new"
                search={{ program: p.id, university: slug }}
              />
            )}
            aria-describedby={`p-${p.id}`}
            onClick={() => track('apply_click', { level: p.level, from: 'university' })}
          >
            {t('site.university.apply')}
          </Button>
          <Button
            size="sm"
            variant="default"
            renderRoot={(props) => <Link {...props} to="/{-$lang}/consultation" params={lp} />}
          >
            {t('site.university.ask')}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
};

/** صفحة الجامعة: التعريف والتخصصات المنشورة مع زر التقديم لكل تخصص */
export const UniversityPage = ({ slug }: { slug: string }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const uni = useUniversity(slug);
  const [level, setLevel] = useState<'all' | ProgramLevel>('all');
  const name = uni.data ? loc(lang, uni.data.nameAr, uni.data.nameEn) : null;
  const description = uni.data ? loc(lang, uni.data.descriptionAr, uni.data.descriptionEn) : '';
  usePageMeta(name, description ? clipText(description) : null);

  if (uni.error instanceof ApiError && uni.error.status === 404) return <SiteNotFound />;
  if (!uni.data) {
    return (
      <Container size="lg" py="xl">
        <Skeleton h={160} />
      </Container>
    );
  }
  const u = uni.data;
  const levels = PROGRAM_LEVELS.filter((l) => u.programs.some((p) => p.level === l));
  const programs = u.programs.filter((p) => level === 'all' || p.level === level);
  const city = loc(lang, u.cityAr, u.cityEn);
  return (
    <>
      <PageHeader
        title={name!}
        cover={u.coverMediaId ? mediaUrl(u.coverMediaId) : null}
        crumbs={[
          {
            label: t('site.nav.universities'),
            link: (
              <Anchor
                renderRoot={(p) => <Link {...p} to="/{-$lang}/universities" params={lp} />}
                size="sm"
              >
                {t('site.nav.universities')}
              </Anchor>
            ),
          },
        ]}
      >
        <Group gap="md" mt="xs">
          <UniversityLogo id={u.logoMediaId} size={64} />
          <Stack gap={4}>
            <Group gap={4} wrap="nowrap">
              <IconMapPin size={16} aria-hidden />
              <Text size="sm" className="site-lead">
                {[city, countryName(lang, u.countryCode)].filter(Boolean).join('، ')}
              </Text>
            </Group>
            <Group gap="xs">
              {u.worldRanking && (
                <Badge variant="light">
                  {t('site.directory.ranking', { rank: u.worldRanking })}
                </Badge>
              )}
              {u.website && (
                <Anchor href={u.website} target="_blank" rel="noopener noreferrer" size="sm">
                  <Group gap={4} wrap="nowrap">
                    {t('site.university.website')}
                    <IconExternalLink size={14} aria-hidden />
                  </Group>
                </Anchor>
              )}
            </Group>
          </Stack>
        </Group>
      </PageHeader>
      <Container size="lg">
        {description && (
          <Section title={t('site.university.about')} id="about-university">
            <Text style={{ whiteSpace: 'pre-line' }} maw={820}>
              {description}
            </Text>
          </Section>
        )}
        <Section title={t('site.university.programs')} id="programs">
          {levels.length > 1 && (
            <SegmentedControl
              mb="md"
              value={level}
              onChange={(v) => setLevel(v as typeof level)}
              aria-label={t('site.university.levelFilter')}
              data={[
                { value: 'all', label: t('site.university.allLevels') },
                ...levels.map((l) => ({ value: l, label: t(`catalog.levels.${l}`) })),
              ]}
            />
          )}
          {programs.length ? (
            <SimpleGrid cols={{ base: 1, md: 2 }}>
              {programs.map((p) => (
                <ProgramCard key={p.id} p={p} slug={u.slug} />
              ))}
            </SimpleGrid>
          ) : (
            <Text c="dimmed">{t('site.university.noPrograms')}</Text>
          )}
        </Section>
      </Container>
    </>
  );
};
