import { Alert, Anchor, Button, Card, Grid, Group, Loader, Stack, Title } from '@mantine/core';
import { IconAlertCircle } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import {
  isPostOfferStatus,
  studentCanEdit,
  studentCanSubmit,
  studentCanWithdraw,
  type ApplicationDetail,
} from '@afaq/shared';
import { api } from '../../api/client';
import { errorText } from '../../auth/errors';
import { ApplicationSummary } from '../../features/applications/ApplicationSummary';
import { confirmAction } from '../../features/applications/confirm';
import { DocumentsPanel } from '../../features/applications/DocumentsPanel';
import { HistoryTimeline } from '../../features/applications/HistoryTimeline';
import { MessagesPanel } from '../../features/applications/MessagesPanel';
import { PostOfferPanel } from '../../features/applications/PostOfferPanel';
import { notify } from '../../ui/notify';

export const PortalApplicationPage = ({ id }: { id: string }) => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const base = `/api/v1/portal/applications/${id}`;
  const app = useQuery({
    queryKey: ['portal', 'application', id],
    queryFn: () => api.get<ApplicationDetail>(base),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['portal'] });
  const fail = (err: unknown) =>
    notify({ color: 'red', message: errorText(t, err, 'admin.errors') });

  const action = useMutation({
    mutationFn: (kind: 'submit' | 'withdraw' | 'delete') =>
      kind === 'delete' ? api.delete(base) : api.post(`${base}/${kind}`, {}),
    onSuccess: (_d, kind) => {
      const key = {
        submit: 'portal.submitted',
        withdraw: 'portal.withdrawn',
        delete: 'portal.deleted',
      };
      notify({ color: 'teal', message: t(key[kind]) });
      if (kind === 'delete') {
        void qc.invalidateQueries({ queryKey: ['portal', 'applications'] });
        void navigate({ to: '/portal' });
      } else refresh();
    },
    onError: (err) => {
      fail(err);
      // الملف الناقص: نوجّه الطالب لإكماله
      if ((err as { code?: string }).code === 'PROFILE_INCOMPLETE') {
        void navigate({ to: '/portal/profile' });
      }
    },
  });

  if (!app.data) return <Loader aria-label={t('auth.loading')} />;
  const a = app.data;

  return (
    <Stack>
      <Anchor renderRoot={(props) => <Link {...props} to="/portal" />} size="sm">
        {t('portal.back')}
      </Anchor>
      {a.status === 'action_required' && (
        <Alert color="orange" icon={<IconAlertCircle aria-hidden />}>
          {t('portal.actionRequired')}
        </Alert>
      )}
      {a.status === 'draft' && <Alert color="gray">{t('portal.draftHint')}</Alert>}
      <ApplicationSummary app={a} />
      <Group>
        {studentCanSubmit(a.status) && (
          <Button
            loading={action.isPending}
            onClick={() =>
              confirmAction({
                title: t(a.status === 'draft' ? 'portal.submit' : 'portal.resubmit'),
                body: t('portal.confirmSubmit'),
                confirm: t('portal.confirm'),
                onConfirm: () => action.mutate('submit'),
              })
            }
          >
            {t(a.status === 'draft' ? 'portal.submit' : 'portal.resubmit')}
          </Button>
        )}
        {studentCanEdit(a.status) && (
          <Button
            variant="default"
            color="red"
            onClick={() =>
              confirmAction({
                title: t('portal.deleteDraft'),
                body: t('portal.confirmDelete'),
                confirm: t('applications.delete'),
                danger: true,
                onConfirm: () => action.mutate('delete'),
              })
            }
          >
            {t('portal.deleteDraft')}
          </Button>
        )}
        {studentCanWithdraw(a.status) && (
          <Button
            variant="default"
            onClick={() =>
              confirmAction({
                title: t('portal.withdraw'),
                body: t('portal.confirmWithdraw'),
                confirm: t('portal.withdraw'),
                danger: true,
                onConfirm: () => action.mutate('withdraw'),
              })
            }
          >
            {t('portal.withdraw')}
          </Button>
        )}
      </Group>
      <Grid gap="lg">
        <Grid.Col span={{ base: 12, md: 7 }}>
          <Stack>
            <Card withBorder>
              <Title order={3} size="h4" mb="sm">
                {t('applications.documents')}
              </Title>
              <DocumentsPanel
                documents={a.documents}
                uploadPath="/api/v1/portal/documents"
                applicationId={a.id}
                documentsBase="/api/v1/portal/documents"
                allowDelete
                onChanged={refresh}
              />
            </Card>
            <Card withBorder>
              <Title order={3} size="h4" mb="sm">
                {t('applications.messages')}
              </Title>
              <MessagesPanel
                messages={a.messages}
                postPath={`${base}/messages`}
                readOnly={a.status === 'draft'}
                onSent={refresh}
              />
            </Card>
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Stack>
            {(isPostOfferStatus(a.status) || a.postOffer) && (
              <Card withBorder>
                <PostOfferPanel app={a} studentView />
              </Card>
            )}
            <Card withBorder>
              <Title order={3} size="h4" mb="sm">
                {t('applications.history')}
              </Title>
              <HistoryTimeline events={a.events} />
            </Card>
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
};
