import {
  Alert,
  Button,
  Group,
  Modal,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { DESTINATIONS, PROGRAM_LEVELS, type Lang } from '@afaq/shared';
import { api } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { countryName } from '../../../features/applications/format';
import { notify } from '../../../ui/notify';

const EMPTY = {
  fullName: '',
  email: '',
  phone: '',
  destination: null as string | null,
  studyLevel: null as string | null,
  message: '',
  locale: 'ar' as Lang,
};

/** استفسار يسجّله الموظف (هاتف، واتساب، زيارة) */
export const NewInquiryModal = ({ opened, onClose }: { opened: boolean; onClose: () => void }) => {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () =>
      api.post<{ id: string }>('/api/v1/admin/inquiries', {
        ...form,
        phone: form.phone || null,
        message: form.message || null,
      }),
    onSuccess: (data) => {
      notify({ color: 'teal', message: t('consultations.inquiries.created') });
      void qc.invalidateQueries({ queryKey: ['admin'] });
      setForm(EMPTY);
      onClose();
      void navigate({ to: '/admin/inquiries/$id', params: { id: data.id } });
    },
    onError: (err) => setError(errorText(t, err, 'consultations.errors')),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    create.mutate();
  };
  const set = (key: keyof typeof EMPTY) => (v: string | null) =>
    setForm((f) => ({ ...f, [key]: v ?? '' }));
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      closeButtonProps={{ 'aria-label': t('actions.close') }}
      title={t('consultations.inquiries.add')}
    >
      <form onSubmit={submit} noValidate>
        <Stack>
          <Text size="sm" c="dimmed">
            {t('consultations.inquiries.addHint')}
          </Text>
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          <TextInput
            label={t('auth.fullName')}
            required
            value={form.fullName}
            onChange={(e) => set('fullName')(e.currentTarget.value)}
          />
          <TextInput
            label={t('auth.email')}
            type="email"
            dir="ltr"
            required
            value={form.email}
            onChange={(e) => set('email')(e.currentTarget.value)}
          />
          <TextInput
            label={t('auth.phone')}
            type="tel"
            dir="ltr"
            value={form.phone}
            onChange={(e) => set('phone')(e.currentTarget.value)}
          />
          <Group grow>
            <Select
              label={t('consultations.destination')}
              clearable
              value={form.destination}
              onChange={set('destination')}
              data={DESTINATIONS.map((c) => ({ value: c, label: countryName(i18n.language, c) }))}
            />
            <Select
              label={t('consultations.studyLevel')}
              clearable
              value={form.studyLevel}
              onChange={set('studyLevel')}
              data={PROGRAM_LEVELS.map((l) => ({ value: l, label: t(`catalog.levels.${l}`) }))}
            />
          </Group>
          <Textarea
            label={t('consultations.inquiries.visitorMessage')}
            autosize
            minRows={2}
            maxLength={2000}
            value={form.message}
            onChange={(e) => set('message')(e.currentTarget.value)}
          />
          <div>
            <Text size="sm" fw={500} mb={4} id="inquiry-locale">
              {t('consultations.inquiries.language')}
            </Text>
            <SegmentedControl
              aria-labelledby="inquiry-locale"
              value={form.locale}
              onChange={(v) => setForm((f) => ({ ...f, locale: v as Lang }))}
              data={[
                { value: 'ar', label: 'العربية' },
                { value: 'en', label: 'English' },
              ]}
            />
          </div>
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('portal.cancel')}
            </Button>
            <Button type="submit" loading={create.isPending}>
              {t('portal.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
};
