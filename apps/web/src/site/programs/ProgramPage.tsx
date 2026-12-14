import {
  Anchor,
  Badge,
  Button,
  Card,
  Container,
  Grid,
  Group,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconCalculator, IconMapPin, IconMessageCircle } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { clipText, isCostCountry, mediaUrl } from '@afaq/shared';
import { track } from '../../analytics';
import { ApiError } from '../../api/client';
import { countryName } from '../../features/applications/format';
import { loc } from '../../pages/admin/catalog/format';
import { useProgram } from '../api';
import { PageHeader, Section, UniversityLogo } from '../components';
import { usePageMeta } from '../head';
import { useLang, useLangParam } from '../lang';
import { SiteNotFound } from '../NotFound';
import { Fact, ProgramCard, programFacts, SaveButton } from './ProgramCard';

/** صفحة التخصص: الوقائع والوصف وزر التقديم وتخصصات أخرى من الجامعة (الذهبي يبقى لزر الرأس) */
export const ProgramPage = ({ university, slug }: { university: string; slug: string }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const q = useProgram(university, slug);
  const p = q.data;
  const name = p ? loc(lang, p.nameAr, p.nameEn) : null;
  const uniName = p ? loc(lang, p.university.nameAr, p.university.nameEn) : '';
  const description = p ? loc(lang, p.descriptionAr, p.descriptionEn) : '';
  usePageMeta(
    name ? t('site.programs.titleAt', { name, university: uniName }) : null,
    description ? clipText(description) : null,
  );

  if (q.error instanceof ApiError && q.error.status === 404) return <SiteNotFound />;
  if (!p || !name) {
    return (
      <Container size="lg" py="xl">
        <Skeleton h={160} />
      </Container>
    );
  }
  const uni = p.university;
  const city = loc(lang, uni.cityAr, uni.cityEn);
  const facts = programFacts(p, t, lang);
  const uniLink = (props: Record<string, unknown>) => (
    <Link {...props} to="/{-$lang}/universities/$slug" params={{ ...lp, slug: uni.slug }} />
  );

  return (
    <>
      <PageHeader
        title={name}
        cover={uni.coverMediaId ? mediaUrl(uni.coverMediaId) : null}
        crumbs={[
          {
            label: t('site.nav.programs'),
            link: (
              <Anchor
                renderRoot={(props) => <Link {...props} to="/{-$lang}/programs" params={lp} />}
                size="sm"
              >
                {t('site.nav.programs')}
              </Anchor>
            ),
          },
          {
            label: uniName,
            link: (
              <Anchor renderRoot={uniLink} size="sm">
                {uniName}
              </Anchor>
            ),
          },
        ]}
      >
        <Group gap="xs">
          <Badge variant="filled" color="gold.4">
            {t(`catalog.levels.${p.level}`)}
          </Badge>
          <Badge variant="white" color="dark">
            {t(`catalog.fields.${p.field}`)}
          </Badge>
          <Badge variant="white" color="dark">
            {t(`catalog.modes.${p.studyMode}`)}
          </Badge>
        </Group>
      </PageHeader>
      <Container size="lg">
        <Grid gap="xl" py="xl">
          <Grid.Col span={{ base: 12, md: 8 }}>
            <Stack gap="lg">
              {facts.length > 0 && (
                <Card
                  withBorder
                  radius="md"
                  padding="lg"
                  component="section"
                  aria-labelledby="facts"
                >
                  <Title order={2} fz="lg" id="facts" mb="sm">
                    {t('site.programs.keyFacts')}
                  </Title>
                  <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="md">
                    {facts.map((f) => (
                      <Fact key={f.label} {...f} />
                    ))}
                  </SimpleGrid>
                </Card>
              )}
              {description && (
                <section aria-labelledby="about-program">
                  <Title order={2} fz={{ base: 22, sm: 26 }} id="about-program" mb="sm">
                    {t('site.programs.about')}
                  </Title>
                  <Text style={{ whiteSpace: 'pre-line' }}>{description}</Text>
                </section>
              )}
              <Text size="sm" c="dimmed">
                {t('site.programs.verifyNote')}
              </Text>
            </Stack>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 4 }}>
            <Stack gap="md" pos="sticky" top={80}>
              <Card
                withBorder
                radius="md"
                padding="lg"
                component="aside"
                aria-labelledby="apply-box"
              >
                <Stack gap="sm">
                  <Group justify="space-between" wrap="nowrap">
                    <Title order={2} fz="lg" id="apply-box">
                      {t('site.programs.applyTitle')}
                    </Title>
                    <SaveButton id={p.id} name={name} />
                  </Group>
                  <Text size="sm" c="dimmed">
                    {t('site.programs.applyBody')}
                  </Text>
                  <Button
                    size="md"
                    fullWidth
                    onClick={() =>
                      track('apply_click', { level: p.level, country: uni.countryCode })
                    }
                    renderRoot={(props) => (
                      <Link
                        {...props}
                        to="/portal/applications/new"
                        search={{ program: p.id, university: uni.slug }}
                      />
                    )}
                  >
                    {t('site.university.apply')}
                  </Button>
                  <Button
                    variant="default"
                    fullWidth
                    leftSection={<IconMessageCircle size={18} aria-hidden />}
                    onClick={() => track('consultation_click', { from: 'program' })}
                    renderRoot={(props) => (
                      <Link {...props} to="/{-$lang}/consultation" params={lp} />
                    )}
                  >
                    {t('site.university.ask')}
                  </Button>
                  {isCostCountry(uni.countryCode) && (
                    <Button
                      variant="subtle"
                      fullWidth
                      leftSection={<IconCalculator size={18} aria-hidden />}
                      renderRoot={(props) => (
                        <Link
                          {...props}
                          to="/{-$lang}/costs"
                          params={lp}
                          search={{ program: p.id }}
                        />
                      )}
                    >
                      {t('site.costs.forProgram')}
                    </Button>
                  )}
                </Stack>
              </Card>
              <Card withBorder radius="md" padding="lg" className="site-card">
                <Group gap="sm" wrap="nowrap">
                  <UniversityLogo id={uni.logoMediaId} size={48} />
                  <Stack gap={2} miw={0}>
                    <Anchor renderRoot={uniLink} fw={700} className="site-card-link site-display">
                      {uniName}
                    </Anchor>
                    <Group gap={4} wrap="nowrap">
                      <IconMapPin size={14} aria-hidden />
                      <Text size="sm" c="dimmed" lineClamp={1}>
                        {[city, countryName(lang, uni.countryCode)].filter(Boolean).join('، ')}
                      </Text>
                    </Group>
                    {uni.worldRanking && (
                      <Badge variant="light" mt={4}>
                        {t('site.directory.ranking', { rank: uni.worldRanking })}
                      </Badge>
                    )}
                  </Stack>
                </Group>
              </Card>
            </Stack>
          </Grid.Col>
        </Grid>
        {p.related.length > 0 && (
          <Section title={t('site.programs.related', { university: uniName })} id="related">
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }}>
              {p.related.map((r) => (
                <ProgramCard key={r.id} p={r} headingLevel={3} />
              ))}
            </SimpleGrid>
          </Section>
        )}
      </Container>
    </>
  );
};
