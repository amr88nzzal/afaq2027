import {
  Button,
  Group,
  Menu,
  Pagination,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconCalendarPlus, IconClock, IconDots } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MeetingRow } from '@afaq/shared';
import { api, apiRequest } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { confirmAction } from '../../../features/applications/confirm';
import { MeetingList } from '../../../features/consultations/MeetingList';
import { MeetingModal } from '../../../features/consultations/MeetingModal';
import { notify } from '../../../ui/notify';

const PAGE_SIZE = 20;

/** إجراءات اجتماع في الإدارة: تعديل وإلغاء للقادم، ونتيجة لما بدأ */
export const MeetingActions = ({
  meeting,
  onEdit,
}: {
  meeting: MeetingRow;
  onEdit: (m: MeetingRow) => void;
}) => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const fail = (err: unknown) =>
    notify({ color: 'red', message: errorText(t, err, 'consultations.errors') });
  const done = (message: string) => {
    notify({ color: 'teal', message });
    void qc.invalidateQueries({ queryKey: ['admin'] });
  };
  const cancel = useMutation({
    mutationFn: () => api.post(`/api/v1/admin/meetings/${meeting.id}/cancel`, {}),
    onSuccess: () => done(t('consultations.meetings.cancelled')),
    onError: fail,
  });
  const outcome = useMutation({
    mutationFn: (status: 'completed' | 'no_show') =>
      api.post(`/api/v1/admin/meetings/${meeting.id}/outcome`, { status }),
    onSuccess: () => done(t('consultations.meetings.outcomeSaved')),
    onError: fail,
  });
  if (meeting.status !== 'scheduled') return null;
  const started = new Date(meeting.startsAt).getTime() <= Date.now();
  return (
    <Menu position="bottom-end">
      <Menu.Target>
        <Button variant="default" size="xs" px={6} aria-label={t('applications.actions')}>
          <IconDots size={16} aria-hidden />
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        {!started && (
          <Menu.Item onClick={() => onEdit(meeting)}>{t('consultations.meetings.edit')}</Menu.Item>
        )}
        {started && (
          <>
            <Menu.Item onClick={() => outcome.mutate('completed')}>
              {t('consultations.meetings.completed')}
            </Menu.Item>
            <Menu.Item onClick={() => outcome.mutate('no_show')}>
              {t('consultations.meetings.noShow')}
            </Menu.Item>
          </>
        )}
        <Menu.Item
          color="red"
          onClick={() =>
            confirmAction({
              title: t('consultations.meetings.cancel'),
              body: t('consultations.meetings.confirmCancel'),
              confirm: t('consultations.meetings.cancel'),
              danger: true,
              onConfirm: () => cancel.mutate(),
            })
          }
        >
          {t('consultations.meetings.cancel')}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
};

export const MeetingsPage = () => {
  const { t } = useTranslation();
  const [scope, setScope] = useState<'upcoming' | 'past'>('upcoming');
  const [counselor, setCounselor] = useState<'me' | 'all'>('me');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MeetingRow | null>(null);
  const params = new URLSearchParams({
    scope,
    counselor,
    page: String(page),
    pageSize: String(PAGE_SIZE),
  });
  const list = useQuery({
    queryKey: ['admin', 'meetings', scope, counselor, page],
    queryFn: () =>
      apiRequest<MeetingRow[], { total: number }>('GET', `/api/v1/admin/meetings?${params}`),
  });
  const total = list.data?.meta?.total ?? 0;

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={1} size="h2">
          {t('consultations.meetings.title')}
        </Title>
        <Group>
          <Button
            variant="default"
            leftSection={<IconClock size={18} aria-hidden />}
            renderRoot={(props) => <Link {...props} to="/admin/meetings/availability" />}
          >
            {t('consultations.meetings.availability')}
          </Button>
          <Button
            leftSection={<IconCalendarPlus size={18} aria-hidden />}
            onClick={() => setCreating(true)}
          >
            {t('consultations.meetings.new')}
          </Button>
        </Group>
      </Group>
      <Group>
        <SegmentedControl
          aria-label={t('consultations.meetings.scopeLabel')}
          value={scope}
          onChange={(v) => {
            setScope(v as typeof scope);
            setPage(1);
          }}
          data={[
            { value: 'upcoming', label: t('consultations.meetings.upcoming') },
            { value: 'past', label: t('consultations.meetings.past') },
          ]}
        />
        <SegmentedControl
          aria-label={t('consultations.meetings.counselorFilter')}
          value={counselor}
          onChange={(v) => {
            setCounselor(v as typeof counselor);
            setPage(1);
          }}
          data={[
            { value: 'me', label: t('consultations.meetings.mine') },
            { value: 'all', label: t('consultations.meetings.everyone') },
          ]}
        />
      </Group>
      {list.data && (
        <MeetingList
          meetings={list.data.data}
          view="staff"
          icsBase="/api/v1/admin/meetings"
          empty={t('consultations.meetings.empty')}
          actions={(m) => <MeetingActions meeting={m} onEdit={setEditing} />}
        />
      )}
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {t('consultations.meetings.total', { count: total })}
        </Text>
        {total > PAGE_SIZE && (
          <Pagination total={Math.ceil(total / PAGE_SIZE)} value={page} onChange={setPage} />
        )}
      </Group>
      {creating && <MeetingModal opened onClose={() => setCreating(false)} />}
      {editing && <MeetingModal opened meeting={editing} onClose={() => setEditing(null)} />}
    </Stack>
  );
};
