import { ActionIcon, Button, FileInput, Group, Select, Stack, Table, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconDownload, IconTrash, IconUpload } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DOCUMENT_ACCEPT,
  DOCUMENT_CATEGORIES,
  MAX_DOCUMENT_BYTES,
  type DocumentCategory,
  type DocumentRow,
} from '@afaq/shared';
import { api, ApiError, downloadFile, uploadFile } from '../../api/client';
import { errorText } from '../../auth/errors';
import { notify } from '../../ui/notify';
import { dateText, sizeText } from './format';

type Props = {
  documents: DocumentRow[];
  /** POST للرفع (يُضاف إليه ?category=...&applicationId=...) أو undefined لإخفاء الرفع */
  uploadPath?: string;
  applicationId?: string;
  /** أساس مسارات التنزيل والحذف: `${base}/${id}/file` و`${base}/${id}` */
  documentsBase: string;
  /** يحذف ما يسمح به الخادم (canDelete) فقط إن كان true */
  allowDelete: boolean;
  onChanged: () => void;
};

export const DocumentsPanel = ({
  documents,
  uploadPath,
  applicationId,
  documentsBase,
  allowDelete,
  onChanged,
}: Props) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [category, setCategory] = useState<DocumentCategory | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const fail = (err: unknown) =>
    notify({ color: 'red', message: errorText(t, err, 'admin.errors') });

  const upload = useMutation({
    mutationFn: () => {
      if (file && file.size > MAX_DOCUMENT_BYTES) {
        throw new ApiError(413, 'FILE_TOO_LARGE', 'too large');
      }
      const q = new URLSearchParams({ category: category! });
      if (applicationId) q.set('applicationId', applicationId);
      return uploadFile(`${uploadPath}?${q}`, file!);
    },
    onSuccess: () => {
      notify({ color: 'teal', message: t('applications.uploaded') });
      setFile(null);
      setFileKey((k) => k + 1);
      onChanged();
    },
    onError: fail,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`${documentsBase}/${id}`),
    onSuccess: () => {
      notify({ color: 'teal', message: t('applications.docDeleted') });
      onChanged();
    },
    onError: fail,
  });

  const confirmDelete = (d: DocumentRow) =>
    modals.openConfirmModal({
      title: t('applications.confirmDeleteDoc', { name: d.originalName }),
      labels: { confirm: t('applications.delete'), cancel: t('portal.cancel') },
      confirmProps: { color: 'red' },
      closeButtonProps: { 'aria-label': t('actions.close') },
      onConfirm: () => remove.mutate(d.id),
    });

  // على الجوال تُخفى الأعمدة الثانوية (الحجم والرافع والتاريخ) فيظهر زرا التنزيل والحذف بلا تمرير أفقي
  return (
    <Stack>
      {documents.length === 0 ? (
        <Text c="dimmed">{t('applications.noDocuments')}</Text>
      ) : (
        <Table.ScrollContainer minWidth={320}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('applications.name')}</Table.Th>
                <Table.Th>{t('applications.category')}</Table.Th>
                <Table.Th visibleFrom="sm">{t('applications.size')}</Table.Th>
                <Table.Th visibleFrom="sm">{t('applications.uploadedBy')}</Table.Th>
                <Table.Th visibleFrom="sm">{t('applications.date')}</Table.Th>
                <Table.Th>{t('applications.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {documents.map((d) => (
                <Table.Tr key={d.id}>
                  <Table.Td style={{ wordBreak: 'break-word' }}>{d.originalName}</Table.Td>
                  <Table.Td>{t(`applications.categories.${d.category}`)}</Table.Td>
                  <Table.Td visibleFrom="sm">{sizeText(lang, d.sizeBytes)}</Table.Td>
                  <Table.Td visibleFrom="sm">{d.uploadedByName}</Table.Td>
                  <Table.Td visibleFrom="sm">{dateText(lang, d.createdAt)}</Table.Td>
                  <Table.Td>
                    <Group gap={4} wrap="nowrap">
                      <ActionIcon
                        variant="subtle"
                        aria-label={t('applications.download', { name: d.originalName })}
                        onClick={() =>
                          void downloadFile(`${documentsBase}/${d.id}/file`, d.originalName).catch(
                            fail,
                          )
                        }
                      >
                        <IconDownload size={18} aria-hidden />
                      </ActionIcon>
                      {allowDelete && d.canDelete && (
                        <ActionIcon
                          variant="subtle"
                          color="red"
                          aria-label={t('applications.deleteDoc', { name: d.originalName })}
                          onClick={() => confirmDelete(d)}
                        >
                          <IconTrash size={18} aria-hidden />
                        </ActionIcon>
                      )}
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {uploadPath && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (file && category) upload.mutate();
          }}
        >
          <Group align="end" wrap="wrap">
            <Select
              label={t('applications.category')}
              data={DOCUMENT_CATEGORIES.map((c) => ({
                value: c,
                label: t(`applications.categories.${c}`),
              }))}
              value={category}
              onChange={(v) => setCategory(v as DocumentCategory | null)}
              required
              w={200}
            />
            <FileInput
              key={fileKey}
              label={t('applications.file')}
              description={t('applications.uploadHint')}
              accept={DOCUMENT_ACCEPT}
              value={file}
              onChange={setFile}
              clearable
              required
              w={260}
              leftSection={<IconUpload size={16} aria-hidden />}
            />
            <Button type="submit" loading={upload.isPending} disabled={!file || !category}>
              {t('applications.upload')}
            </Button>
          </Group>
        </form>
      )}
    </Stack>
  );
};
