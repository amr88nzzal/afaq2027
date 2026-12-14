import { Anchor, Loader, Stack, Text, Title } from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { ApplicationInput, PublicProgramRow, UniversityDetail } from '@afaq/shared';
import { api, apiGet } from '../../api/client';
import { errorText } from '../../auth/errors';
import { ApplicationForm } from '../../features/applications/ApplicationForm';
import { notify } from '../../ui/notify';
import { track } from '../../analytics';

type Props = { programId?: string; universitySlug?: string };

/** التخصص المختار من صفحة الجامعة العامة (بلا مسار لتخصص مفرد: يُستخرج من الجامعة) */
const usePreselected = (programId?: string, universitySlug?: string) =>
  useQuery({
    queryKey: ['public', 'university', universitySlug],
    queryFn: () => apiGet<UniversityDetail>(`/api/v1/catalog/universities/${universitySlug}`),
    enabled: !!programId && !!universitySlug,
    retry: false,
    select: (u): PublicProgramRow | null => {
      const p = u.programs.find((x) => x.id === programId);
      if (!p) return null;
      const { slug, nameAr, nameEn, countryCode, cityAr, cityEn, logoMediaId, worldRanking } = u;
      return {
        ...p,
        university: {
          slug,
          nameAr,
          nameEn,
          countryCode,
          cityAr,
          cityEn,
          logoMediaId,
          worldRanking,
        },
      };
    },
  });

export const NewApplicationPage = ({ programId, universitySlug }: Props = {}) => {
  const { t } = useTranslation();
  const preselected = usePreselected(programId, universitySlug);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: (input: ApplicationInput) =>
      api.post<{ id: string }>('/api/v1/portal/applications', input),
    onSuccess: (data) => {
      track('application_created');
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
      <Title order={2} size="h3">
        {t('portal.newApplication')}
      </Title>
      <Text c="dimmed" size="sm">
        {t('portal.draftHint')}
      </Text>
      {preselected.isFetching ? (
        <Loader aria-label={t('auth.loading')} />
      ) : (
        <ApplicationForm
          initialProgram={preselected.data ?? null}
          busy={create.isPending}
          submitLabel={t('portal.createDraft')}
          withStatement
          onSubmit={create.mutate}
        />
      )}
    </Stack>
  );
};
