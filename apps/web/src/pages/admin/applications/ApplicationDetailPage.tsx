import {
  Anchor,
  Button,
  Card,
  Grid,
  Loader,
  Select,
  Stack,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isPostOfferStatus,
  STAFF_TRANSITIONS,
  type ApplicationDetail,
  type ApplicationStatus,
  type Assignee,
} from '@afaq/shared';
import { api } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { can, useAuth } from '../../../auth/store';
import {
  ApplicationSummary,
  SummaryField,
} from '../../../features/applications/ApplicationSummary';
import { DocumentsPanel } from '../../../features/applications/DocumentsPanel';
import { HistoryTimeline } from '../../../features/applications/HistoryTimeline';
import { MessagesPanel } from '../../../features/applications/MessagesPanel';
import { PostOfferPanel } from '../../../features/applications/PostOfferPanel';
import { notify } from '../../../ui/notify';

const StatusForm = ({
  current,
  busy,
  onSubmit,
}: {
  current: ApplicationStatus;
  busy: boolean;
  onSubmit: (status: ApplicationStatus, note: string) => void;
}) => {
  const { t } = useTranslation();
  const [status, setStatus] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const next = STAFF_TRANSITIONS[current];
  if (next.length === 0) return <Text c="dimmed">{t('admin.applications.noTransitions')}</Text>;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (status) onSubmit(status as ApplicationStatus, note);
        setStatus(null);
        setNote('');
      }}
    >
      <Stack gap="xs">
        <Select
          label={t('admin.applications.newStatus')}
          data={next.map((s) => ({ value: s, label: t(`applications.statuses.${s}`) }))}
          value={status}
          onChange={setStatus}
          required
        />
        <Textarea
          label={t('admin.applications.note')}
          value={note}
          onChange={(e) => setNote(e.currentTarget.value)}
          autosize
          minRows={2}
          maxLength={2000}
        />
        <Button type="submit" loading={busy} disabled={!status}>
          {t('admin.applications.apply')}
        </Button>
      </Stack>
    </form>
  );
};

export const ApplicationDetailPage = ({ id }: { id: string }) => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { user } = useAuth();
  const manage = can(user, 'applications.manage');
  const base = `/api/v1/admin/applications/${id}`;
  const app = useQuery({
    queryKey: ['admin', 'application', id],
    queryFn: () => api.get<ApplicationDetail>(base),
  });
  const assignees = useQuery({
    queryKey: ['admin', 'assignees'],
    queryFn: () => api.get<Assignee[]>('/api/v1/admin/applications/assignees'),
    enabled: manage,
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin'] });
  const fail = (err: unknown) =>
    notify({ color: 'red', message: errorText(t, err, 'admin.errors') });

  const status = useMutation({
    mutationFn: (body: { status: ApplicationStatus; note: string }) =>
      api.post(`${base}/status`, { status: body.status, note: body.note.trim() || null }),
    onSuccess: () => {
      notify({ color: 'teal', message: t('admin.applications.statusChanged') });
      refresh();
    },
    onError: fail,
  });
  const assign = useMutation({
    mutationFn: (counselorId: string | null) => api.patch(`${base}/assign`, { counselorId }),
    onSuccess: () => {
      notify({ color: 'teal', message: t('admin.applications.assigned') });
      refresh();
    },
    onError: fail,
  });

  if (!app.data) return <Loader aria-label={t('auth.loading')} />;
  const a = app.data;
  const NONE = 'none';

  return (
    <Stack>
      <Anchor renderRoot={(props) => <Link {...props} to="/admin/applications" />} size="sm">
        {t('admin.applications.back')}
      </Anchor>
      <ApplicationSummary
        app={a}
        extra={
          <>
            <SummaryField label={t('applications.student')}>
              {can(user, 'students.read') ? (
                <Anchor
                  size="sm"
                  renderRoot={(props) => (
                    <Link {...props} to="/admin/students/$id" params={{ id: a.studentId }} />
                  )}
                >
                  {a.studentName}
                </Anchor>
              ) : (
                a.studentName
              )}
            </SummaryField>
            <SummaryField label={t('applications.counselor')}>
              {a.counselorName ?? '—'}
            </SummaryField>
          </>
        }
      />
      <Grid gap="lg">
        <Grid.Col span={{ base: 12, md: 7 }}>
          <Stack>
            <Card withBorder>
              <Title order={3} size="h4" mb="sm">
                {t('applications.messages')}
              </Title>
              <MessagesPanel
                messages={a.messages}
                postPath={`${base}/messages`}
                allowInternal
                readOnly={!manage}
                onSent={refresh}
              />
            </Card>
            <Card withBorder>
              <Title order={3} size="h4" mb="sm">
                {t('applications.documents')}
              </Title>
              <DocumentsPanel
                documents={a.documents}
                uploadPath={manage ? `/api/v1/admin/students/${a.studentId}/documents` : undefined}
                applicationId={a.id}
                documentsBase="/api/v1/admin/documents"
                allowDelete={manage}
                onChanged={refresh}
              />
            </Card>
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Stack>
            {manage && (
              <Card withBorder>
                <Title order={3} size="h4" mb="sm">
                  {t('admin.applications.changeStatus')}
                </Title>
                <StatusForm
                  key={a.status}
                  current={a.status}
                  busy={status.isPending}
                  onSubmit={(s, note) => status.mutate({ status: s, note })}
                />
                <Select
                  mt="md"
                  label={t('admin.applications.assign')}
                  data={[
                    { value: NONE, label: t('admin.applications.noCounselor') },
                    ...(assignees.data ?? []).map((u) => ({ value: u.id, label: u.fullName })),
                  ]}
                  value={a.counselorId ?? NONE}
                  onChange={(v) => assign.mutate(!v || v === NONE ? null : v)}
                  disabled={assign.isPending}
                  allowDeselect={false}
                />
              </Card>
            )}
            {(isPostOfferStatus(a.status) || a.postOffer) && (
              <Card withBorder>
                <PostOfferPanel
                  key={a.postOffer?.updatedAt ?? 'none'}
                  app={a}
                  editable={manage && isPostOfferStatus(a.status)}
                  onSaved={refresh}
                />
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
