import { Chip, Group, Loader, Select, Stack, Text } from '@mantine/core';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Slot } from '@afaq/shared';
import { dayKey, dayText, localZone, timeText } from './format';

/**
 * اختيار وقت من الأوقات المتاحة: اليوم من قائمة، ثم الوقت من أزرار اختيار واحد.
 * الأوقات تُعرض بتوقيت المتصفح المحلي.
 */
export const SlotPicker = ({
  slots,
  loading,
  value,
  onChange,
  label,
}: {
  slots: Slot[] | undefined;
  loading: boolean;
  value: string | null;
  onChange: (startsAt: string | null) => void;
  label: string;
}) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const days = useMemo(() => {
    const map = new Map<string, Slot[]>();
    for (const s of slots ?? []) {
      const k = dayKey(s.startsAt);
      map.set(k, [...(map.get(k) ?? []), s]);
    }
    return [...map.entries()];
  }, [slots]);
  const [day, setDay] = useState<string | null>(null);
  const current = day ?? (value ? dayKey(value) : (days[0]?.[0] ?? null));
  const times = days.find(([k]) => k === current)?.[1] ?? [];

  if (loading) {
    return (
      <Group gap="xs">
        <Loader size="sm" />
        <Text size="sm">{t('consultations.loadingSlots')}</Text>
      </Group>
    );
  }
  if (days.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        {t('consultations.noSlots')}
      </Text>
    );
  }
  return (
    <Stack gap="xs">
      <Select
        label={t('consultations.pickDay')}
        value={current}
        onChange={(v) => setDay(v)}
        allowDeselect={false}
        data={days.map(([k, list]) => ({
          value: k,
          label: `${dayText(lang, list[0]!.startsAt)} (${list.length})`,
        }))}
        maw={360}
      />
      <div role="radiogroup" aria-label={label}>
        <Text size="sm" fw={500} mb={6}>
          {t('consultations.pickTime')}
        </Text>
        <Chip.Group multiple={false} value={value ?? ''} onChange={(v) => onChange(v || null)}>
          <Group gap="xs">
            {times.map((s) => (
              <Chip key={s.startsAt} value={s.startsAt} type="radio" variant="outline">
                {timeText(lang, s.startsAt)}
              </Chip>
            ))}
          </Group>
        </Chip.Group>
      </div>
      <Text size="xs" c="dimmed">
        {t('consultations.timeZoneNote', { zone: localZone() })}
      </Text>
    </Stack>
  );
};
