import { Loader, Stack, Title } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { StudentProfile, StudentProfileInput } from '@afaq/shared';
import { api } from '../../api/client';
import { errorText } from '../../auth/errors';
import { ProfileForm } from '../../features/applications/ProfileForm';
import { notify } from '../../ui/notify';
import { useMyProfile } from './PortalPage';

export const PortalProfilePage = () => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const profile = useMyProfile();
  const save = useMutation({
    mutationFn: (input: StudentProfileInput) =>
      api.put<StudentProfile>('/api/v1/portal/profile', input),
    onSuccess: (data) => {
      qc.setQueryData(['portal', 'profile'], data);
      notify({ color: 'teal', message: t('portal.saved') });
    },
    onError: (err) => notify({ color: 'red', message: errorText(t, err, 'admin.errors') }),
  });
  return (
    <Stack>
      <Title order={2} size="h3">
        {t('applications.profile.title')}
      </Title>
      {profile.data ? (
        <ProfileForm profile={profile.data} busy={save.isPending} onSubmit={save.mutate} />
      ) : (
        <Loader aria-label={t('auth.loading')} />
      )}
    </Stack>
  );
};
