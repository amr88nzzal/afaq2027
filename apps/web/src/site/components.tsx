import {
  Anchor,
  Badge,
  Box,
  Breadcrumbs,
  Card,
  Container,
  Group,
  Image,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { IconBuildingCommunity, IconMapPin, IconTrophy } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { clipText, mediaUrl, type PublicBlock, type PublicPostSummary } from '@afaq/shared';
import { Markdown } from '../features/content/Markdown';
import { countryName, dateText } from '../features/applications/format';
import { loc } from '../pages/admin/catalog/format';
import type { PublicUniversity } from './api';
import { useLang, useLangParam } from './lang';

/** رأس الصفحة العامة: مسار التنقل والعنوان (h1 الوحيد في الصفحة) والوصف */
export const PageHeader = ({
  title,
  description,
  crumbs = [],
  cover,
  banner,
  children,
}: {
  /** صورة حقيقية خلف العنوان (غلاف الجامعة) بطبقة داكنة تحفظ التباين */
  cover?: string | null;
  /** صورة تسويقية زخرفية خلف العنوان (العنوان نفسه نصّي، فالنص البديل فارغ) */
  banner?: string;
  title: string;
  description?: string | null;
  crumbs?: { label: string; link: ReactNode }[];
  children?: ReactNode;
}) => {
  const { t } = useTranslation();
  const lp = useLangParam();
  return (
    <Box
      component="header"
      className={banner ? 'site-band site-band--banner' : 'site-band'}
      py={{ base: banner ? 40 : 32, sm: cover ? 96 : banner ? 72 : 56 }}
      style={
        cover
          ? {
              backgroundImage: `linear-gradient(to top, rgb(0 0 0 / 0.8), rgb(0 0 0 / 0.35)), url(${cover})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : undefined
      }
    >
      {banner && (
        <span className="site-band-media" aria-hidden="true">
          <img src={banner} alt="" fetchPriority="high" />
        </span>
      )}
      <Container size="lg" className="site-band-content">
        <Stack gap="xs">
          <Breadcrumbs component="nav" aria-label={t('site.breadcrumbs')} separator="›" fz="sm">
            <Anchor renderRoot={(p) => <Link {...p} to="/{-$lang}" params={lp} />} size="sm">
              {t('nav.home')}
            </Anchor>
            {crumbs.map((c) => (
              <Box key={c.label}>{c.link}</Box>
            ))}
          </Breadcrumbs>
          <Title order={1} className="site-page-title">
            {title}
          </Title>
          {description && (
            <Text className="site-lead" maw={720} fz="lg">
              {description}
            </Text>
          )}
          {children}
        </Stack>
      </Container>
    </Box>
  );
};

/** قسم في الصفحة بعنوان h2 */
export const Section = ({
  title,
  id,
  action,
  children,
}: {
  title: string;
  id: string;
  action?: ReactNode;
  children: ReactNode;
}) => (
  <Box component="section" aria-labelledby={id} py="xl">
    <Group justify="space-between" align="flex-end" mb="md">
      <Title order={2} id={id} fz={{ base: 22, sm: 26 }}>
        {title}
      </Title>
      {action}
    </Group>
    {children}
  </Box>
);

/** فقرة من المحتوى (عنوان ونص Markdown) إن كانت مفعّلة */
export const BlockText = ({ block }: { block: PublicBlock }) => {
  const lang = useLang();
  const body = loc(lang, block.bodyAr, block.bodyEn);
  return body ? <Markdown>{body}</Markdown> : null;
};

export const UniversityLogo = ({ id, size = 56 }: { id: string | null; size?: number }) =>
  id ? (
    <Image
      src={mediaUrl(id)}
      alt=""
      w={size}
      h={size}
      miw={size}
      fit="contain"
      radius="sm"
      loading="lazy"
    />
  ) : (
    <ThemeIcon size={size} variant="light" radius="sm" aria-hidden>
      <IconBuildingCommunity size={size * 0.55} />
    </ThemeIcon>
  );

/** بطاقة الجامعة: صورة الحرم الحقيقية إن رُفعت، وإلا خلفية teal والشعار فوقها */
export const UniversityCard = ({ uni }: { uni: PublicUniversity }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const city = loc(lang, uni.cityAr, uni.cityEn);
  return (
    <Card withBorder radius="md" padding="lg" className="site-card">
      <Card.Section className="site-cover" data-empty={uni.coverMediaId ? undefined : true}>
        {uni.coverMediaId ? (
          <img src={mediaUrl(uni.coverMediaId)} alt="" loading="lazy" />
        ) : (
          !uni.logoMediaId && (
            <IconBuildingCommunity
              size={48}
              color="var(--mantine-color-teal-light-color)"
              aria-hidden
            />
          )
        )}
        {uni.logoMediaId && (
          <Box className={uni.coverMediaId ? 'site-cover-logo' : undefined}>
            <UniversityLogo id={uni.logoMediaId} size={uni.coverMediaId ? 48 : 72} />
          </Box>
        )}
      </Card.Section>
      <Stack gap={4} mt={uni.coverMediaId && uni.logoMediaId ? 'xl' : 'md'} miw={0}>
        <Anchor
          renderRoot={(p) => (
            <Link {...p} to="/{-$lang}/universities/$slug" params={{ ...lp, slug: uni.slug }} />
          )}
          fw={700}
          fz="lg"
          className="site-card-link site-display"
        >
          {loc(lang, uni.nameAr, uni.nameEn)}
        </Anchor>
        <Group gap={4} wrap="nowrap">
          <IconMapPin size={14} aria-hidden />
          <Text size="sm" c="dimmed" lineClamp={1}>
            {[city, countryName(lang, uni.countryCode)].filter(Boolean).join('، ')}
          </Text>
        </Group>
      </Stack>
      <Group gap="xs" mt="md">
        {uni.isFeatured && (
          <Badge color="gold.4" variant="filled" leftSection={<IconTrophy size={12} aria-hidden />}>
            {t('site.directory.featured')}
          </Badge>
        )}
        {uni.worldRanking && (
          <Badge variant="light">{t('site.directory.ranking', { rank: uni.worldRanking })}</Badge>
        )}
        <Badge variant="outline" color="gray">
          {t('site.directory.programs', { count: uni.programCount })}
        </Badge>
      </Group>
    </Card>
  );
};

export const ArticleCard = ({ post }: { post: PublicPostSummary }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const summary = loc(lang, post.summaryAr, post.summaryEn);
  return (
    <Card withBorder radius="md" padding="lg" className="site-card">
      {post.coverMediaId && (
        <Card.Section>
          <Image src={mediaUrl(post.coverMediaId)} alt="" h={170} loading="lazy" />
        </Card.Section>
      )}
      <Stack gap="xs" mt={post.coverMediaId ? 'md' : 0}>
        <Text size="xs" c="dimmed">
          <time dateTime={post.publishedAt}>{dateText(lang, post.publishedAt)}</time>
        </Text>
        <Anchor
          renderRoot={(p) => (
            <Link {...p} to="/{-$lang}/articles/$slug" params={{ ...lp, slug: post.slug }} />
          )}
          fw={700}
          fz="lg"
          className="site-card-link site-display"
        >
          {loc(lang, post.titleAr, post.titleEn)}
        </Anchor>
        {summary && (
          <Text size="sm" c="dimmed" lineClamp={3}>
            {clipText(summary, 200)}
          </Text>
        )}
        <Text size="sm" c="var(--mantine-color-teal-text)" aria-hidden>
          {t('site.articles.readMore')}
        </Text>
      </Stack>
    </Card>
  );
};
