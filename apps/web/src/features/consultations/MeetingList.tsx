import { ActionIcon, Badge, Button, Card, Group, Stack, Text, Tooltip } from '@mantine/core';
import { IconCalendarDown, IconVideo } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { MeetingRow } from '@afaq/shared';
import { downloadFile } from '../../api/client';
import { errorText } from '../../auth/errors';
import { notify } from '../../ui/notify';
import { MEETING_COLORS, whenText } from './format';

export const MeetingStatusBadge = ({ status }: { status: MeetingRow['status'] }) => {
  const { t } = useTranslation();
  return (
    <Badge color={MEETING_COLORS[status]} variant="light">
      {t(`consultations.meetingStatuses.${status}`)}
    </Badge>
  );
};

/**
 * بطاقات الاجتماعات: الوقت والطرف الآخر والحالة، مع رابط الاجتماع وملف التقويم.
 * view=portal يعرض المستشار، وview=staff يعرض الحاضر.
 */
export const MeetingList = ({
  meetings,
  view,
  icsBase,
  actions,
  empty,
}: {
  meetings: MeetingRow[];
  view: 'portal' | 'staff';
  icsBase: string;
  actions?: (m: MeetingRow) => ReactNode;
  empty: string;
}) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  if (meetings.length === 0) {
    return (
      <Text c="dimmed" size="sm">
        {empty}
      </Text>
    );
  }
  const download = (m: MeetingRow) =>
    downloadFile(`${icsBase}/${m.id}/ics?lang=${lang}`, 'consultation.ics').catch((err) =>
      notify({ color: 'red', message: errorText(t, err, 'consultations.errors') }),
    );
  return (
    <Stack gap="sm">
      {meetings.map((m) => {
        const open = m.status === 'scheduled' && new Date(m.endsAt).getTime() > Date.now();
        return (
          <Card key={m.id} withBorder padding="sm">
            <Group justify="space-between" align="start" wrap="wrap">
              <Stack gap={4}>
                <Text fw={600}>{whenText(lang, m.startsAt)}</Text>
                <Text size="sm" c="dimmed">
                  {view === 'portal'
                    ? t('consultations.portal.with', { name: m.counselorName })
                    : `${m.attendeeName} · ${t('consultations.counselor')}: ${m.counselorName}`}
                </Text>
                {m.topic && <Text size="sm">{m.topic}</Text>}
                {m.status === 'cancelled' && m.cancelReason && (
                  <Text size="sm" c="dimmed">
                    {m.cancelReason}
                  </Text>
                )}
                {open && !m.meetingUrl && (
                  <Text size="xs" c="dimmed">
                    {t(view === 'portal' ? 'consultations.linkLater' : 'consultations.linkMissing')}
                  </Text>
                )}
              </Stack>
              <Group gap="xs">
                <MeetingStatusBadge status={m.status} />
                {open && m.meetingUrl && (
                  <Button
                    component="a"
                    href={m.meetingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    size="xs"
                    leftSection={<IconVideo size={16} aria-hidden />}
                  >
                    {t('consultations.joinMeeting')}
                  </Button>
                )}
                {open && (
                  <Tooltip label={t('consultations.addToCalendar')}>
                    <ActionIcon
                      variant="default"
                      aria-label={t('consultations.addToCalendar')}
                      onClick={() => void download(m)}
                    >
                      <IconCalendarDown size={18} aria-hidden />
                    </ActionIcon>
                  </Tooltip>
                )}
                {actions?.(m)}
              </Group>
            </Group>
          </Card>
        );
      })}
    </Stack>
  );
};
