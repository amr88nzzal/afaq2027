import { Center, Container, Pagination, SimpleGrid, Skeleton, Text } from '@mantine/core';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PAGE_META } from '@afaq/shared';
import { usePosts } from './api';
import { ArticleCard, PageHeader } from './components';
import { usePageMeta } from './head';
import { useLang, useLangParam } from './lang';

const PAGE_SIZE = 12;

export const ArticlesPage = ({ page = 1 }: { page?: number }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const navigate = useNavigate();
  const meta = PAGE_META.articles[lang];
  usePageMeta(meta.title, meta.description);
  const posts = usePosts('article', page, PAGE_SIZE);
  const pages = Math.ceil((posts.data?.meta?.total ?? 0) / PAGE_SIZE);
  return (
    <>
      <PageHeader
        title={meta.title}
        description={meta.description}
        banner="/images/section-articles.webp"
      />
      <Container size="lg" py="xl">
        {posts.isPending ? (
          <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} h={220} radius="md" />
            ))}
          </SimpleGrid>
        ) : posts.data?.data.length ? (
          <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
            {posts.data.data.map((p) => (
              <ArticleCard key={p.slug} post={p} />
            ))}
          </SimpleGrid>
        ) : (
          <Text c="dimmed" ta="center" py="xl">
            {t('site.articles.empty')}
          </Text>
        )}
        {pages > 1 && (
          <Center mt="xl">
            <Pagination
              total={pages}
              value={page}
              onChange={(p) =>
                void navigate({
                  to: '/{-$lang}/articles',
                  params: lp,
                  search: { page: p > 1 ? p : undefined },
                })
              }
              getControlProps={(control) => ({ 'aria-label': t(`site.pagination.${control}`) })}
              getItemProps={(p) => ({ 'aria-label': t('site.pagination.page', { page: p }) })}
            />
          </Center>
        )}
      </Container>
    </>
  );
};
