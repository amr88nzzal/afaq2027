import { Alert, Button, Group, Modal, Stack, TextInput, Title } from '@mantine/core';
import { IconCalendarPlus } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { MeetingRow, Slot } from '@afaq/shared';
import { api } from '../../api/client';
import { errorText } from '../../auth/errors';
import { confirmAction } from '../../features/applications/confirm';
import { localZone } from '../../features/consultations/format';
import { MeetingList } from '../../features/consultations/MeetingList';
import { SlotPicker } from '../../features/consultations/SlotPicker';
import { notify } from '../../ui/notify';

const BookModal = ({ opened, onClose }: { opened: boolean; onClose: () => void }) => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [slot, setSlot] = useState<string | null>(null);
  const [topic, setTopic] = useState('');
  const [error, setError] = useState<string | null>(null);
  const slots = useQuery({
    queryKey: ['portal', 'slots'],
    queryFn: () => api.get<Slot[]>('/api/v1/portal/meetings/slots?days=14'),
    enabled: opened,
  });
  const book = useMutation({
    mutationFn: () =>
      api.post<MeetingRow>('/api/v1/portal/meetings', {
        startsAt: slot,
        topic: topic.trim() || null,
        timezone: localZone(),
      }),
    onSuccess: () => {
      notify({ color: 'teal', message: t('consultations.portal.booked') });
      void qc.invalidateQueries({ queryKey: ['portal'] });
      setSlot(null);
      setTopic('');
      onClose();
    },
    onError: (err) => {
      setError(errorText(t, err, 'consultations.errors'));
      void slots.refetch();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    book.mutate();
  };
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      closeButtonProps={{ 'aria-label': t('actions.close') }}
      title={t('consultations.portal.book')}
      size="lg"
    >
      <form onSubmit={submit} noValidate>
        <Stack>
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          <SlotPicker
            slots={slots.data}
            loading={slots.isPending}
            value={slot}
            onChange={setSlot}
            label={t('consultations.time')}
          />
          <TextInput
            label={t('consultations.topic')}
            maxLength={200}
            value={topic}
            onChange={(e) => setTopic(e.currentTarget.value)}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('portal.cancel')}
            </Button>
            <Button type="submit" disabled={!slot} loading={book.isPending}>
              {t('consultations.public.submitBooking')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
};

export const PortalMeetingsPage = () => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [booking, setBooking] = useState(false);
  const meetings = useQuery({
    queryKey: ['portal', 'meetings'],
    queryFn: () => api.get<MeetingRow[]>('/api/v1/portal/meetings'),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => api.post(`/api/v1/portal/meetings/${id}/cancel`, {}),
    onSuccess: () => {
      notify({ color: 'teal', message: t('consultations.portal.cancelled') });
      void qc.invalidateQueries({ queryKey: ['portal'] });
    },
    onError: (err) => notify({ color: 'red', message: errorText(t, err, 'consultations.errors') }),
  });
  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2} size="h3">
          {t('consultations.portal.title')}
        </Title>
        <Button
          leftSection={<IconCalendarPlus size={18} aria-hidden />}
          onClick={() => setBooking(true)}
        >
          {t('consultations.portal.book')}
        </Button>
      </Group>
      {meetings.data && (
        <MeetingList
          meetings={meetings.data}
          view="portal"
          icsBase="/api/v1/portal/meetings"
          empty={t('consultations.portal.empty')}
          actions={(m) =>
            m.status === 'scheduled' && new Date(m.startsAt).getTime() > Date.now() ? (
              <Button
                variant="subtle"
                color="red"
                size="xs"
                onClick={() =>
                  confirmAction({
                    title: t('consultations.portal.cancel'),
                    body: t('consultations.portal.confirmCancel'),
                    confirm: t('consultations.portal.cancel'),
                    danger: true,
                    onConfirm: () => cancel.mutate(m.id),
                  })
                }
              >
                {t('consultations.portal.cancel')}
              </Button>
            ) : null
          }
        />
      )}
      <BookModal opened={booking} onClose={() => setBooking(false)} />
    </Stack>
  );
};
