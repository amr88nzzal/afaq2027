import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Grid,
  Group,
  Loader,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import { IconArrowBack, IconCalendarPlus, IconUserPlus } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  INQUIRY_CLOSE_REASONS,
  INQUIRY_STATUSES,
  type Assignee,
  type InquiryDetail,
  type InquiryUpdate,
} from '@afaq/shared';
import { api } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { can, useAuth } from '../../../auth/store';
import { confirmAction } from '../../../features/applications/confirm';
import { countryName, dateTimeText } from '../../../features/applications/format';
import { MeetingList } from '../../../features/consultations/MeetingList';
import { MeetingModal } from '../../../features/consultations/MeetingModal';
import { notify } from '../../../ui/notify';
import { InquiryStatusBadge } from './InquiriesPage';

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <Text size="xs" c="dimmed">
      {label}
    </Text>
    <Text size="sm" component="div">
      {children || '—'}
    </Text>
  </div>
);

const FollowUp = ({ inquiry, onSaved }: { inquiry: InquiryDetail; onSaved: () => void }) => {
  const { t } = useTranslation();
  const [status, setStatus] = useState<string>(inquiry.status);
  const [reason, setReason] = useState<string | null>(inquiry.closeReason);
  const [assignee, setAssignee] = useState<string | null>(inquiry.assignedTo);
  const staff = useQuery({
    queryKey: ['admin', 'applications', 'assignees'],
    queryFn: () => api.get<Assignee[]>('/api/v1/admin/applications/assignees'),
    meta: { silent: true },
  });
  const save = useMutation({
    mutationFn: () => {
      const body: InquiryUpdate = { assignedTo: assignee };
      if (inquiry.status !== 'converted') {
        body.status = status as InquiryUpdate['status'];
        body.closeReason = status === 'closed' ? (reason as InquiryUpdate['closeReason']) : null;
      }
      return api.patch(`/api/v1/admin/inquiries/${inquiry.id}`, body);
    },
    onSuccess: () => {
      notify({ color: 'teal', message: t('consultations.inquiries.saved') });
      onSaved();
    },
    onError: (err) => notify({ color: 'red', message: errorText(t, err, 'consultations.errors') }),
  });
  // قائمة الإسناد: موظفو الطلبات، مع المسند الحالي ولو لم يكن منهم
  const options = [...(staff.data ?? [])];
  if (inquiry.assignedTo && !options.some((s) => s.id === inquiry.assignedTo)) {
    options.push({ id: inquiry.assignedTo, fullName: inquiry.assignedName ?? '—' });
  }
  return (
    <Card withBorder>
      <Stack>
        <Title order={2} size="h4">
          {t('consultations.inquiries.manage')}
        </Title>
        {inquiry.status !== 'converted' && (
          <Select
            label={t('consultations.inquiries.changeStatus')}
            allowDeselect={false}
            value={status}
            onChange={(v) => setStatus(v ?? status)}
            data={INQUIRY_STATUSES.filter((s) => s !== 'converted').map((s) => ({
              value: s,
              label: t(`consultations.statuses.${s}`),
            }))}
          />
        )}
        {status === 'closed' && inquiry.status !== 'converted' && (
          <Select
            label={t('consultations.inquiries.closeReason')}
            required
            value={reason}
            onChange={setReason}
            data={INQUIRY_CLOSE_REASONS.map((r) => ({
              value: r,
              label: t(`consultations.closeReasons.${r}`),
            }))}
          />
        )}
        <Select
          label={t('consultations.inquiries.assign')}
          clearable
          placeholder={t('consultations.inquiries.nobody')}
          value={assignee}
          onChange={setAssignee}
          data={options.map((s) => ({ value: s.id, label: s.fullName }))}
        />
        <Group justify="flex-end">
          <Button
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={status === 'closed' && !reason}
          >
            {t('consultations.inquiries.save')}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
};

const Notes = ({
  inquiry,
  canWrite,
  onSaved,
}: {
  inquiry: InquiryDetail;
  canWrite: boolean;
  onSaved: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const [body, setBody] = useState('');
  const add = useMutation({
    mutationFn: () => api.post(`/api/v1/admin/inquiries/${inquiry.id}/notes`, { body }),
    onSuccess: () => {
      setBody('');
      onSaved();
    },
    onError: (err) => notify({ color: 'red', message: errorText(t, err, 'consultations.errors') }),
  });
  return (
    <Card withBorder>
      <Stack>
        <Title order={2} size="h4">
          {t('consultations.inquiries.notes')}
        </Title>
        {inquiry.notes.length === 0 && (
          <Text size="sm" c="dimmed">
            {t('consultations.inquiries.noNotes')}
          </Text>
        )}
        {inquiry.notes.map((n) => (
          <div key={n.id}>
            <Group gap="xs">
              <Text size="sm" fw={600}>
                {n.authorName}
              </Text>
              {!n.authorId && (
                <Badge size="xs" variant="light">
                  {t('consultations.inquiries.fromVisitor')}
                </Badge>
              )}
              <Text size="xs" c="dimmed">
                {dateTimeText(i18n.language, n.createdAt)}
              </Text>
            </Group>
            <Text size="sm" dir="auto" style={{ whiteSpace: 'pre-wrap' }}>
              {n.body}
            </Text>
          </div>
        ))}
        {canWrite && (
          <>
            <Textarea
              label={t('consultations.inquiries.note')}
              autosize
              minRows={2}
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.currentTarget.value)}
            />
            <Group justify="flex-end">
              <Button onClick={() => add.mutate()} loading={add.isPending} disabled={!body.trim()}>
                {t('consultations.inquiries.addNote')}
              </Button>
            </Group>
          </>
        )}
      </Stack>
    </Card>
  );
};

export const InquiryDetailPage = ({ id }: { id: string }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const { user } = useAuth();
  const manage = can(user, 'inquiries.manage');
  const canConvert = manage && can(user, 'students.manage');
  const canMeet = can(user, 'meetings.manage');
  const [scheduling, setScheduling] = useState(false);
  const inquiry = useQuery({
    queryKey: ['admin', 'inquiry', id],
    queryFn: () => api.get<InquiryDetail>(`/api/v1/admin/inquiries/${id}`),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin'] });
  const convert = useMutation({
    mutationFn: () =>
      api.post<{ studentId: string; invited: boolean }>(`/api/v1/admin/inquiries/${id}/convert`),
    onSuccess: () => {
      notify({ color: 'teal', message: t('consultations.inquiries.converted') });
      refresh();
    },
    onError: (err) => notify({ color: 'red', message: errorText(t, err, 'consultations.errors') }),
  });

  if (inquiry.isPending) return <Loader aria-label={t('auth.loading')} />;
  if (!inquiry.data) {
    return <Alert color="red">{errorText(t, inquiry.error, 'consultations.errors')}</Alert>;
  }
  const q = inquiry.data;
  const open = q.status !== 'converted' && q.status !== 'closed';

  return (
    <Stack>
      <Anchor size="sm" renderRoot={(props) => <Link {...props} to="/admin/inquiries" />}>
        <Group gap={4}>
          <IconArrowBack size={16} aria-hidden />
          {t('consultations.inquiries.back')}
        </Group>
      </Anchor>
      <Group justify="space-between" align="start">
        <div>
          <Title order={1} size="h2">
            {q.fullName}
          </Title>
          <Group gap="xs">
            <Text c="dimmed" dir="ltr">
              {q.reference}
            </Text>
            <InquiryStatusBadge status={q.status} />
          </Group>
        </div>
        <Group>
          {canMeet && q.status !== 'closed' && (
            <Button
              variant="light"
              leftSection={<IconCalendarPlus size={18} aria-hidden />}
              onClick={() => setScheduling(true)}
            >
              {t('consultations.inquiries.schedule')}
            </Button>
          )}
          {q.studentId && can(user, 'students.read') && (
            <Button
              variant="light"
              renderRoot={(props) => (
                <Link {...props} to="/admin/students/$id" params={{ id: q.studentId! }} />
              )}
            >
              {t('consultations.inquiries.openStudent')}
            </Button>
          )}
          {canConvert && open && (
            <Button
              leftSection={<IconUserPlus size={18} aria-hidden />}
              loading={convert.isPending}
              onClick={() =>
                confirmAction({
                  title: t('consultations.inquiries.confirmConvert'),
                  body: q.existingStudentId
                    ? t('consultations.inquiries.convertExisting')
                    : t('consultations.inquiries.convertHint'),
                  confirm: t('consultations.inquiries.convert'),
                  onConfirm: () => convert.mutate(),
                })
              }
            >
              {t('consultations.inquiries.convert')}
            </Button>
          )}
        </Group>
      </Group>
      <Grid gap="lg">
        <Grid.Col span={{ base: 12, md: 7 }}>
          <Stack>
            <Card withBorder>
              <Stack>
                <Title order={2} size="h4">
                  {t('consultations.inquiries.details')}
                </Title>
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <Field label={t('auth.email')}>
                    <Anchor href={`mailto:${q.email}`} dir="ltr" size="sm">
                      {q.email}
                    </Anchor>
                  </Field>
                  <Field label={t('applications.profile.phone')}>
                    {q.phone && (
                      <Anchor href={`tel:${q.phone}`} dir="ltr" size="sm">
                        {q.phone}
                      </Anchor>
                    )}
                  </Field>
                  <Field label={t('consultations.residenceCountry')}>
                    {q.residenceCountry && countryName(lang, q.residenceCountry)}
                  </Field>
                  <Field label={t('consultations.destination')}>
                    {q.destination && countryName(lang, q.destination)}
                  </Field>
                  <Field label={t('consultations.studyLevel')}>
                    {q.studyLevel && t(`catalog.levels.${q.studyLevel}`)}
                  </Field>
                  <Field label={t('consultations.inquiries.source')}>
                    {t(`consultations.sources.${q.source}`)}
                  </Field>
                  <Field label={t('consultations.inquiries.language')}>
                    {q.locale === 'ar' ? 'العربية' : 'English'}
                  </Field>
                  <Field label={t('consultations.inquiries.timezone')}>
                    {q.timezone && <span dir="ltr">{q.timezone}</span>}
                  </Field>
                  <Field label={t('consultations.inquiries.createdAt')}>
                    {dateTimeText(lang, q.createdAt)}
                  </Field>
                  {q.closeReason && (
                    <Field label={t('consultations.inquiries.closeReason')}>
                      {t(`consultations.closeReasons.${q.closeReason}`)}
                    </Field>
                  )}
                </SimpleGrid>
                {q.message && (
                  <Field label={t('consultations.inquiries.visitorMessage')}>
                    <Text size="sm" dir="auto" style={{ whiteSpace: 'pre-wrap' }}>
                      {q.message}
                    </Text>
                  </Field>
                )}
              </Stack>
            </Card>
            <Card withBorder>
              <Stack>
                <Title order={2} size="h4">
                  {t('consultations.inquiries.meetings')}
                </Title>
                <MeetingList
                  meetings={q.meetings}
                  view="staff"
                  icsBase="/api/v1/admin/meetings"
                  empty={t('consultations.inquiries.noMeetings')}
                />
              </Stack>
            </Card>
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Stack>
            {manage && (
              <FollowUp key={`${q.status}-${q.assignedTo}`} inquiry={q} onSaved={refresh} />
            )}
            {!manage && q.assignedName && (
              <Field label={t('consultations.inquiries.assignedTo')}>{q.assignedName}</Field>
            )}
            <Notes inquiry={q} canWrite={manage} onSaved={refresh} />
          </Stack>
        </Grid.Col>
      </Grid>
      {scheduling && (
        <MeetingModal
          opened
          onClose={() => setScheduling(false)}
          attendee={
            q.studentId
              ? { studentId: q.studentId, name: q.fullName }
              : { inquiryId: q.id, name: q.fullName }
          }
        />
      )}
    </Stack>
  );
};
