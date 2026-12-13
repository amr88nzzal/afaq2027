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
  children,
}: {
  title: string;
  description?: string | null;
  crumbs?: { label: string; link: ReactNode }[];
  children?: ReactNode;
}) => {
  const { t } = useTranslation();
  const lp = useLangParam();
  return (
    <Box component="header" className="site-band" py={{ base: 'lg', sm: 'xl' }}>
      <Container size="lg">
        <Stack gap="xs">
          <Breadcrumbs component="nav" aria-label={t('site.breadcrumbs')} separator="›" fz="sm">
            <Anchor renderRoot={(p) => <Link {...p} to="/{-$lang}" params={lp} />} size="sm">
              {t('nav.home')}
            </Anchor>
            {crumbs.map((c) => (
              <Box key={c.label}>{c.link}</Box>
            ))}
          </Breadcrumbs>
          <Title order={1} fz={{ base: 26, sm: 34 }}>
            {title}
          </Title>
          {description && (
            <Text c="dimmed" maw={720}>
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

export const UniversityCard = ({ uni }: { uni: PublicUniversity }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const city = loc(lang, uni.cityAr, uni.cityEn);
  return (
    <Card withBorder radius="md" padding="lg" className="site-card">
      <Group wrap="nowrap" align="flex-start">
        <UniversityLogo id={uni.logoMediaId} />
        <Stack gap={4} miw={0}>
          <Anchor
            renderRoot={(p) => (
              <Link {...p} to="/{-$lang}/universities/$slug" params={{ ...lp, slug: uni.slug }} />
            )}
            fw={700}
            className="site-card-link"
          >
            {loc(lang, uni.nameAr, uni.nameEn)}
          </Anchor>
          <Group gap={4} c="dimmed" fz="sm" wrap="nowrap">
            <IconMapPin size={14} aria-hidden />
            <Text size="sm" c="dimmed" lineClamp={1}>
              {[city, countryName(lang, uni.countryCode)].filter(Boolean).join('، ')}
            </Text>
          </Group>
        </Stack>
      </Group>
      <Group gap="xs" mt="md">
        {uni.isFeatured && (
          <Badge variant="light" leftSection={<IconTrophy size={12} aria-hidden />}>
            {t('site.directory.featured')}
          </Badge>
        )}
        {uni.worldRanking && (
          <Badge variant="outline" color="gray">
            {t('site.directory.ranking', { rank: uni.worldRanking })}
          </Badge>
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
          className="site-card-link"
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
