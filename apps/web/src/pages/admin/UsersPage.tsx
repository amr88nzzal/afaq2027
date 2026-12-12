import {
  Badge,
  Button,
  Group,
  Modal,
  MultiSelect,
  Pagination,
  SegmentedControl,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RoleRow, UserRow } from '@afaq/shared';
import { api, apiRequest } from '../../api/client';
import { errorText } from '../../auth/errors';
import { can, useAuth } from '../../auth/store';
import { TempPasswordModal } from './TempPasswordModal';

const PAGE_SIZE = 25;

export const roleName = (role: RoleRow, lang: string) =>
  lang === 'en' ? role.nameEn : role.nameAr;

export const UsersPage = () => {
  const { t, i18n } = useTranslation();
  const { user: me } = useAuth();
  const qc = useQueryClient();
  const manage = can(me, 'users.manage');
  const [kind, setKind] = useState<'all' | 'staff' | 'student'>('all');
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<UserRow | 'new' | null>(null);
  const [temp, setTemp] = useState<string | null>(null);

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (kind !== 'all') params.set('kind', kind);
  if (debounced) params.set('search', debounced);
  const users = useQuery({
    queryKey: ['admin', 'users', kind, debounced, page],
    queryFn: () => apiRequest<UserRow[], { total: number }>('GET', `/api/v1/admin/users?${params}`),
  });
  const roles = useQuery({
    queryKey: ['admin', 'roles'],
    queryFn: () => api.get<RoleRow[]>('/api/v1/admin/roles'),
  });
  const roleById = new Map((roles.data ?? []).map((r) => [r.id, r]));

  const onError = (err: unknown) =>
    notifications.show({ color: 'red', message: errorText(t, err, 'admin.errors') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api.patch(`/api/v1/admin/users/${id}`, body),
    onSuccess: () => {
      notifications.show({ color: 'teal', message: t('admin.users.saved') });
      setEditing(null);
      void refresh();
    },
    onError,
  });
  const create = useMutation({
    mutationFn: (body: { fullName: string; email: string; roleIds: string[] }) =>
      api.post<{ tempPassword: string }>('/api/v1/admin/users', body),
    onSuccess: (data) => {
      setEditing(null);
      setTemp(data.tempPassword);
      void refresh();
    },
    onError,
  });
  const reset = useMutation({
    mutationFn: (id: string) =>
      api.post<{ tempPassword: string }>(`/api/v1/admin/users/${id}/reset-password`),
    onSuccess: (data) => setTemp(data.tempPassword),
    onError,
  });

  const confirm = (message: string, onConfirm: () => void) =>
    modals.openConfirmModal({
      title: t('admin.users.actions'),
      children: <Text size="sm">{message}</Text>,
      labels: { confirm: t('admin.users.save'), cancel: t('admin.users.cancel') },
      confirmProps: { color: 'red' },
      onConfirm,
    });

  const total = users.data?.meta?.total ?? 0;
  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>{t('admin.users.title')}</Title>
        {manage && <Button onClick={() => setEditing('new')}>{t('admin.users.add')}</Button>}
      </Group>
      <Group align="end">
        <TextInput
          label={t('admin.users.search')}
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
            setPage(1);
          }}
          style={{ flex: 1 }}
        />
        <SegmentedControl
          aria-label={t('admin.users.kind')}
          value={kind}
          onChange={(v) => {
            setKind(v as typeof kind);
            setPage(1);
          }}
          data={[
            { value: 'all', label: t('admin.users.all') },
            { value: 'staff', label: t('admin.users.staff') },
            { value: 'student', label: t('admin.users.student') },
          ]}
        />
      </Group>
      <Table.ScrollContainer minWidth={700}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('auth.fullName')}</Table.Th>
              <Table.Th>{t('auth.email')}</Table.Th>
              <Table.Th>{t('admin.users.kind')}</Table.Th>
              <Table.Th>{t('admin.users.roles')}</Table.Th>
              <Table.Th>{t('admin.users.status')}</Table.Th>
              <Table.Th>{t('admin.users.lastLogin')}</Table.Th>
              {manage && <Table.Th>{t('admin.users.actions')}</Table.Th>}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {users.data?.data.length === 0 && (
              <Table.Tr>
                <Table.Td colSpan={7}>
                  <Text c="dimmed">{t('admin.users.empty')}</Text>
                </Table.Td>
              </Table.Tr>
            )}
            {users.data?.data.map((u) => (
              <Table.Tr key={u.id}>
                <Table.Td>{u.fullName}</Table.Td>
                <Table.Td dir="ltr" style={{ textAlign: 'start' }}>
                  {u.email}
                </Table.Td>
                <Table.Td>{t(`admin.users.${u.kind}`)}</Table.Td>
                <Table.Td>
                  <Group gap={4}>
                    {u.roleIds.map((id) => {
                      const r = roleById.get(id);
                      return r ? (
                        <Badge key={id} variant="light">
                          {roleName(r, i18n.language)}
                        </Badge>
                      ) : null;
                    })}
                  </Group>
                </Table.Td>
                <Table.Td>
                  <Badge color={u.status === 'active' ? 'teal' : 'gray'} variant="light">
                    {t(`admin.users.${u.status}`)}
                  </Badge>
                </Table.Td>
                <Table.Td>
                  {u.lastLoginAt
                    ? new Date(u.lastLoginAt).toLocaleString(i18n.language)
                    : t('admin.users.never')}
                </Table.Td>
                {manage && (
                  <Table.Td>
                    <Group gap={4} wrap="nowrap">
                      <Button size="xs" variant="subtle" onClick={() => setEditing(u)}>
                        {t('admin.users.edit')}
                      </Button>
                      <Button
                        size="xs"
                        variant="subtle"
                        color={u.status === 'active' ? 'red' : 'teal'}
                        disabled={u.id === me?.id}
                        onClick={() =>
                          u.status === 'active'
                            ? confirm(t('admin.users.confirmDisable', { name: u.fullName }), () =>
                                update.mutate({ id: u.id, body: { status: 'disabled' } }),
                              )
                            : update.mutate({ id: u.id, body: { status: 'active' } })
                        }
                      >
                        {t(u.status === 'active' ? 'admin.users.disable' : 'admin.users.enable')}
                      </Button>
                      <Button
                        size="xs"
                        variant="subtle"
                        onClick={() =>
                          confirm(t('admin.users.confirmReset', { name: u.fullName }), () =>
                            reset.mutate(u.id),
                          )
                        }
                      >
                        {t('admin.users.resetPassword')}
                      </Button>
                    </Group>
                  </Table.Td>
                )}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {t('admin.users.total', { count: total })}
        </Text>
        <Pagination
          total={Math.max(1, Math.ceil(total / PAGE_SIZE))}
          value={page}
          onChange={setPage}
        />
      </Group>

      <UserModal
        key={editing === 'new' ? 'new' : (editing?.id ?? 'none')}
        user={editing}
        roles={roles.data ?? []}
        busy={create.isPending || update.isPending}
        onClose={() => setEditing(null)}
        onSubmit={(body) =>
          editing === 'new'
            ? create.mutate(body)
            : editing &&
              update.mutate({
                id: editing.id,
                body: editing.kind === 'student' ? { fullName: body.fullName } : body,
              })
        }
      />
      <TempPasswordModal value={temp} onClose={() => setTemp(null)} />
    </Stack>
  );
};

type ModalProps = {
  user: UserRow | 'new' | null;
  roles: RoleRow[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (body: { fullName: string; email: string; roleIds: string[] }) => void;
};

const UserModal = ({ user, roles, busy, onClose, onSubmit }: ModalProps) => {
  const { t, i18n } = useTranslation();
  const existing = user && user !== 'new' ? user : null;
  const [fullName, setFullName] = useState(existing?.fullName ?? '');
  const [email, setEmail] = useState(existing?.email ?? '');
  const [roleIds, setRoleIds] = useState<string[]>(existing?.roleIds ?? []);
  return (
    <Modal
      opened={!!user}
      onClose={onClose}
      title={existing ? t('admin.users.edit') : t('admin.users.add')}
      centered
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ fullName, email, roleIds });
        }}
      >
        <Stack>
          <TextInput
            label={t('auth.fullName')}
            required
            value={fullName}
            onChange={(e) => setFullName(e.currentTarget.value)}
          />
          <TextInput
            label={t('auth.email')}
            type="email"
            required
            disabled={!!existing}
            value={email}
            onChange={(e) => setEmail(e.currentTarget.value)}
          />
          {existing?.kind !== 'student' && (
            <MultiSelect
              label={t('admin.users.roles')}
              data={roles.map((r) => ({ value: r.id, label: roleName(r, i18n.language) }))}
              value={roleIds}
              onChange={setRoleIds}
            />
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('admin.users.cancel')}
            </Button>
            <Button type="submit" loading={busy}>
              {t('admin.users.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
};
