import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ApplicationInput, StudentDetail, StudentProfileInput } from '@afaq/shared';
import { api } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { can, useAuth } from '../../../auth/store';
import { ApplicationForm } from '../../../features/applications/ApplicationForm';
import { DocumentsPanel } from '../../../features/applications/DocumentsPanel';
import { countryName, dateText, intakeText } from '../../../features/applications/format';
import { ProfileForm } from '../../../features/applications/ProfileForm';
import { StatusBadge } from '../../../features/applications/StatusBadge';
import { StudentMeetings } from '../../../features/consultations/StudentMeetings';
import { notify } from '../../../ui/notify';
import { loc } from '../catalog/format';

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <Text size="xs" c="dimmed">
      {label}
    </Text>
    <Text size="sm">{children || '—'}</Text>
  </div>
);

export const StudentDetailPage = ({ id }: { id: string }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const manageStudents = can(user, 'students.manage');
  const manageApps = can(user, 'applications.manage');
  const [editing, setEditing] = useState(false);
  const [applying, setApplying] = useState(false);
  const base = `/api/v1/admin/students/${id}`;
  const student = useQuery({
    queryKey: ['admin', 'student', id],
    queryFn: () => api.get<StudentDetail>(base),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin'] });
  const fail = (err: unknown) =>
    notify({ color: 'red', message: errorText(t, err, 'admin.errors') });

  const save = useMutation({
    mutationFn: (input: StudentProfileInput) => api.put(`${base}/profile`, input),
    onSuccess: () => {
      notify({ color: 'teal', message: t('portal.saved') });
      setEditing(false);
      refresh();
    },
    onError: fail,
  });
  const resendInvite = useMutation({
    mutationFn: () => api.post(`${base}/invite`),
    onSuccess: () => notify({ color: 'teal', message: t('admin.students.inviteResent') }),
    onError: fail,
  });
  const setStatus = useMutation({
    mutationFn: (status: 'active' | 'disabled') => api.patch(`${base}/status`, { status }),
    onSuccess: (_d, status) => {
      notify({
        color: 'teal',
        message: t(status === 'active' ? 'admin.students.enabled' : 'admin.students.disabledDone'),
      });
      refresh();
    },
    onError: fail,
  });
  const apply = useMutation({
    mutationFn: (input: ApplicationInput) =>
      api.post<{ id: string }>(`${base}/applications`, input),
    onSuccess: (data) => {
      refresh();
      void navigate({ to: '/admin/applications/$id', params: { id: data.id } });
    },
    onError: fail,
  });

  if (!student.data) return <Loader aria-label={t('auth.loading')} />;
  const { account, profile: p, applications, documents } = student.data;
  const L = (k: string) => t(`applications.profile.${k}`);
  const opt = (group: string, v: string | null) => (v ? t(`${group}.${v}`) : '');

  return (
    <Stack>
      <Anchor renderRoot={(props) => <Link {...props} to="/admin/students" />} size="sm">
        {t('admin.students.back')}
      </Anchor>
      <Group justify="space-between">
        <Group gap="xs">
          <Title order={2}>{p.fullName}</Title>
          <Badge color={account.emailVerified ? 'teal' : 'orange'} variant="light">
            {account.emailVerified ? t('account.verify.verified') : t('account.verify.pending')}
          </Badge>
          {account.status === 'disabled' && (
            <Badge color="gray" variant="light">
              {t('admin.users.disabled')}
            </Badge>
          )}
        </Group>
        <Group>
          {manageStudents && (
            <Button
              variant="default"
              color={account.status === 'active' ? 'red' : undefined}
              loading={setStatus.isPending}
              onClick={() =>
                account.status === 'active'
                  ? modals.openConfirmModal({
                      title: t('admin.students.disableTitle'),
                      children: (
                        <Text size="sm">
                          {t('admin.students.confirmDisable', { name: p.fullName })}
                        </Text>
                      ),
                      labels: {
                        confirm: t('admin.users.disable'),
                        cancel: t('admin.users.cancel'),
                      },
                      confirmProps: { color: 'red' },
                      onConfirm: () => setStatus.mutate('disabled'),
                    })
                  : setStatus.mutate('active')
              }
            >
              {t(account.status === 'active' ? 'admin.students.disable' : 'admin.students.enable')}
            </Button>
          )}
          {manageStudents && (
            <Button variant="default" onClick={() => setEditing(true)}>
              {t('admin.students.editProfile')}
            </Button>
          )}
          {manageApps && (
            <Button onClick={() => setApplying(true)}>{t('admin.applications.onBehalf')}</Button>
          )}
        </Group>
      </Group>
      {account.invitePending && (
        <Alert color="blue" role="status">
          <Group justify="space-between" wrap="wrap">
            <Text size="sm">{t('admin.students.invitePending')}</Text>
            {manageStudents && (
              <Button
                size="xs"
                variant="light"
                loading={resendInvite.isPending}
                onClick={() => resendInvite.mutate()}
              >
                {t('admin.students.resendInvite')}
              </Button>
            )}
          </Group>
        </Alert>
      )}
      <Card withBorder>
        <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }}>
          <Field label={L('email')}>
            <span dir="ltr">{p.email}</span>
          </Field>
          <Field label={L('phone')}>
            <span dir="ltr">{p.phone}</span>
          </Field>
          <Field label={L('dateOfBirth')}>{p.dateOfBirth && dateText(lang, p.dateOfBirth)}</Field>
          <Field label={L('gender')}>{opt('applications.genders', p.gender)}</Field>
          <Field label={L('nationality')}>
            {p.nationality && countryName(lang, p.nationality)}
          </Field>
          <Field label={L('residenceCountry')}>
            {p.residenceCountry && countryName(lang, p.residenceCountry)}
          </Field>
          <Field label={L('city')}>{p.city}</Field>
          <Field label={L('educationLevel')}>
            {opt('applications.educationLevels', p.educationLevel)}
          </Field>
          <Field label={L('institution')}>{p.institution}</Field>
          <Field label={L('gpa')}>{p.gpa}</Field>
          <Field label={L('graduationYear')}>{p.graduationYear}</Field>
          <Field label={L('englishTest')}>
            {opt('applications.englishTests', p.englishTest)}
            {p.englishScore != null && ` · ${p.englishScore}`}
          </Field>
          <Field label={L('preferredLevel')}>{opt('catalog.levels', p.preferredLevel)}</Field>
          <Field label={t('admin.students.registered')}>{dateText(lang, p.createdAt)}</Field>
        </SimpleGrid>
        {p.about && (
          <Text size="sm" mt="sm" style={{ whiteSpace: 'pre-wrap' }}>
            {p.about}
          </Text>
        )}
      </Card>

      <Card withBorder>
        <Title order={3} size="h4" mb="sm">
          {t('admin.students.applications')}
        </Title>
        {applications.length === 0 ? (
          <Text c="dimmed">{t('admin.applications.empty')}</Text>
        ) : (
          <Table.ScrollContainer minWidth={560}>
            <Table>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('applications.reference')}</Table.Th>
                  <Table.Th>{t('applications.program')}</Table.Th>
                  <Table.Th>{t('applications.intake')}</Table.Th>
                  <Table.Th>{t('applications.status')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {applications.map((a) => (
                  <Table.Tr key={a.id}>
                    <Table.Td>
                      {can(user, 'applications.read') ? (
                        <Anchor
                          dir="ltr"
                          renderRoot={(props) => (
                            <Link {...props} to="/admin/applications/$id" params={{ id: a.id }} />
                          )}
                        >
                          {a.reference}
                        </Anchor>
                      ) : (
                        <span dir="ltr">{a.reference}</span>
                      )}
                    </Table.Td>
                    <Table.Td>
                      {loc(lang, a.programNameAr, a.programNameEn)} —{' '}
                      {loc(lang, a.universityNameAr, a.universityNameEn)}
                    </Table.Td>
                    <Table.Td>{intakeText(lang, a.intakeYear, a.intakeMonth)}</Table.Td>
                    <Table.Td>
                      <StatusBadge status={a.status} />
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>

      {can(user, 'meetings.manage') && <StudentMeetings studentId={id} name={p.fullName} />}

      <Card withBorder>
        <Title order={3} size="h4" mb="sm">
          {t('applications.documents')}
        </Title>
        <DocumentsPanel
          documents={documents}
          uploadPath={manageApps ? `${base}/documents` : undefined}
          documentsBase="/api/v1/admin/documents"
          allowDelete={manageApps}
          onChanged={refresh}
        />
      </Card>

      <Modal
        opened={editing}
        onClose={() => setEditing(false)}
        title={t('admin.students.editProfile')}
        size="xl"
        closeButtonProps={{ 'aria-label': t('actions.close') }}
      >
        <ProfileForm
          profile={p}
          busy={save.isPending}
          onSubmit={save.mutate}
          onCancel={() => setEditing(false)}
        />
      </Modal>
      <Modal
        opened={applying}
        onClose={() => setApplying(false)}
        title={t('admin.applications.onBehalf')}
        size="lg"
        closeButtonProps={{ 'aria-label': t('actions.close') }}
      >
        <Text size="sm" c="dimmed" mb="sm">
          {t('admin.applications.onBehalfHint')}
        </Text>
        <ApplicationForm
          busy={apply.isPending}
          submitLabel={t('admin.applications.create')}
          onSubmit={apply.mutate}
          onCancel={() => setApplying(false)}
        />
      </Modal>
    </Stack>
  );
};
