import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Card,
  Group,
  Loader,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconArrowBack, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  overlappingRules,
  type Availability,
  type AvailabilityRule,
  type Counselor,
  type TimeOff,
} from '@afaq/shared';
import { api } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { can, useAuth } from '../../../auth/store';
import { dateTimeText } from '../../../features/applications/format';
import { fromLocalInput, localZone } from '../../../features/consultations/format';
import { notify } from '../../../ui/notify';

/** المناطق الزمنية من المتصفح؛ المنطقة الحالية أولاً */
const zoneOptions = (current: string | null): string[] => {
  const all =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  const first = [current, localZone(), 'UTC'].filter((z): z is string => !!z);
  return [...new Set([...first, ...all])];
};

/** الفترة الجديدة في اليوم التالي لآخر فترة وبأوقاتها، فلا تتكرر الفترة نفسها فتتداخل */
export const nextRule = (rules: AvailabilityRule[]): AvailabilityRule => {
  const last = rules.at(-1);
  if (!last) return { weekday: 0, startTime: '09:00', endTime: '17:00' };
  return { weekday: (last.weekday + 1) % 7, startTime: last.startTime, endTime: last.endTime };
};

const RulesEditor = ({ counselorId, data }: { counselorId: string; data: Availability }) => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [zone, setZone] = useState(data.timezone ?? localZone());
  const [rules, setRules] = useState<AvailabilityRule[]>(data.rules);
  const zones = useMemo(() => zoneOptions(data.timezone), [data.timezone]);
  const weekdays = Array.from({ length: 7 }, (_, i) => ({
    value: String(i),
    label: t(`consultations.weekdays.${i}`),
  }));
  const invalid = rules.some((r) => r.endTime <= r.startTime) || overlappingRules(rules);
  const save = useMutation({
    mutationFn: () =>
      api.put<Availability>('/api/v1/admin/meetings/availability', {
        counselorId,
        timezone: zone,
        rules,
      }),
    onSuccess: () => {
      notify({ color: 'teal', message: t('consultations.meetings.availabilitySaved') });
      void qc.invalidateQueries({ queryKey: ['admin', 'meetings'] });
    },
    onError: (err) => notify({ color: 'red', message: errorText(t, err, 'consultations.errors') }),
  });
  const update = (i: number, patch: Partial<AvailabilityRule>) =>
    setRules((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <Card withBorder>
      <Stack>
        <Text size="sm" c="dimmed">
          {t('consultations.meetings.availabilityHint')}
        </Text>
        <Select
          label={t('consultations.meetings.timezone')}
          searchable
          allowDeselect={false}
          value={zone}
          onChange={(v) => setZone(v ?? zone)}
          data={zones}
          maw={360}
        />
        {rules.length === 0 && (
          <Text size="sm" c="dimmed">
            {t('consultations.meetings.noRules')}
          </Text>
        )}
        {rules.map((r, i) => (
          <Group key={i} align="end" wrap="wrap">
            <Select
              label={t('consultations.meetings.day')}
              allowDeselect={false}
              value={String(r.weekday)}
              onChange={(v) => update(i, { weekday: Number(v) })}
              data={weekdays}
              w={160}
            />
            <TextInput
              type="time"
              label={t('consultations.meetings.from')}
              value={r.startTime}
              onChange={(e) => update(i, { startTime: e.currentTarget.value })}
              w={130}
            />
            <TextInput
              type="time"
              label={t('consultations.meetings.to')}
              value={r.endTime}
              onChange={(e) => update(i, { endTime: e.currentTarget.value })}
              error={r.endTime <= r.startTime}
              w={130}
            />
            <ActionIcon
              variant="subtle"
              color="red"
              size="lg"
              aria-label={t('consultations.meetings.removeRule')}
              onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))}
            >
              <IconTrash size={18} aria-hidden />
            </ActionIcon>
          </Group>
        ))}
        {overlappingRules(rules) && (
          <Alert color="red" role="alert">
            {t('consultations.errors.OVERLAPPING_RULES')}
          </Alert>
        )}
        <Group justify="space-between">
          <Button
            variant="default"
            leftSection={<IconPlus size={16} aria-hidden />}
            onClick={() => setRules((rs) => [...rs, nextRule(rs)])}
          >
            {t('consultations.meetings.addRule')}
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={invalid}>
            {t('consultations.meetings.saveAvailability')}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
};

const TimeOffEditor = ({ counselorId }: { counselorId: string }) => {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [form, setForm] = useState({ startsAt: '', endsAt: '', note: '' });
  const list = useQuery({
    queryKey: ['admin', 'meetings', 'time-off', counselorId],
    queryFn: () => api.get<TimeOff[]>(`/api/v1/admin/meetings/time-off?counselorId=${counselorId}`),
  });
  const refresh = () =>
    void qc.invalidateQueries({ queryKey: ['admin', 'meetings', 'time-off', counselorId] });
  const fail = (err: unknown) =>
    notify({ color: 'red', message: errorText(t, err, 'consultations.errors') });
  const add = useMutation({
    mutationFn: () =>
      api.post('/api/v1/admin/meetings/time-off', {
        counselorId,
        startsAt: fromLocalInput(form.startsAt),
        endsAt: fromLocalInput(form.endsAt),
        note: form.note || null,
      }),
    onSuccess: () => {
      setForm({ startsAt: '', endsAt: '', note: '' });
      refresh();
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/api/v1/admin/meetings/time-off/${id}`),
    onSuccess: refresh,
    onError: fail,
  });
  return (
    <Card withBorder>
      <Stack>
        <Title order={2} size="h4">
          {t('consultations.meetings.timeOff')}
        </Title>
        {list.data?.length === 0 && (
          <Text size="sm" c="dimmed">
            {t('consultations.meetings.noTimeOff')}
          </Text>
        )}
        {list.data?.map((o) => (
          <Group key={o.id} justify="space-between">
            <Text size="sm">
              {dateTimeText(i18n.language, o.startsAt)} – {dateTimeText(i18n.language, o.endsAt)}
              {o.note ? ` · ${o.note}` : ''}
            </Text>
            <ActionIcon
              variant="subtle"
              color="red"
              aria-label={t('consultations.meetings.deleteTimeOff')}
              onClick={() => remove.mutate(o.id)}
            >
              <IconTrash size={16} aria-hidden />
            </ActionIcon>
          </Group>
        ))}
        <Group align="end" wrap="wrap">
          <TextInput
            type="datetime-local"
            label={t('consultations.meetings.from')}
            value={form.startsAt}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setForm((f) => ({ ...f, startsAt: v }));
            }}
          />
          <TextInput
            type="datetime-local"
            label={t('consultations.meetings.to')}
            value={form.endsAt}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setForm((f) => ({ ...f, endsAt: v }));
            }}
          />
          <TextInput
            label={t('consultations.meetings.timeOffNote')}
            maxLength={200}
            value={form.note}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setForm((f) => ({ ...f, note: v }));
            }}
          />
          <Button
            onClick={() => add.mutate()}
            loading={add.isPending}
            disabled={!form.startsAt || !form.endsAt || form.endsAt <= form.startsAt}
          >
            {t('consultations.meetings.addTimeOff')}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
};

/** أوقات المستشار الأسبوعية وإجازاته؛ مدير المستخدمين يختار مستشاراً آخر */
export const AvailabilityPage = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const manageOthers = can(user, 'users.manage');
  const [counselorId, setCounselorId] = useState(user?.id ?? '');
  const counselors = useQuery({
    queryKey: ['admin', 'meetings', 'counselors'],
    queryFn: () => api.get<Counselor[]>('/api/v1/admin/meetings/counselors'),
    enabled: manageOthers,
  });
  const availability = useQuery({
    queryKey: ['admin', 'meetings', 'availability', counselorId],
    queryFn: () =>
      api.get<Availability>(`/api/v1/admin/meetings/availability?counselorId=${counselorId}`),
    enabled: !!counselorId,
  });
  return (
    <Stack>
      <Anchor size="sm" renderRoot={(props) => <Link {...props} to="/admin/meetings" />}>
        <Group gap={4}>
          <IconArrowBack size={16} aria-hidden />
          {t('consultations.meetings.title')}
        </Group>
      </Anchor>
      <Title order={1} size="h2">
        {t('consultations.meetings.availability')}
      </Title>
      {manageOthers && counselors.data && (
        <Select
          label={t('consultations.meetings.ofCounselor')}
          allowDeselect={false}
          value={counselorId}
          onChange={(v) => setCounselorId(v ?? counselorId)}
          data={[
            ...(counselors.data.some((c) => c.id === user?.id)
              ? []
              : [{ value: user?.id ?? '', label: user?.fullName ?? '' }]),
            ...counselors.data.map((c) => ({ value: c.id, label: c.fullName })),
          ]}
          maw={360}
        />
      )}
      {availability.isPending ? (
        <Loader aria-label={t('auth.loading')} />
      ) : availability.data ? (
        <RulesEditor key={counselorId} counselorId={counselorId} data={availability.data} />
      ) : null}
      {counselorId && <TimeOffEditor key={`off-${counselorId}`} counselorId={counselorId} />}
    </Stack>
  );
};
