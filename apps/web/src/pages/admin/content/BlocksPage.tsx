import {
  ActionIcon,
  Badge,
  Button,
  Code,
  Group,
  Modal,
  NumberInput,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BLOCK_BODY_MAX, SEED_BLOCK_KEYS, type BlockRow } from '@afaq/shared';
import { api } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { confirmAction } from '../../../features/applications/confirm';
import { MediaField } from '../../../features/content/MediaPicker';
import { notify } from '../../../ui/notify';
import { loc } from '../catalog/format';

type Form = Omit<BlockRow, 'id' | 'updatedAt' | keyof Texts> & Texts;
type Texts = {
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  linkUrl: string;
  linkLabelAr: string;
  linkLabelEn: string;
};

const formOf = (b: BlockRow | null): Form => ({
  key: b?.key ?? '',
  titleAr: b?.titleAr ?? '',
  titleEn: b?.titleEn ?? '',
  bodyAr: b?.bodyAr ?? '',
  bodyEn: b?.bodyEn ?? '',
  mediaId: b?.mediaId ?? null,
  linkUrl: b?.linkUrl ?? '',
  linkLabelAr: b?.linkLabelAr ?? '',
  linkLabelEn: b?.linkLabelEn ?? '',
  isActive: b?.isActive ?? true,
  sortOrder: b?.sortOrder ?? 0,
});

const SEEDED = new Set<string>(SEED_BLOCK_KEYS);

export const BlocksPage = () => {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<BlockRow | 'new' | null>(null);
  const list = useQuery({
    queryKey: ['admin', 'blocks'],
    queryFn: () => api.get<BlockRow[]>('/api/v1/admin/blocks'),
  });
  const onError = (err: unknown) =>
    notify({ color: 'red', message: errorText(t, err, 'admin.content.errors') });
  const done = (message: string) => {
    notify({ color: 'teal', message });
    setEditing(null);
    void qc.invalidateQueries({ queryKey: ['admin', 'blocks'] });
  };
  const save = useMutation({
    mutationFn: async (form: Form) => {
      if (editing && editing !== 'new') {
        // المفتاح ثابت بعد الإنشاء فلا يُرسل
        const rest: Partial<Form> = { ...form };
        delete rest.key;
        await api.patch(`/api/v1/admin/blocks/${editing.id}`, rest);
      } else {
        await api.post('/api/v1/admin/blocks', form);
      }
    },
    onSuccess: () => done(t('admin.content.saved')),
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/api/v1/admin/blocks/${id}`),
    onSuccess: () => done(t('admin.content.deleted')),
    onError,
  });

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={1} size="h2">
          {t('admin.content.blocks')}
        </Title>
        <Button onClick={() => setEditing('new')}>{t('admin.content.addBlock')}</Button>
      </Group>
      <Text c="dimmed" size="sm">
        {t('admin.content.blocksHint')}
      </Text>
      <Table.ScrollContainer minWidth={560}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('admin.content.key')}</Table.Th>
              <Table.Th>{t('admin.content.title')}</Table.Th>
              <Table.Th>{t('admin.content.status')}</Table.Th>
              <Table.Th>{t('admin.content.actions')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.data?.map((b) => {
              const title = loc(i18n.language, b.titleAr, b.titleEn) || t('admin.content.untitled');
              return (
                <Table.Tr key={b.id}>
                  <Table.Td>
                    <Code>{b.key}</Code>
                  </Table.Td>
                  <Table.Td>{title}</Table.Td>
                  <Table.Td>
                    <Badge variant="light" color={b.isActive ? 'teal' : 'gray'} miw="max-content">
                      {t(b.isActive ? 'admin.content.active' : 'admin.content.inactive')}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4} wrap="nowrap">
                      <ActionIcon
                        variant="subtle"
                        onClick={() => setEditing(b)}
                        aria-label={`${t('admin.content.edit')}: ${b.key}`}
                      >
                        <IconPencil size={16} aria-hidden />
                      </ActionIcon>
                      {!SEEDED.has(b.key) && (
                        <ActionIcon
                          variant="subtle"
                          color="red"
                          aria-label={`${t('admin.content.delete')}: ${b.key}`}
                          onClick={() =>
                            confirmAction({
                              title: t('admin.content.delete'),
                              body: t('admin.content.confirmDelete', { name: b.key }),
                              confirm: t('admin.content.delete'),
                              danger: true,
                              onConfirm: () => remove.mutate(b.id),
                            })
                          }
                        >
                          <IconTrash size={16} aria-hidden />
                        </ActionIcon>
                      )}
                    </Group>
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {editing && (
        <BlockModal
          block={editing === 'new' ? null : editing}
          busy={save.isPending}
          onClose={() => setEditing(null)}
          onSubmit={(f) => save.mutate(f)}
        />
      )}
    </Stack>
  );
};

const BlockModal = ({
  block,
  busy,
  onClose,
  onSubmit,
}: {
  block: BlockRow | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (f: Form) => void;
}) => {
  const { t } = useTranslation();
  const [form, setForm] = useState<Form>(() => formOf(block));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const text = (k: keyof Texts | 'key') => ({
    value: form[k],
    onChange: (e: { currentTarget: { value: string } }) => set(k, e.currentTarget.value),
  });
  return (
    <Modal
      opened
      onClose={onClose}
      title={t(block ? 'admin.content.editBlock' : 'admin.content.addBlock')}
      size="xl"
      centered
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(form);
        }}
      >
        <Stack>
          <TextInput
            label={t('admin.content.key')}
            description={t('admin.content.keyHint')}
            dir="ltr"
            required
            disabled={!!block}
            maxLength={80}
            pattern="[a-z][a-z0-9_]*(\.[a-z0-9_]+){1,3}"
            {...text('key')}
          />
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput label={t('admin.content.titleAr')} maxLength={200} {...text('titleAr')} />
            <TextInput
              label={t('admin.content.titleEn')}
              dir="ltr"
              maxLength={200}
              {...text('titleEn')}
            />
          </SimpleGrid>
          <Textarea
            label={t('admin.content.bodyAr')}
            description={t('admin.content.markdownHint')}
            autosize
            minRows={3}
            maxRows={10}
            maxLength={BLOCK_BODY_MAX}
            {...text('bodyAr')}
          />
          <Textarea
            label={t('admin.content.bodyEn')}
            dir="ltr"
            autosize
            minRows={3}
            maxRows={10}
            maxLength={BLOCK_BODY_MAX}
            {...text('bodyEn')}
          />
          <TextInput
            label={t('admin.content.linkUrl')}
            description={t('admin.content.linkUrlHint')}
            dir="ltr"
            maxLength={500}
            {...text('linkUrl')}
          />
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              label={t('admin.content.linkLabelAr')}
              maxLength={100}
              {...text('linkLabelAr')}
            />
            <TextInput
              label={t('admin.content.linkLabelEn')}
              dir="ltr"
              maxLength={100}
              {...text('linkLabelEn')}
            />
          </SimpleGrid>
          <MediaField
            label={t('admin.content.image')}
            value={form.mediaId}
            onChange={(v) => set('mediaId', v)}
          />
          <Group align="end">
            <NumberInput
              label={t('admin.content.sortOrder')}
              min={0}
              max={1000}
              allowDecimal={false}
              value={form.sortOrder}
              onChange={(v) => set('sortOrder', Number(v) || 0)}
              maw={160}
            />
            <Switch
              label={t('admin.content.isActive')}
              checked={form.isActive}
              onChange={(e) => set('isActive', e.currentTarget.checked)}
              mb={8}
            />
          </Group>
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
