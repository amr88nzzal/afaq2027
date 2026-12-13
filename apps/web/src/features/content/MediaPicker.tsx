import {
  Button,
  FileButton,
  Group,
  Image,
  Input,
  Modal,
  Pagination,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import { useDebouncedValue, useDisclosure } from '@mantine/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MEDIA_ACCEPT, mediaUrl, type MediaRow } from '@afaq/shared';
import { uploadFile } from '../../api/client';
import { errorText } from '../../auth/errors';
import { notify } from '../../ui/notify';
import { MEDIA_PAGE_SIZE, useMediaList } from './api';

/** يرفع الصور واحدة تلو الأخرى ويعيد ما نجح؛ الخطأ يظهر لكل ملف */
export const useMediaUpload = () => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const upload = async (files: File[]): Promise<MediaRow[]> => {
    setBusy(true);
    const done: MediaRow[] = [];
    try {
      for (const file of files) {
        try {
          done.push(await uploadFile<MediaRow>('/api/v1/admin/media', file));
        } catch (err) {
          notify({
            color: 'red',
            title: file.name,
            message: errorText(t, err, 'admin.content.errors'),
          });
        }
      }
      if (done.length) {
        notify({ color: 'teal', message: t('admin.content.uploaded', { count: done.length }) });
        void qc.invalidateQueries({ queryKey: ['admin', 'media'] });
      }
      return done;
    } finally {
      setBusy(false);
    }
  };
  return { upload, busy };
};

/** نافذة اختيار صورة من المكتبة (مع رفع جديد) */
export const MediaPickerModal = ({
  onPick,
  onClose,
}: {
  onPick: (media: MediaRow) => void;
  onClose: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const list = useMediaList(debounced, page);
  const { upload, busy } = useMediaUpload();
  const total = list.data?.meta?.total ?? 0;
  const alt = (m: MediaRow) => (i18n.language === 'en' ? m.altEn || m.altAr : m.altAr || m.altEn);

  return (
    <Modal opened onClose={onClose} title={t('admin.content.pickTitle')} size="xl" centered>
      <Stack>
        <Group align="end" justify="space-between">
          <TextInput
            label={t('admin.content.mediaSearch')}
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.currentTarget.value);
              setPage(1);
            }}
            maw={280}
          />
          <FileButton
            accept={MEDIA_ACCEPT.join(',')}
            onChange={async (file) => {
              if (!file) return;
              const [m] = await upload([file]);
              if (m) onPick(m);
            }}
          >
            {(props) => (
              <Button {...props} loading={busy}>
                {t('admin.content.upload')}
              </Button>
            )}
          </FileButton>
        </Group>
        {list.data && total === 0 && <Text c="dimmed">{t('admin.content.noMedia')}</Text>}
        <SimpleGrid cols={{ base: 2, sm: 4 }}>
          {list.data?.data.map((m) => (
            <UnstyledButton
              key={m.id}
              onClick={() => onPick(m)}
              aria-label={t('admin.content.pick', { name: m.fileName })}
            >
              <Stack gap={4}>
                <Image
                  src={mediaUrl(m.id)}
                  alt={alt(m) ?? ''}
                  h={100}
                  fit="contain"
                  radius="sm"
                  bg="var(--mantine-color-default-hover)"
                />
                <Text size="xs" truncate="end">
                  {m.fileName}
                </Text>
              </Stack>
            </UnstyledButton>
          ))}
        </SimpleGrid>
        {total > MEDIA_PAGE_SIZE && (
          <Pagination total={Math.ceil(total / MEDIA_PAGE_SIZE)} value={page} onChange={setPage} />
        )}
      </Stack>
    </Modal>
  );
};

/** حقل صورة في النماذج: معاينة مصغّرة + اختيار/تغيير/إزالة */
export const MediaField = ({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description?: string;
  value: string | null;
  onChange: (id: string | null) => void;
}) => {
  const { t } = useTranslation();
  const [opened, { open, close }] = useDisclosure(false);
  return (
    <Input.Wrapper label={label} description={description} labelElement="div">
      <Group mt={4}>
        {value ? (
          <Image
            src={mediaUrl(value)}
            alt={label}
            h={64}
            w={112}
            fit="contain"
            radius="sm"
            bg="var(--mantine-color-default-hover)"
          />
        ) : (
          <Text size="sm" c="dimmed">
            {t('admin.content.noImage')}
          </Text>
        )}
        <Button
          variant="default"
          size="xs"
          onClick={open}
          aria-label={`${t(value ? 'admin.content.change' : 'admin.content.choose')}: ${label}`}
        >
          {t(value ? 'admin.content.change' : 'admin.content.choose')}
        </Button>
        {value && (
          <Button
            variant="subtle"
            color="red"
            size="xs"
            onClick={() => onChange(null)}
            aria-label={`${t('admin.content.remove')}: ${label}`}
          >
            {t('admin.content.remove')}
          </Button>
        )}
      </Group>
      {opened && (
        <MediaPickerModal
          onClose={close}
          onPick={(m) => {
            onChange(m.id);
            close();
          }}
        />
      )}
    </Input.Wrapper>
  );
};
