import { Anchor, Container, Image, Skeleton, Text } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { clipText, mediaUrl, type PostKind } from '@afaq/shared';
import { ApiError } from '../api/client';
import { dateText } from '../features/applications/format';
import { Markdown } from '../features/content/Markdown';
import { loc } from '../pages/admin/catalog/format';
import { usePost } from './api';
import { PageHeader } from './components';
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
      </Container>
    </article>
  );
};
