import { Stack, Text, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { DocumentRow } from '@afaq/shared';
import { api } from '../../api/client';
import { DocumentsPanel } from '../../features/applications/DocumentsPanel';

export const PortalDocumentsPage = () => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const docs = useQuery({
    queryKey: ['portal', 'documents'],
    queryFn: () => api.get<DocumentRow[]>('/api/v1/portal/documents'),
  });
  return (
    <Stack>
      <Title order={2} size="h3">
        {t('portal.nav.documents')}
      </Title>
      <Text c="dimmed" size="sm">
        {t('portal.documentsHint')}
      </Text>
      <DocumentsPanel
        documents={docs.data ?? []}
        uploadPath="/api/v1/portal/documents"
        documentsBase="/api/v1/portal/documents"
        allowDelete
        onChanged={() => void qc.invalidateQueries({ queryKey: ['portal'] })}
      />
    </Stack>
  );
};
