import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Group,
  Modal,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS, type Permission, type RoleRow } from '@afaq/shared';
import { api } from '../../api/client';
import { errorText } from '../../auth/errors';
import { can, useAuth } from '../../auth/store';
import { roleName } from './UsersPage';

export const RolesPage = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const manage = can(user, 'roles.manage');
  const [editing, setEditing] = useState<RoleRow | 'new' | null>(null);
  const roles = useQuery({
    queryKey: ['admin', 'roles'],
    queryFn: () => api.get<RoleRow[]>('/api/v1/admin/roles'),
  });
  const onError = (err: unknown) =>
    notifications.show({ color: 'red', message: errorText(t, err, 'admin.errors') });
  const done = () => {
    setEditing(null);
    void qc.invalidateQueries({ queryKey: ['admin'] });
  };
  const save = useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Record<string, unknown> }) =>
      id ? api.patch(`/api/v1/admin/roles/${id}`, body) : api.post('/api/v1/admin/roles', body),
    onSuccess: () => {
      notifications.show({ color: 'teal', message: t('admin.users.saved') });
      done();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/api/v1/admin/roles/${id}`),
    onSuccess: () => {
      notifications.show({ color: 'teal', message: t('admin.roles.deleted') });
      done();
    },
    onError,
  });

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>{t('admin.roles.title')}</Title>
        {manage && <Button onClick={() => setEditing('new')}>{t('admin.roles.add')}</Button>}
      </Group>
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        {roles.data?.map((role) => (
          <Card key={role.id} withBorder padding="md">
            <Stack gap="xs">
              <Group justify="space-between">
                <Title order={3} size="h4">
                  {roleName(role, i18n.language)}
                </Title>
                <Group gap={4}>
                  {role.isSystem && <Badge variant="outline">{t('admin.roles.system')}</Badge>}
                  <Badge variant="light">
                    {t('admin.roles.users')}: {role.userCount}
                  </Badge>
                </Group>
              </Group>
              {role.isSystem ? (
                <Text size="sm" c="dimmed">
                  {t('admin.roles.systemHint')}
                </Text>
              ) : (
                <Group gap={4}>
                  {role.permissions.map((p) => (
                    <Badge key={p} variant="dot">
                      {t(`permissions.${p}`)}
                    </Badge>
                  ))}
                </Group>
              )}
              {manage && !role.isSystem && (
                <Group gap="xs" justify="flex-end">
                  <Button size="xs" variant="subtle" onClick={() => setEditing(role)}>
                    {t('admin.users.edit')}
                  </Button>
                  <Button
                    size="xs"
                    variant="subtle"
                    color="red"
                    onClick={() =>
                      modals.openConfirmModal({
                        title: t('admin.roles.delete'),
                        children: (
                          <Text size="sm">
                            {t('admin.roles.confirmDelete', {
                              name: roleName(role, i18n.language),
                            })}
                          </Text>
                        ),
                        labels: {
                          confirm: t('admin.roles.delete'),
                          cancel: t('admin.users.cancel'),
                        },
                        confirmProps: { color: 'red' },
                        onConfirm: () => remove.mutate(role.id),
                      })
                    }
                  >
                    {t('admin.roles.delete')}
                  </Button>
                </Group>
              )}
            </Stack>
          </Card>
        ))}
      </SimpleGrid>
      <RoleModal
        key={editing === 'new' ? 'new' : (editing?.id ?? 'none')}
        role={editing}
        mine={user?.permissions ?? []}
        busy={save.isPending}
        onClose={() => setEditing(null)}
        onSubmit={(body) =>
          save.mutate(
            editing && editing !== 'new'
              ? {
                  id: editing.id,
                  body: { nameAr: body.nameAr, nameEn: body.nameEn, permissions: body.permissions },
                }
              : { body },
          )
        }
      />
    </Stack>
  );
};

type ModalProps = {
  role: RoleRow | 'new' | null;
  mine: Permission[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (body: {
    key: string;
    nameAr: string;
    nameEn: string;
    permissions: Permission[];
  }) => void;
};

const RoleModal = ({ role, mine, busy, onClose, onSubmit }: ModalProps) => {
  const { t } = useTranslation();
  const existing = role && role !== 'new' ? role : null;
  const [key, setKey] = useState(existing?.key ?? '');
  const [nameAr, setNameAr] = useState(existing?.nameAr ?? '');
  const [nameEn, setNameEn] = useState(existing?.nameEn ?? '');
  const [perms, setPerms] = useState<string[]>(existing?.permissions ?? []);
  return (
    <Modal
      opened={!!role}
      onClose={onClose}
      title={existing ? t('admin.users.edit') : t('admin.roles.add')}
      centered
      size="lg"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ key, nameAr, nameEn, permissions: perms as Permission[] });
        }}
      >
        <Stack>
          <TextInput
            label={t('admin.roles.key')}
            dir="ltr"
            required
            disabled={!!existing}
            pattern="[a-z][a-z0-9_]{1,49}"
            value={key}
            onChange={(e) => setKey(e.currentTarget.value)}
          />
          <TextInput
            label={t('admin.roles.nameAr')}
            required
            value={nameAr}
            onChange={(e) => setNameAr(e.currentTarget.value)}
          />
          <TextInput
            label={t('admin.roles.nameEn')}
            required
            dir="ltr"
            value={nameEn}
            onChange={(e) => setNameEn(e.currentTarget.value)}
          />
          <Checkbox.Group label={t('admin.roles.permissions')} value={perms} onChange={setPerms}>
            <SimpleGrid cols={{ base: 1, sm: 2 }} mt="xs">
              {PERMISSIONS.map((p) => (
                <Checkbox
                  key={p}
                  value={p}
                  label={t(`permissions.${p}`)}
                  // لا يُمنح ما لا يملكه المستخدم (الخادم يرفضه أيضاً)
                  disabled={!mine.includes(p)}
                />
              ))}
            </SimpleGrid>
          </Checkbox.Group>
          {mine.length < PERMISSIONS.length && (
            <Alert color="gray" variant="light">
              {t('admin.errors.FORBIDDEN')}
            </Alert>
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
