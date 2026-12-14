import {
  Anchor,
  Button,
  Grid,
  Group,
  Paper,
  SegmentedControl,
  Stack,
  Switch,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { POST_LIMITS, type PostDetail, type PostKind } from '@afaq/shared';
import { api } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { confirmAction } from '../../../features/applications/confirm';
import { Markdown } from '../../../features/content/Markdown';
import { MediaField } from '../../../features/content/MediaPicker';
import { notify } from '../../../ui/notify';
import { loc } from '../catalog/format';
import { formatDate, StatusBadge } from './PostsPage';
import { DateTimeField } from '../../../ui/dates';

type Form = {
  slug: string;
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  bodyAr: string;
  bodyEn: string;
  coverMediaId: string | null;
  isPublished: boolean;
  /** قيمة حقل datetime-local بالتوقيت المحلي أو فارغ */
  publishedAt: string;
};

const pad = (n: number) => String(n).padStart(2, '0');
/** ISO ← قيمة datetime-local بتوقيت المتصفح */
export const toLocalInput = (iso: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (v: string): string | null => (v ? new Date(v).toISOString() : null);

const formOf = (p: PostDetail | null): Form => ({
  slug: p?.slug ?? '',
  titleAr: p?.titleAr ?? '',
  titleEn: p?.titleEn ?? '',
  summaryAr: p?.summaryAr ?? '',
  summaryEn: p?.summaryEn ?? '',
  bodyAr: p?.bodyAr ?? '',
  bodyEn: p?.bodyEn ?? '',
  coverMediaId: p?.coverMediaId ?? null,
  isPublished: p?.isPublished ?? false,
  publishedAt: toLocalInput(p?.publishedAt ?? null),
});

const bodyOf = (f: Form) => {
  const { slug, publishedAt, ...rest } = f;
  return { ...rest, ...(slug ? { slug } : {}), publishedAt: fromLocalInput(publishedAt) };
};

/** محرر النص مع تبويب معاينة (Markdown) */
const BodyEditor = ({
  label,
  value,
  onChange,
  dir,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  dir: 'rtl' | 'ltr';
}) => {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  return (
    <Stack gap={6}>
      <Group justify="space-between">
        <Text size="sm" fw={500} component="span">
          {label}
        </Text>
        <SegmentedControl
          size="xs"
          aria-label={label}
          value={mode}
          onChange={(v) => setMode(v as typeof mode)}
          data={[
            { value: 'write', label: t('admin.content.write') },
            { value: 'preview', label: t('admin.content.preview') },
          ]}
        />
      </Group>
      {mode === 'write' ? (
        <Textarea
          aria-label={label}
          description={t('admin.content.markdownHint')}
          dir={dir}
          autosize
          minRows={12}
          maxRows={30}
          maxLength={POST_LIMITS.body}
          value={value}
          onChange={(e) => onChange(e.currentTarget.value)}
        />
      ) : (
        <Paper withBorder p="md" mih={200}>
          {value.trim() ? (
            <Markdown dir={dir}>{value}</Markdown>
          ) : (
            <Text c="dimmed">{t('admin.content.emptyPreview')}</Text>
          )}
        </Paper>
      )}
    </Stack>
  );
};

export const PostEditorPage = ({ kind, id }: { kind: PostKind; id: string }) => {
  const isNew = id === 'new';
  const post = useQuery({
    queryKey: ['admin', 'post', id],
    queryFn: () => api.get<PostDetail>(`/api/v1/admin/posts/${id}`),
    enabled: !isNew,
  });
  if (!isNew && !post.data) return null;
  return <Editor kind={kind} post={isNew ? null : post.data!} />;
};

const Editor = ({ kind, post }: { kind: PostKind; post: PostDetail | null }) => {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [form, setForm] = useState<Form>(() => formOf(post));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const text = (k: keyof Form) => ({
    value: form[k] as string,
    onChange: (e: { currentTarget: { value: string } }) => set(k, e.currentTarget.value as never),
  });
  const list = kind === 'page' ? '/admin/pages' : '/admin/articles';
  // العنوان مطلوب باللغتين، والإنجليزي في تبويب مخفي: يُفتح تبويب الحقل الناقص ويُعلَّم بدل رسالة عامة
  const [tab, setTab] = useState<string | null>('ar');
  const [checked, setChecked] = useState(false);
  const missingAr = !form.titleAr.trim();
  const missingEn = !form.titleEn.trim();
  const requiredError = (missing: boolean) =>
    checked && missing ? t('admin.content.titleRequired') : undefined;
  const onError = (err: unknown) =>
    notify({ color: 'red', message: errorText(t, err, 'admin.content.errors') });

  const save = useMutation({
    mutationFn: async () => {
      if (post) {
        await api.patch(`/api/v1/admin/posts/${post.id}`, bodyOf(form));
        return post.id;
      }
      return (await api.post<{ id: string }>('/api/v1/admin/posts', { kind, ...bodyOf(form) })).id;
    },
    onSuccess: (newId) => {
      notify({ color: 'teal', message: t('admin.content.saved') });
      void qc.invalidateQueries({ queryKey: ['admin'] });
      if (!post) {
        void navigate({
          to: kind === 'page' ? '/admin/pages/$id' : '/admin/articles/$id',
          params: { id: newId },
        });
      }
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/api/v1/admin/posts/${post!.id}`),
    onSuccess: () => {
      notify({ color: 'teal', message: t('admin.content.deleted') });
      void qc.invalidateQueries({ queryKey: ['admin'] });
      void navigate({ to: list });
    },
    onError,
  });

  const heading = post
    ? loc(i18n.language, post.titleAr, post.titleEn)
    : t(kind === 'page' ? 'admin.content.addPage' : 'admin.content.addArticle');

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setChecked(true);
        if (missingAr || missingEn) {
          setTab(missingAr ? 'ar' : 'en');
          notify({ color: 'red', message: t('admin.content.titleRequired') });
          return;
        }
        save.mutate();
      }}
      noValidate
    >
      <Stack>
        <Anchor renderRoot={(props) => <Link {...props} to={list} />} size="sm">
          {t('admin.content.back')}
        </Anchor>
        <Group justify="space-between">
          <Group gap="sm">
            <Title order={1} size="h2">
              {heading}
            </Title>
            {post && <StatusBadge post={post} />}
          </Group>
          <Group>
            {post && (
              <Button
                variant="subtle"
                color="red"
                onClick={() =>
                  confirmAction({
                    title: t('admin.content.delete'),
                    body: t('admin.content.confirmDelete', { name: heading }),
                    confirm: t('admin.content.delete'),
                    danger: true,
                    onConfirm: () => remove.mutate(),
                  })
                }
              >
                {t('admin.content.delete')}
              </Button>
            )}
            <Button type="submit" loading={save.isPending}>
              {t('admin.content.save')}
            </Button>
          </Group>
        </Group>
        {post?.updatedByName && (
          <Text size="sm" c="dimmed">
            {t('admin.content.updated')}: {formatDate(i18n.language, post.updatedAt)} ·{' '}
            {t('admin.content.updatedBy', { name: post.updatedByName })}
          </Text>
        )}
        <Grid gap="lg">
          <Grid.Col span={{ base: 12, md: 8 }}>
            <Tabs value={tab} onChange={setTab} keepMounted={false}>
              <Tabs.List>
                <Tabs.Tab value="ar" color={checked && missingAr ? 'red' : undefined}>
                  {t('admin.content.arabic')}
                </Tabs.Tab>
                <Tabs.Tab value="en" color={checked && missingEn ? 'red' : undefined}>
                  {t('admin.content.english')}
                </Tabs.Tab>
              </Tabs.List>
              <Tabs.Panel value="ar" pt="md">
                <Stack>
                  <TextInput
                    label={t('admin.content.titleAr')}
                    required
                    error={requiredError(missingAr)}
                    maxLength={POST_LIMITS.title}
                    {...text('titleAr')}
                  />
                  <Textarea
                    label={t('admin.content.summaryAr')}
                    description={t('admin.content.summaryHint')}
                    autosize
                    minRows={2}
                    maxLength={POST_LIMITS.summary}
                    {...text('summaryAr')}
                  />
                  <BodyEditor
                    label={t('admin.content.bodyAr')}
                    dir="rtl"
                    value={form.bodyAr}
                    onChange={(v) => set('bodyAr', v)}
                  />
                </Stack>
              </Tabs.Panel>
              <Tabs.Panel value="en" pt="md">
                <Stack>
                  <TextInput
                    label={t('admin.content.titleEn')}
                    required
                    error={requiredError(missingEn)}
                    dir="ltr"
                    maxLength={POST_LIMITS.title}
                    {...text('titleEn')}
                  />
                  <Textarea
                    label={t('admin.content.summaryEn')}
                    description={t('admin.content.summaryHint')}
                    dir="ltr"
                    autosize
                    minRows={2}
                    maxLength={POST_LIMITS.summary}
                    {...text('summaryEn')}
                  />
                  <BodyEditor
                    label={t('admin.content.bodyEn')}
                    dir="ltr"
                    value={form.bodyEn}
                    onChange={(v) => set('bodyEn', v)}
                  />
                </Stack>
              </Tabs.Panel>
            </Tabs>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 4 }}>
            <Paper withBorder p="md">
              <Stack>
                <Switch
                  label={t('admin.content.isPublished')}
                  checked={form.isPublished}
                  onChange={(e) => set('isPublished', e.currentTarget.checked)}
                />
                <DateTimeField
                  label={t('admin.content.publishedAt')}
                  description={t('admin.content.publishedAtHint')}
                  value={form.publishedAt}
                  onChange={(v) => set('publishedAt', v)}
                />
                <TextInput
                  label={t('admin.content.slug')}
                  description={t('admin.content.slugHint')}
                  dir="ltr"
                  maxLength={120}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  required={!!post}
                  {...text('slug')}
                />
                <MediaField
                  label={t('admin.content.cover')}
                  value={form.coverMediaId}
                  onChange={(v) => set('coverMediaId', v)}
                />
              </Stack>
            </Paper>
          </Grid.Col>
        </Grid>
      </Stack>
    </form>
  );
};
