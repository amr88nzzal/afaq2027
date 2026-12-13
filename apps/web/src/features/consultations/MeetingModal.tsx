import { Alert, Button, Group, Modal, Select, Stack, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MEETING_DURATIONS, type Counselor, type MeetingRow, type StudentRow } from '@afaq/shared';
import { api, apiRequest } from '../../api/client';
import { errorText } from '../../auth/errors';
import { useAuth } from '../../auth/store';
import { notify } from '../../ui/notify';
import { fromLocalInput, toLocalInput } from './format';

type Attendee = { studentId?: string; inquiryId?: string; name?: string };

/**
 * جدولة اجتماع أو تعديله (موظف). الحاضر: طالب (بحث) أو استفسار ثابت من صفحته.
 * Schedule or edit a meeting (staff).
 */
export const MeetingModal = ({
  opened,
  onClose,
  meeting,
  attendee,
}: {
  opened: boolean;
  onClose: () => void;
  /** موجود = تعديل */
  meeting?: MeetingRow | null;
  attendee?: Attendee;
}) => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { user } = useAuth();
  const editing = !!meeting;
  const initialDuration = meeting
    ? Math.round(
        (new Date(meeting.endsAt).getTime() - new Date(meeting.startsAt).getTime()) / 60_000,
      )
    : 30;
  const [form, setForm] = useState({
    counselorId: meeting?.counselorId ?? user?.id ?? '',
    studentId: attendee?.studentId ?? '',
    startsAt: meeting ? toLocalInput(meeting.startsAt) : '',
    duration: String(initialDuration),
    meetingUrl: meeting?.meetingUrl ?? '',
    topic: meeting?.topic ?? '',
  });
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const [error, setError] = useState<string | null>(null);

  const counselors = useQuery({
    queryKey: ['admin', 'meetings', 'counselors'],
    queryFn: () => api.get<Counselor[]>('/api/v1/admin/meetings/counselors'),
    enabled: opened,
  });
  const needStudent = !editing && !attendee;
  const students = useQuery({
    queryKey: ['admin', 'students', 'pick', debounced],
    queryFn: () =>
      apiRequest<StudentRow[]>(
        'GET',
        `/api/v1/admin/students?pageSize=20&search=${encodeURIComponent(debounced)}`,
      ),
    enabled: opened && needStudent,
  });

  const save = useMutation({
    mutationFn: () => {
      const startsAt = fromLocalInput(form.startsAt);
      const common = {
        counselorId: form.counselorId,
        durationMinutes: Number(form.duration),
        meetingUrl: form.meetingUrl.trim() || null,
        topic: form.topic.trim() || null,
      };
      if (editing) {
        return api.patch<MeetingRow>(`/api/v1/admin/meetings/${meeting.id}`, {
          ...common,
          ...(startsAt ? { startsAt } : {}),
        });
      }
      return api.post<MeetingRow>('/api/v1/admin/meetings', {
        ...common,
        startsAt,
        studentId: attendee?.inquiryId ? undefined : form.studentId || undefined,
        inquiryId: attendee?.inquiryId,
      });
    },
    onSuccess: () => {
      notify({
        color: 'teal',
        message: t(editing ? 'consultations.meetings.updated' : 'consultations.meetings.created'),
      });
      void qc.invalidateQueries({ queryKey: ['admin'] });
      onClose();
    },
    onError: (err) => setError(errorText(t, err, 'consultations.errors')),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    save.mutate();
  };
  const set = (key: keyof typeof form) => (v: string | null) =>
    setForm((f) => ({ ...f, [key]: v ?? '' }));

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      closeButtonProps={{ 'aria-label': t('actions.close') }}
      title={t(editing ? 'consultations.meetings.edit' : 'consultations.meetings.new')}
    >
      <form onSubmit={submit} noValidate>
        <Stack>
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          {needStudent && (
            <Select
              label={t('consultations.meetings.student')}
              placeholder={t('consultations.meetings.studentSearch')}
              searchable
              required
              searchValue={search}
              onSearchChange={setSearch}
              filter={({ options }) => options}
              value={form.studentId || null}
              onChange={set('studentId')}
              data={(students.data?.data ?? []).map((s) => ({
                value: s.id,
                label: `${s.fullName} (${s.email})`,
              }))}
              nothingFoundMessage={t('admin.students.empty')}
            />
          )}
          {attendee?.name && (
            <TextInput label={t('consultations.attendee')} value={attendee.name} readOnly />
          )}
          <Select
            label={t('consultations.counselor')}
            required
            allowDeselect={false}
            value={form.counselorId || null}
            onChange={set('counselorId')}
            data={(counselors.data ?? []).map((c) => ({ value: c.id, label: c.fullName }))}
          />
          <Group grow align="start">
            <TextInput
              type="datetime-local"
              label={t('consultations.meetings.startsAt')}
              required
              value={form.startsAt}
              onChange={(e) => set('startsAt')(e.currentTarget.value)}
            />
            <Select
              label={t('consultations.duration')}
              allowDeselect={false}
              value={form.duration}
              onChange={set('duration')}
              data={MEETING_DURATIONS.map((d) => ({
                value: String(d),
                label: t('consultations.minutes', { count: d }),
              }))}
            />
          </Group>
          <TextInput
            type="url"
            dir="ltr"
            label={t('consultations.meetingUrl')}
            description={t('consultations.meetingUrlHint')}
            value={form.meetingUrl}
            onChange={(e) => set('meetingUrl')(e.currentTarget.value)}
          />
          <TextInput
            label={t('consultations.topic')}
            maxLength={200}
            value={form.topic}
            onChange={(e) => set('topic')(e.currentTarget.value)}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('portal.cancel')}
            </Button>
            <Button type="submit" loading={save.isPending}>
              {t('portal.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
};
