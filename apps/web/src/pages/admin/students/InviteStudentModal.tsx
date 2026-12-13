import {
  Alert,
  Button,
  Group,
  Modal,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Lang } from '@afaq/shared';
import { api } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { notify } from '../../../ui/notify';

/** دعوة طالب بالبريد: ينشأ الحساب ويختار الطالب كلمة مروره من الرابط */
export const InviteStudentModal = ({
  opened,
  onClose,
}: {
  opened: boolean;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', locale: 'ar' as Lang });
  const [error, setError] = useState<string | null>(null);
  const invite = useMutation({
    mutationFn: () =>
      api.post<{ id: string }>('/api/v1/admin/students/invite', {
        ...form,
        phone: form.phone || undefined,
      }),
    onSuccess: (data) => {
      notify({ color: 'teal', message: t('admin.students.invited', { email: form.email }) });
      void qc.invalidateQueries({ queryKey: ['admin'] });
      setForm({ fullName: '', email: '', phone: '', locale: 'ar' });
      onClose();
      void navigate({ to: '/admin/students/$id', params: { id: data.id } });
    },
    onError: (err) => setError(errorText(t, err, 'admin.errors')),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    invite.mutate();
  };
  return (
    <Modal opened={opened} onClose={onClose} title={t('admin.students.invite')}>
      <form onSubmit={submit} noValidate>
        <Stack>
          <Text size="sm" c="dimmed">
            {t('admin.students.inviteHint')}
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
            onChange={(e) => {
              const v = e.currentTarget.value;
              setForm((f) => ({ ...f, fullName: v }));
            }}
          />
          <TextInput
            label={t('auth.email')}
            type="email"
            required
            value={form.email}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setForm((f) => ({ ...f, email: v }));
            }}
          />
          <TextInput
            label={t('auth.phone')}
            type="tel"
            value={form.phone}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setForm((f) => ({ ...f, phone: v }));
            }}
          />
          <div>
            <Text size="sm" fw={500} mb={4} id="invite-locale">
              {t('admin.students.emailLanguage')}
            </Text>
            <SegmentedControl
              aria-labelledby="invite-locale"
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
            <Button type="submit" loading={invite.isPending}>
              {t('admin.students.sendInvite')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
};
