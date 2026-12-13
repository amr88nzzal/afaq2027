import {
  Anchor,
  Box,
  Button,
  Card,
  Container,
  Grid,
  Group,
  Image,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { IconArrowLeft, IconArrowRight, IconWorld } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { mediaUrl, PAGE_META, type PublicBlock } from '@afaq/shared';
import { Markdown } from '../features/content/Markdown';
import { loc } from '../pages/admin/catalog/format';
import { useBlock, useCountries, usePosts, useUniversities } from './api';
import { ArticleCard, BlockText, Section, UniversityCard } from './components';
import { usePageMeta } from './head';
import { useBrand, useLang, useLangParam } from './lang';

const STEPS = ['consult', 'choose', 'apply', 'visa'] as const;

/** زر الفقرة: المسار الداخلي عبر الموجّه والخارجي https في تبويب جديد */
const BlockLink = ({ block, variant }: { block: PublicBlock; variant?: string }) => {
  const lang = useLang();
  const label = loc(lang, block.linkLabelAr, block.linkLabelEn);
  if (!block.linkUrl || !label) return null;
  if (block.linkUrl.startsWith('/')) {
    // مسارات الموقع العام تُكتب بلا بادئة اللغة وتُضاف /en هنا
    const href =
      lang === 'en' && !block.linkUrl.startsWith('/en') ? `/en${block.linkUrl}` : block.linkUrl;
    return (
      <Button component="a" href={href} variant={variant} size="md">
        {label}
      </Button>
    );
  }
  return (
    <Button
      component="a"
      href={block.linkUrl}
      target="_blank"
      rel="noopener noreferrer"
      variant={variant}
      size="md"
    >
      {label}
    </Button>
  );
};

const Hero = () => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const hero = useBlock('home.hero');
  const title = hero ? loc(lang, hero.titleAr, hero.titleEn) : '';
  const body = hero ? loc(lang, hero.bodyAr, hero.bodyEn) : '';
  return (
    <Box component="section" aria-labelledby="hero-title" className="site-hero">
      <Container size="lg" py={{ base: 40, sm: 72 }}>
        <Grid align="center" gap="xl">
          <Grid.Col span={{ base: 12, md: 7 }}>
            <Stack gap="lg">
              <Title order={1} id="hero-title" fz={{ base: 30, sm: 44 }} lh={1.25}>
                {title || t('site.home.heroTitle')}
              </Title>
              {body ? (
                <Markdown>{body}</Markdown>
              ) : (
                <Text fz={{ base: 'md', sm: 'lg' }} c="dimmed">
                  {t('site.home.heroBody')}
                </Text>
              )}
              <Group>
                {hero?.linkUrl ? (
                  <BlockLink block={hero} />
                ) : (
                  <Button
                    size="md"
                    renderRoot={(p) => <Link {...p} to="/{-$lang}/consultation" params={lp} />}
                  >
                    {t('site.nav.consultation')}
                  </Button>
                )}
                <Button
                  size="md"
                  variant="default"
                  renderRoot={(p) => <Link {...p} to="/{-$lang}/universities" params={lp} />}
                >
                  {t('site.home.browse')}
                </Button>
              </Group>
            </Stack>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 5 }} visibleFrom="md">
            <Image
              src={hero?.mediaId ? mediaUrl(hero.mediaId) : '/brand/logo-512.webp'}
              alt=""
              radius={hero?.mediaId ? 'lg' : '50%'}
              maw={hero?.mediaId ? undefined : 320}
              mx="auto"
            />
          </Grid.Col>
        </Grid>
      </Container>
    </Box>
  );
};

const Destinations = () => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const countries = useCountries();
  return (
    <Section title={t('site.home.destinations')} id="destinations">
      <SimpleGrid cols={{ base: 1, sm: 3 }}>
        {countries.isPending
          ? [1, 2, 3].map((i) => <Skeleton key={i} h={120} radius="md" />)
          : (countries.data ?? []).map((c) => (
              <Card key={c.code} withBorder radius="md" padding="lg" className="site-card">
                <Group wrap="nowrap">
                  <ThemeIcon size={48} radius="xl" variant="light" aria-hidden>
                    <IconWorld size={26} />
                  </ThemeIcon>
                  <Stack gap={2}>
                    <Anchor
                      renderRoot={(p) => (
                        <Link
                          {...p}
                          to="/{-$lang}/destinations/$code"
                          params={{ ...lp, code: c.code.toLowerCase() }}
                        />
                      )}
                      fw={700}
                      fz="lg"
                      className="site-card-link"
                    >
                      {t('site.destination.studyIn', { country: loc(lang, c.nameAr, c.nameEn) })}
                    </Anchor>
                    <Text size="sm" c="dimmed">
                      {t('site.directory.universities', { count: c.universityCount })}
                    </Text>
                  </Stack>
                </Group>
              </Card>
            ))}
      </SimpleGrid>
    </Section>
  );
};

/** فقرة نصية اختيارية (الخدمات، لماذا نحن...) بعنوانها */
const BlockSection = ({ blockKey, fallbackTitle }: { blockKey: string; fallbackTitle: string }) => {
  const lang = useLang();
  const block = useBlock(blockKey);
  if (!block || !(block.bodyAr || block.bodyEn)) return null;
  const id = blockKey.replace('.', '-');
  return (
    <Section title={loc(lang, block.titleAr, block.titleEn) || fallbackTitle} id={id}>
      <BlockText block={block} />
    </Section>
  );
};

const Steps = () => {
  const { t } = useTranslation();
  const block = useBlock('home.steps');
  if (block && (block.bodyAr || block.bodyEn)) {
    return <BlockSection blockKey="home.steps" fallbackTitle={t('site.home.stepsTitle')} />;
  }
  return (
    <Section title={t('site.home.stepsTitle')} id="steps">
      <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} component="ol" className="site-steps">
        {STEPS.map((s, i) => (
          <Card key={s} component="li" withBorder radius="md" padding="lg">
            <ThemeIcon size={36} radius="xl" aria-hidden>
              {i + 1}
            </ThemeIcon>
            <Text fw={700} mt="sm">
              {t(`site.home.steps.${s}.title`)}
            </Text>
            <Text size="sm" c="dimmed" mt={4}>
              {t(`site.home.steps.${s}.body`)}
            </Text>
          </Card>
        ))}
      </SimpleGrid>
    </Section>
  );
};

const Featured = () => {
  const { t } = useTranslation();
  const lp = useLangParam();
  const unis = useUniversities({ pageSize: 6 });
  const Arrow = useLang() === 'ar' ? IconArrowLeft : IconArrowRight;
  if (unis.isSuccess && unis.data.data.length === 0) return null;
  return (
    <Section
      title={t('site.home.featured')}
      id="featured"
      action={
        <Anchor renderRoot={(p) => <Link {...p} to="/{-$lang}/universities" params={lp} />}>
          <Group gap={4} wrap="nowrap">
            {t('site.home.allUniversities')}
            <Arrow size={16} aria-hidden />
          </Group>
        </Anchor>
      }
    >
      <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
        {unis.isPending
          ? [1, 2, 3].map((i) => <Skeleton key={i} h={140} radius="md" />)
          : unis.data?.data.map((u) => <UniversityCard key={u.slug} uni={u} />)}
      </SimpleGrid>
    </Section>
  );
};

const LatestArticles = () => {
  const { t } = useTranslation();
  const lp = useLangParam();
  const posts = usePosts('article', 1, 3);
  const Arrow = useLang() === 'ar' ? IconArrowLeft : IconArrowRight;
  if (!posts.data?.data.length) return null;
  return (
    <Section
      title={t('site.home.latestArticles')}
      id="latest-articles"
      action={
        <Anchor renderRoot={(p) => <Link {...p} to="/{-$lang}/articles" params={lp} />}>
          <Group gap={4} wrap="nowrap">
            {t('site.home.allArticles')}
            <Arrow size={16} aria-hidden />
          </Group>
        </Anchor>
      }
    >
      <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
        {posts.data.data.map((p) => (
          <ArticleCard key={p.slug} post={p} />
        ))}
      </SimpleGrid>
    </Section>
  );
};

const Cta = () => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const cta = useBlock('home.cta');
  return (
    <Box component="section" aria-labelledby="cta-title" py="xl">
      <Card radius="lg" padding="xl" className="site-cta">
        <Stack align="center" ta="center" gap="md">
          <Title order={2} id="cta-title" fz={{ base: 22, sm: 28 }}>
            {(cta && loc(lang, cta.titleAr, cta.titleEn)) || t('site.home.ctaTitle')}
          </Title>
          {cta && (cta.bodyAr || cta.bodyEn) ? (
            <BlockText block={cta} />
          ) : (
            <Text maw={560}>{t('site.home.ctaBody')}</Text>
          )}
          {cta?.linkUrl ? (
            <BlockLink block={cta} variant="white" />
          ) : (
            <Button
              size="md"
              variant="white"
              renderRoot={(p) => <Link {...p} to="/{-$lang}/consultation" params={lp} />}
            >
              {t('site.nav.consultation')}
            </Button>
          )}
        </Stack>
      </Card>
    </Box>
  );
};

/** الصفحة الرئيسية: البطل، الوجهات، الخطوات، الخدمات، جامعات مختارة، المقالات، دعوة للحجز */
export const HomePage = () => {
  const { t } = useTranslation();
  const brand = useBrand();
  const lang = useLang();
  usePageMeta(
    PAGE_META.home[lang].title.replace('{brand}', brand),
    PAGE_META.home[lang].description,
  );
  return (
    <>
      <Hero />
      <Container size="lg">
        <Destinations />
        <Steps />
        <BlockSection blockKey="home.services" fallbackTitle={t('site.home.servicesTitle')} />
        <BlockSection blockKey="home.why_us" fallbackTitle={t('site.home.whyTitle')} />
        <Featured />
        <LatestArticles />
        <Cta />
      </Container>
    </>
  );
};
