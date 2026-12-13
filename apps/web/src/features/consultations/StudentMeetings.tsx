import { Button, Card, Group, Stack, Title } from '@mantine/core';
import { IconCalendarPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MeetingRow } from '@afaq/shared';
import { api } from '../../api/client';
import { MeetingActions } from '../../pages/admin/meetings/MeetingsPage';
import { MeetingList } from './MeetingList';
import { MeetingModal } from './MeetingModal';

/** اجتماعات الطالب القادمة في ملفه بالإدارة، مع الجدولة (meetings.manage) */
export const StudentMeetings = ({ studentId, name }: { studentId: string; name: string }) => {
  const { t } = useTranslation();
  const [scheduling, setScheduling] = useState(false);
  const [editing, setEditing] = useState<MeetingRow | null>(null);
  const meetings = useQuery({
    queryKey: ['admin', 'meetings', 'student', studentId],
    queryFn: () =>
      api.get<MeetingRow[]>(`/api/v1/admin/meetings?scope=upcoming&studentId=${studentId}`),
  });
  return (
    <Card withBorder>
      <Stack>
        <Group justify="space-between">
          <Title order={3} size="h4">
            {t('consultations.inquiries.meetings')}
          </Title>
          <Button
            variant="light"
            size="xs"
            leftSection={<IconCalendarPlus size={16} aria-hidden />}
            onClick={() => setScheduling(true)}
          >
            {t('consultations.inquiries.schedule')}
          </Button>
        </Group>
        {meetings.data && (
          <MeetingList
            meetings={meetings.data}
            view="staff"
            icsBase="/api/v1/admin/meetings"
            empty={t('consultations.inquiries.noMeetings')}
            actions={(m) => <MeetingActions meeting={m} onEdit={setEditing} />}
          />
        )}
      </Stack>
      {scheduling && (
        <MeetingModal opened onClose={() => setScheduling(false)} attendee={{ studentId, name }} />
      )}
      {editing && <MeetingModal opened meeting={editing} onClose={() => setEditing(null)} />}
    </Card>
  );
};
