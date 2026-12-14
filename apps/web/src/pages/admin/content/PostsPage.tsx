import {
  Anchor,
  Badge,
  Button,
  Group,
  Pagination,
  SegmentedControl,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PostKind, PostRow } from '@afaq/shared';
import { apiRequest } from '../../../api/client';
import { loc } from '../catalog/format';

const PAGE_SIZE = 25;

/** حالة النشر كما يراها الزائر: مسودة، مجدول (وقت النشر لم يحن)، منشور */
export const postStatus = (p: Pick<PostRow, 'isPublished' | 'publishedAt'>, now = Date.now()) =>
  !p.isPublished
    ? 'draft'
    : p.publishedAt && new Date(p.publishedAt).getTime() > now
      ? 'scheduled'
      : 'published';

export const StatusBadge = ({ post }: { post: Pick<PostRow, 'isPublished' | 'publishedAt'> }) => {
  const { t } = useTranslation();
  const s = postStatus(post);
  return (
    <Badge
      miw="max-content"
      variant="light"
      color={s === 'published' ? 'teal' : s === 'scheduled' ? 'blue' : 'gray'}
    >
      {t(`admin.content.${s}`)}
    </Badge>
  );
};

export const formatDate = (lang: string, iso: string) =>
  new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ar', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));

export const PostsPage = ({ kind }: { kind: PostKind }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const [status, setStatus] = useState<'all' | 'true' | 'false'>('all');
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ kind, page: String(page), pageSize: String(PAGE_SIZE) });
  if (debounced) params.set('search', debounced);
  if (status !== 'all') params.set('published', status);
  const list = useQuery({
    queryKey: ['admin', 'posts', kind, debounced, status, page],
    queryFn: () => apiRequest<PostRow[], { total: number }>('GET', `/api/v1/admin/posts?${params}`),
  });
  const total = list.data?.meta?.total ?? 0;
  const detail = kind === 'page' ? '/admin/pages/$id' : '/admin/articles/$id';

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={1} size="h2">
          {t(kind === 'page' ? 'admin.content.pages' : 'admin.content.articles')}
        </Title>
        <Button renderRoot={(props) => <Link {...props} to={detail} params={{ id: 'new' }} />}>
          {t(kind === 'page' ? 'admin.content.addPage' : 'admin.content.addArticle')}
        </Button>
      </Group>
      <Group align="end">
        <TextInput
          label={t('admin.content.search')}
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
            setPage(1);
          }}
          maw={280}
        />
        <SegmentedControl
          aria-label={t('admin.content.status')}
          value={status}
          onChange={(v) => {
            setStatus(v as typeof status);
            setPage(1);
          }}
          data={[
            { value: 'all', label: t('admin.content.all') },
            { value: 'true', label: t('admin.content.published') },
            { value: 'false', label: t('admin.content.draft') },
          ]}
        />
      </Group>
      <Table.ScrollContainer minWidth={640}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('admin.content.title')}</Table.Th>
              <Table.Th>{t('admin.content.slug')}</Table.Th>
              <Table.Th>{t('admin.content.status')}</Table.Th>
              <Table.Th>{t('admin.content.updated')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.data?.data.map((p) => (
              <Table.Tr key={p.id}>
                <Table.Td>
                  <Anchor
                    renderRoot={(props) => <Link {...props} to={detail} params={{ id: p.id }} />}
                  >
                    {loc(lang, p.titleAr, p.titleEn)}
                  </Anchor>
                </Table.Td>
                <Table.Td dir="ltr" ta="start">
                  {p.slug}
                </Table.Td>
                <Table.Td>
                  <StatusBadge post={p} />
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{formatDate(lang, p.updatedAt)}</Text>
                  {p.updatedByName && (
                    <Text size="xs" c="dimmed">
                      {t('admin.content.updatedBy', { name: p.updatedByName })}
                    </Text>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {list.data && total === 0 && <Text c="dimmed">{t('admin.content.empty')}</Text>}
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {t('admin.content.total', { count: total })}
        </Text>
        {total > PAGE_SIZE && (
          <Pagination total={Math.ceil(total / PAGE_SIZE)} value={page} onChange={setPage} />
        )}
      </Group>
    </Stack>
  );
};
