import { Text, Timeline } from '@mantine/core';
import { IconCircleCheck } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import type { ApplicationEvent } from '@afaq/shared';
import { dateTimeText, STATUS_COLORS } from './format';

/** سجل حالات الطلب، الأحدث في الأسفل */
export const HistoryTimeline = ({ events }: { events: ApplicationEvent[] }) => {
  const { t, i18n } = useTranslation();
  return (
    <Timeline active={events.length - 1} bulletSize={22} lineWidth={2}>
      {events.map((e) => (
        <Timeline.Item
          key={e.id}
          color={STATUS_COLORS[e.toStatus]}
          bullet={<IconCircleCheck size={14} aria-hidden />}
          title={t(`applications.statuses.${e.toStatus}`)}
        >
          {e.note && <Text size="sm">{e.note}</Text>}
          <Text size="xs" c="dimmed">
            {dateTimeText(i18n.language, e.createdAt)} ·{' '}
            {t('applications.by', { name: e.actorName })}
          </Text>
        </Timeline.Item>
      ))}
    </Timeline>
  );
};
