import {
  Anchor,
  Box,
  Button,
  Card,
  Container,
  Grid,
  Group,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { IconArrowLeft, IconArrowRight, IconCalculator, IconSparkles } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { destinationBlockKey, mediaUrl, PAGE_META, type PublicBlock } from '@afaq/shared';
import { Markdown } from '../features/content/Markdown';
import { loc } from '../pages/admin/catalog/format';
import { useBlock, useCountries, usePosts, usePublicSite, useUniversities } from './api';
import { ArticleCard, BlockText, Section, UniversityCard } from './components';
import { usePageMeta } from './head';
import { useBrand, useLang, useLangParam } from './lang';

const STEPS = ['consult', 'choose', 'apply', 'visa'] as const;

/** قسم بعرض الصفحة (بخلفية ورقية اختيارية) ومحتواه في حاوية */
const Band = ({ alt, children }: { alt?: boolean; children: ReactNode }) => (
  <Box className={alt ? 'site-alt' : undefined}>
    <Container size="lg">{children}</Container>
  </Box>
);

/** زر الفقرة: المسار الداخلي بلغة الصفحة والخارجي https في تبويب جديد */
const BlockLink = ({ block, color }: { block: PublicBlock; color?: string }) => {
  const lang = useLang();
  const label = loc(lang, block.linkLabelAr, block.linkLabelEn);
  if (!block.linkUrl || !label) return null;
  const internal = block.linkUrl.startsWith('/');
  const href =
    internal && lang === 'en' && !block.linkUrl.startsWith('/en')
      ? `/en${block.linkUrl}`
      : block.linkUrl;
  return (
    <Button
      component="a"
      href={href}
      color={color}
      size="md"
      {...(!internal && { target: '_blank', rel: 'noopener noreferrer' })}
    >
      {label}
    </Button>
  );
};

/** أرقام حقيقية من القاعدة (لا أرقام تسويقية مكتوبة يدوياً) */
const Facts = () => {
  const { t } = useTranslation();
  const countries = useCountries();
  const unis = useUniversities({ pageSize: 6 });
  const total = unis.data?.meta?.total ?? 0;
  if (!countries.data?.length || !total) return null;
  return (
    <ul className="site-facts" aria-label={t('site.home.factsLabel')}>
      <li>
        <strong>{countries.data.length}</strong> {t('site.home.factDestinations')}
      </li>
      <li>
        <strong>{total}</strong> {t('site.home.factUniversities')}
      </li>
      <li>
        <strong>1:1</strong> {t('site.home.factFollowUp')}
      </li>
    </ul>
  );
};

/** شريط صورة قسم في الرئيسية (صور تسويقية ثابتة بهوية آفاق) */
const SectionBanner = ({ src, alt }: { src: string; alt: string }) => (
  <figure className="site-section-banner">
    <img src={src} alt={alt} loading="lazy" width={1600} height={900} />
  </figure>
);

const Hero = () => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const hero = useBlock('home.hero');
  const title = hero ? loc(lang, hero.titleAr, hero.titleEn) : '';
  const body = hero ? loc(lang, hero.bodyAr, hero.bodyEn) : '';
  return (
    <Box component="section" aria-labelledby="hero-title" className="site-hero">
      <Container size="lg" className="site-hero-content" py={{ base: 40, sm: 80, xl: 104 }}>
        <Grid align="center" gap={{ base: 'xl', md: 56 }}>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Stack gap="lg">
              <Text component="p" className="site-kicker" size="sm">
                {t('site.home.kicker')}
              </Text>
              <Title order={1} id="hero-title" className="site-hero-title">
                {title || t('site.home.heroTitle')}
              </Title>
              <Box className="site-lead" fz={{ base: 'md', sm: 'lg' }}>
                {body ? (
                  <Markdown>{body}</Markdown>
                ) : (
                  <Text inherit>{t('site.home.heroBody')}</Text>
                )}
              </Box>
              <Group>
                {hero?.linkUrl ? (
                  <BlockLink block={hero} color="gold.4" />
                ) : (
                  <Button
                    size="md"
                    color="gold.4"
                    renderRoot={(p) => <Link {...p} to="/{-$lang}/consultation" params={lp} />}
                  >
                    {t('site.home.heroCta')}
                  </Button>
                )}
                <Button
                  size="md"
                  variant="outline"
                  color="white"
                  renderRoot={(p) => <Link {...p} to="/{-$lang}/universities" params={lp} />}
                >
                  {t('site.home.browse')}
                </Button>
              </Group>
              <Facts />
            </Stack>
          </Grid.Col>
        </Grid>
      </Container>
      {/* صورة البطل التسويقية: أفقية بسطح المكتب (المشهد يساراً ومساحة النص يميناً في RTL،
          وتُعكس في LTR)، وعمودية ظاهرة أسفل النص على الجوال */}
      <picture className="site-hero-media">
        <source media="(min-width: 48em)" srcSet="/images/hero-desktop.webp" />
        <img
          src="/images/hero-mobile.webp"
          alt={t('site.home.images.hero')}
          width={1920}
          height={1080}
          fetchPriority="high"
        />
      </picture>
    </Box>
  );
};

const DestinationCard = ({ code, name, count }: { code: string; name: string; count: number }) => {
  const { t } = useTranslation();
  const lp = useLangParam();
  const block = useBlock(destinationBlockKey(code));
  return (
    <Card radius="md" padding="lg" className="site-card site-dest">
      {block?.mediaId && <img src={mediaUrl(block.mediaId)} alt="" loading="lazy" />}
      {!block?.mediaId && (
        <span className="site-dest-code" aria-hidden>
          {code}
        </span>
      )}
      <Stack gap={2} className="site-dest-body" mt="auto" justify="flex-end" h="100%">
        <Anchor
          renderRoot={(p) => (
            <Link
              {...p}
              to="/{-$lang}/destinations/$code"
              params={{ ...lp, code: code.toLowerCase() }}
            />
          )}
          fw={700}
          fz="xl"
          className="site-card-link site-display"
        >
          {t('site.destination.studyIn', { country: name })}
        </Anchor>
        <Text size="sm">{t('site.directory.universities', { count })}</Text>
      </Stack>
    </Card>
  );
};

const Destinations = () => {
  const { t } = useTranslation();
  const lang = useLang();
  const countries = useCountries();
  return (
    <Section title={t('site.home.destinations')} id="destinations">
      <SectionBanner
        src="/images/section-destinations.webp"
        alt={t('site.home.images.destinations')}
      />
      <SimpleGrid cols={{ base: 1, sm: 3 }}>
        {countries.isPending
          ? [1, 2, 3].map((i) => <Skeleton key={i} h={190} radius="md" />)
          : (countries.data ?? []).map((c) => (
              <DestinationCard
                key={c.code}
                code={c.code}
                name={loc(lang, c.nameAr, c.nameEn)}
                count={c.universityCount}
              />
            ))}
      </SimpleGrid>
    </Section>
  );
};

/** فقرة نصية اختيارية (الخدمات، لماذا نحن...) بعنوانها وصورتها إن وُجدت */
const BlockSection = ({ blockKey, fallbackTitle }: { blockKey: string; fallbackTitle: string }) => {
  const lang = useLang();
  const block = useBlock(blockKey);
  if (!block || !(block.bodyAr || block.bodyEn)) return null;
  const id = blockKey.replace('.', '-');
  return (
    <Section title={loc(lang, block.titleAr, block.titleEn) || fallbackTitle} id={id}>
      {block.mediaId ? (
        <Grid align="center" gap="xl">
          <Grid.Col span={{ base: 12, md: 7 }}>
            <BlockText block={block} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 5 }}>
            <img src={mediaUrl(block.mediaId)} alt="" className="site-photo" loading="lazy" />
          </Grid.Col>
        </Grid>
      ) : (
        <BlockText block={block} />
      )}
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
      <SimpleGrid
        cols={{ base: 1, sm: 2, md: 4 }}
        spacing="xl"
        component="ol"
        className="site-steps"
      >
        {STEPS.map((s, i) => (
          <Stack key={s} component="li" gap="xs" className="site-step">
            <span className="site-step-num" aria-hidden>
              {i + 1}
            </span>
            <Title order={3} fz="lg">
              {t(`site.home.steps.${s}.title`)}
            </Title>
            <Text size="sm" c="dimmed" lh={1.8}>
              {t(`site.home.steps.${s}.body`)}
            </Text>
          </Stack>
        ))}
      </SimpleGrid>
    </Section>
  );
};

/**
 * فريق المستشارين: فقرات مفاتيحها team.* (الاسم في العنوان، والدور في النص، والصورة
 * الحقيقية من المكتبة). لا يظهر القسم قبل إضافة فقرة واحدة على الأقل بصورة.
 */
const Team = () => {
  const { t } = useTranslation();
  const lang = useLang();
  const site = usePublicSite();
  const people = (site.data?.blocks ?? []).filter((b) => b.key.startsWith('team.') && b.mediaId);
  if (!people.length) return null;
  return (
    <Band alt>
      <Section title={t('site.home.teamTitle')} id="team">
        <Text c="dimmed" mb="lg" mt={-8}>
          {t('site.home.teamBody')}
        </Text>
        <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }} spacing="xl">
          {people.map((p) => (
            <Stack key={p.key} align="center" ta="center" gap={6} className="site-person">
              <img src={mediaUrl(p.mediaId!)} alt="" loading="lazy" width={140} height={140} />
              <Text fw={700} fz="lg" className="site-display">
                {loc(lang, p.titleAr, p.titleEn)}
              </Text>
              <Text size="sm" c="dimmed">
                {loc(lang, p.bodyAr, p.bodyEn)}
              </Text>
            </Stack>
          ))}
        </SimpleGrid>
      </Section>
    </Band>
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
      <SectionBanner
        src="/images/section-universities.webp"
        alt={t('site.home.images.universities')}
      />
      <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
        {unis.isPending
          ? [1, 2, 3].map((i) => <Skeleton key={i} h={280} radius="md" />)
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
      <SectionBanner src="/images/section-articles.webp" alt={t('site.home.images.articles')} />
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
      <Card padding={0} className="site-cta">
        <Grid align="center" gap={0}>
          <Grid.Col span={{ base: 12, md: 7 }}>
            <Stack gap="md" p={{ base: 'lg', sm: 40 }}>
              <Title order={2} id="cta-title" fz={{ base: 26, sm: 34 }}>
                {(cta && loc(lang, cta.titleAr, cta.titleEn)) || t('site.home.ctaTitle')}
              </Title>
              {cta && (cta.bodyAr || cta.bodyEn) ? (
                <BlockText block={cta} />
              ) : (
                <Text maw={520} fz="lg">
                  {t('site.home.ctaBody')}
                </Text>
              )}
              <Group>
                {cta?.linkUrl ? (
                  <BlockLink block={cta} color="gold.4" />
                ) : (
                  <Button
                    size="md"
                    color="gold.4"
                    renderRoot={(p) => <Link {...p} to="/{-$lang}/consultation" params={lp} />}
                  >
                    {t('site.home.heroCta')}
                  </Button>
                )}
              </Group>
            </Stack>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 5 }} className="site-cta-media">
            <img
              src="/images/section-services.webp"
              alt={t('site.home.images.services')}
              loading="lazy"
              width={1600}
              height={900}
            />
          </Grid.Col>
        </Grid>
      </Card>
    </Box>
  );
};

/** أداتا القرار: اقتراح التخصصات وحاسبة التكاليف */
const Tools = () => {
  const { t } = useTranslation();
  const lp = useLangParam();
  const tools = [
    { key: 'match', to: '/{-$lang}/match', Icon: IconSparkles },
    { key: 'costs', to: '/{-$lang}/costs', Icon: IconCalculator },
  ] as const;
  return (
    <Section title={t('site.tools.title')} id="tools">
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        {tools.map(({ key, to, Icon }) => (
          <Card key={key} withBorder radius="md" padding="lg" className="site-card">
            <Group gap="md" wrap="nowrap" align="flex-start">
              <ThemeIcon size={48} radius="md" variant="light" aria-hidden>
                <Icon size={26} />
              </ThemeIcon>
              <Stack gap={4}>
                <Title order={3} fz="lg">
                  <Anchor
                    renderRoot={(p) => <Link {...p} to={to} params={lp} />}
                    className="site-card-link site-display"
                    fw={700}
                  >
                    {t(`site.tools.${key}Title`)}
                  </Anchor>
                </Title>
                <Text size="sm" c="dimmed">
                  {t(`site.tools.${key}Body`)}
                </Text>
              </Stack>
            </Group>
          </Card>
        ))}
      </SimpleGrid>
    </Section>
  );
};

/** الصفحة الرئيسية بأسلوب HRMS: بطل أخضر داكن، وجهات، رحلة، فريق، جامعات، مقالات، دعوة */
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
      <Band>
        <Destinations />
        <Tools />
      </Band>
      <Band alt>
        <Steps />
      </Band>
      <Band>
        <BlockSection blockKey="home.services" fallbackTitle={t('site.home.servicesTitle')} />
        <BlockSection blockKey="home.why_us" fallbackTitle={t('site.home.whyTitle')} />
        <Featured />
      </Band>
      <Team />
      <Band>
        <LatestArticles />
        <Cta />
      </Band>
    </>
  );
};
