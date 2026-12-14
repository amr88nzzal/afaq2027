import {
  ActionIcon,
  Badge,
  Button,
  Card,
  CopyButton,
  FileButton,
  Group,
  Image,
  Modal,
  Pagination,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconCopy, IconPencil, IconTrash } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MEDIA_ACCEPT, mediaUrl, type MediaRow } from '@afaq/shared';
import { api } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { can, useAuth } from '../../../auth/store';
import { confirmAction } from '../../../features/applications/confirm';
import { MEDIA_PAGE_SIZE, useMediaList } from '../../../features/content/api';
import { useMediaUpload } from '../../../features/content/MediaPicker';
import { notify } from '../../../ui/notify';

const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

export const MediaPage = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const canDelete = can(user, 'content.manage');
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<MediaRow | null>(null);
  const list = useMediaList(debounced, page);
  const { upload, busy } = useMediaUpload();
  const total = list.data?.meta?.total ?? 0;
  const alt = (m: MediaRow) => (i18n.language === 'en' ? m.altEn || m.altAr : m.altAr || m.altEn);

  const onError = (err: unknown) =>
    notify({ color: 'red', message: errorText(t, err, 'admin.content.errors') });
  const save = useMutation({
    mutationFn: (v: { id: string; altAr: string; altEn: string }) =>
      api.patch(`/api/v1/admin/media/${v.id}`, { altAr: v.altAr, altEn: v.altEn }),
    onSuccess: () => {
      notify({ color: 'teal', message: t('admin.content.saved') });
      setEditing(null);
      void qc.invalidateQueries({ queryKey: ['admin', 'media'] });
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/api/v1/admin/media/${id}`),
    onSuccess: () => {
      notify({ color: 'teal', message: t('admin.content.deleted') });
      void qc.invalidateQueries({ queryKey: ['admin', 'media'] });
    },
    onError,
  });

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={1} size="h2">
          {t('admin.content.media')}
        </Title>
        <FileButton
          multiple
          accept={MEDIA_ACCEPT.join(',')}
          onChange={(files) => files.length && void upload(files)}
        >
          {(props) => (
            <Button {...props} loading={busy}>
              {t('admin.content.upload')}
            </Button>
          )}
        </FileButton>
      </Group>
      <Text c="dimmed" size="sm">
        {t('admin.content.mediaHint')}
      </Text>
      <TextInput
        label={t('admin.content.mediaSearch')}
        type="search"
        value={search}
        onChange={(e) => {
          setSearch(e.currentTarget.value);
          setPage(1);
        }}
        maw={320}
      />
      {list.data && total === 0 && <Text c="dimmed">{t('admin.content.noMedia')}</Text>}
      <SimpleGrid cols={{ base: 1, xs: 2, md: 3, lg: 4 }}>
        {list.data?.data.map((m) => (
          <Card key={m.id} withBorder padding="sm" component="article" aria-label={m.fileName}>
            <Card.Section>
              <Image
                src={mediaUrl(m.id)}
                alt={alt(m) ?? ''}
                h={140}
                fit="contain"
                bg="var(--mantine-color-default-hover)"
              />
            </Card.Section>
            <Stack gap={4} mt="sm">
              <Text size="sm" fw={500} truncate="end" dir="auto">
                {m.fileName}
              </Text>
              <Text size="xs" c="dimmed" dir="ltr" ta="start">
                {m.width}×{m.height} · {kb(m.sizeBytes)}
              </Text>
              <Group justify="space-between" wrap="nowrap">
                <Badge variant="light" color={m.usageCount ? 'teal' : 'gray'}>
                  {m.usageCount
                    ? t('admin.content.inUse', { count: m.usageCount })
                    : t('admin.content.unused')}
                </Badge>
                <Group gap={4} wrap="nowrap">
                  <ActionIcon
                    variant="subtle"
                    onClick={() => setEditing(m)}
                    aria-label={t('admin.content.details', { name: m.fileName })}
                  >
                    <IconPencil size={16} aria-hidden />
                  </ActionIcon>
                  <CopyButton value={`${window.location.origin}${mediaUrl(m.id)}`}>
                    {({ copied, copy }) => (
                      <Tooltip
                        label={t(copied ? 'admin.content.copied' : 'admin.content.copyLink')}
                      >
                        <ActionIcon
                          variant="subtle"
                          onClick={copy}
                          aria-label={`${t('admin.content.copyLink')}: ${m.fileName}`}
                        >
                          <IconCopy size={16} aria-hidden />
                        </ActionIcon>
                      </Tooltip>
                    )}
                  </CopyButton>
                  {canDelete && m.usageCount === 0 && (
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      aria-label={`${t('admin.content.delete')}: ${m.fileName}`}
                      onClick={() =>
                        confirmAction({
                          title: t('admin.content.delete'),
                          body: t('admin.content.confirmDelete', { name: m.fileName }),
                          confirm: t('admin.content.delete'),
                          danger: true,
                          onConfirm: () => remove.mutate(m.id),
                        })
                      }
                    >
                      <IconTrash size={16} aria-hidden />
                    </ActionIcon>
                  )}
                </Group>
              </Group>
            </Stack>
          </Card>
        ))}
      </SimpleGrid>
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {t('admin.content.total', { count: total })}
        </Text>
        {total > MEDIA_PAGE_SIZE && (
          <Pagination total={Math.ceil(total / MEDIA_PAGE_SIZE)} value={page} onChange={setPage} />
        )}
      </Group>
      {editing && (
        <AltModal
          media={editing}
          busy={save.isPending}
          onClose={() => setEditing(null)}
          onSubmit={(v) => save.mutate({ id: editing.id, ...v })}
        />
      )}
    </Stack>
  );
};

const AltModal = ({
  media,
  busy,
  onClose,
  onSubmit,
}: {
  media: MediaRow;
  busy: boolean;
  onClose: () => void;
  onSubmit: (v: { altAr: string; altEn: string }) => void;
}) => {
  const { t } = useTranslation();
  const [altAr, setAltAr] = useState(media.altAr ?? '');
  const [altEn, setAltEn] = useState(media.altEn ?? '');
  return (
    <Modal opened onClose={onClose} title={t('admin.content.editMedia')} centered>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ altAr, altEn });
        }}
      >
        <Stack>
          <Image
            src={mediaUrl(media.id)}
            alt={altAr || altEn || ''}
            h={160}
            fit="contain"
            bg="var(--mantine-color-default-hover)"
          />
          <Text size="sm" c="dimmed">
            {t('admin.content.altHint')}
          </Text>
          <Textarea
            label={t('admin.content.altAr')}
            maxLength={300}
            autosize
            value={altAr}
            onChange={(e) => setAltAr(e.currentTarget.value)}
          />
          <Textarea
            label={t('admin.content.altEn')}
            dir="ltr"
            maxLength={300}
            autosize
            value={altEn}
            onChange={(e) => setAltEn(e.currentTarget.value)}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('admin.content.cancel')}
            </Button>
            <Button type="submit" loading={busy}>
              {t('admin.content.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
};
