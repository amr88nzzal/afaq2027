import { Anchor, Stack, Text, Title } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { ApplicationInput } from '@afaq/shared';
import { api } from '../../api/client';
import { errorText } from '../../auth/errors';
import { ApplicationForm } from '../../features/applications/ApplicationForm';
import { notify } from '../../ui/notify';

export const NewApplicationPage = () => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: (input: ApplicationInput) =>
      api.post<{ id: string }>('/api/v1/portal/applications', input),
    onSuccess: (data) => {
      notify({ color: 'teal', message: t('portal.created') });
      void qc.invalidateQueries({ queryKey: ['portal'] });
      void navigate({ to: '/portal/applications/$id', params: { id: data.id } });
    },
    onError: (err) => notify({ color: 'red', message: errorText(t, err, 'admin.errors') }),
  });
  return (
    <Stack maw={720}>
      <Anchor renderRoot={(props) => <Link {...props} to="/portal" />} size="sm">
        {t('portal.back')}
      </Anchor>
      <Title order={3}>{t('portal.newApplication')}</Title>
      <Text c="dimmed" size="sm">
        {t('portal.draftHint')}
      </Text>
      <ApplicationForm
        busy={create.isPending}
        submitLabel={t('portal.createDraft')}
        withStatement
        onSubmit={create.mutate}
      />
    </Stack>
  );
};
