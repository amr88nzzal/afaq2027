import {
  Anchor,
  Button,
  Card,
  Container,
  Group,
  Image,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { clipText, mediaUrl, type PostKind } from '@afaq/shared';
import { ApiError } from '../api/client';
import { dateText } from '../features/applications/format';
import { Markdown } from '../features/content/Markdown';
import { loc } from '../pages/admin/catalog/format';
import { usePost, usePosts } from './api';
import { ArticleCard, PageHeader, Section } from './components';
import { usePageMeta } from './head';
import { useLang, useLangParam } from './lang';
import { SiteNotFound } from './NotFound';

/** مقال أو صفحة ثابتة: النص Markdown بلا HTML خام */
export const PostPage = ({ kind, slug }: { kind: PostKind; slug: string }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const post = usePost(kind, slug);
  const title = post.data ? loc(lang, post.data.titleAr, post.data.titleEn) : null;
  const summary = post.data ? loc(lang, post.data.summaryAr, post.data.summaryEn) : '';
  usePageMeta(title, summary ? clipText(summary) : null);

  if (post.error instanceof ApiError && post.error.status === 404) return <SiteNotFound />;
  if (!post.data) {
    return (
      <Container size="md" py="xl">
        <Skeleton h={200} />
      </Container>
    );
  }
  const p = post.data;
  const body = loc(lang, p.bodyAr, p.bodyEn);
  return (
    <article>
      <PageHeader
        title={title!}
        description={summary || null}
        crumbs={
          kind === 'article'
            ? [
                {
                  label: t('site.nav.articles'),
                  link: (
                    <Anchor
                      renderRoot={(props) => (
                        <Link {...props} to="/{-$lang}/articles" params={lp} />
                      )}
                      size="sm"
                    >
                      {t('site.nav.articles')}
                    </Anchor>
                  ),
                },
              ]
            : []
        }
      >
        {kind === 'article' && (
          <Text size="sm" c="dimmed">
            {t('site.articles.published')}{' '}
            <time dateTime={p.publishedAt}>{dateText(lang, p.publishedAt)}</time>
          </Text>
        )}
      </PageHeader>
      <Container size="md" py="xl">
        {p.coverMediaId && (
          <Image src={mediaUrl(p.coverMediaId)} alt="" radius="md" mb="xl" mah={420} />
        )}
        {body && <Markdown>{body}</Markdown>}
        {kind === 'article' && <NextStep />}
      </Container>
      {kind === 'article' && <RelatedArticles current={slug} />}
    </article>
  );
};

/** خاتمة المقال: الربط الداخلي نحو بحث التخصصات، والدعوة الذهبية الوحيدة للاستشارة */
const NextStep = () => {
  const { t } = useTranslation();
  const lp = useLangParam();
  return (
    <Card withBorder radius="md" p="lg" mt="xl" component="aside" aria-labelledby="next-step">
      <Stack gap="sm">
        <Title order={2} id="next-step" fz="h3">
          {t('site.articles.nextTitle')}
        </Title>
        <Text>{t('site.articles.nextBody')}</Text>
        <Group>
          <Button
            color="gold.4"
            renderRoot={(props) => <Link {...props} to="/{-$lang}/consultation" params={lp} />}
          >
            {t('site.home.heroCta')}
          </Button>
          <Button
            variant="default"
            renderRoot={(props) => <Link {...props} to="/{-$lang}/programs" params={lp} />}
          >
            {t('site.articles.browsePrograms')}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
};

/** أحدث ثلاثة مقالات غير الحالي: يوزّع الزوار (وقوة الروابط) على بقية المقالات */
const RelatedArticles = ({ current }: { current: string }) => {
  const { t } = useTranslation();
  const posts = usePosts('article', 1, 4);
  const others = (posts.data?.data ?? []).filter((p) => p.slug !== current).slice(0, 3);
  if (!others.length) return null;
  return (
    <Container size="lg" pb="xl">
      <Section title={t('site.articles.related')} id="related-articles">
        <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
          {others.map((p) => (
            <ArticleCard key={p.slug} post={p} />
          ))}
        </SimpleGrid>
      </Section>
    </Container>
  );
};
