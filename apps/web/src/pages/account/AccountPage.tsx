import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Code,
  CopyButton,
  Group,
  Image,
  Loader,
  Modal,
  PasswordInput,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  PrivacyStatus,
  RecoveryCodes,
  TelegramLink,
  TelegramStatus,
  TotpSetup,
} from '@afaq/shared';
import { api, downloadFile } from '../../api/client';
import { errorText } from '../../auth/errors';
import { authStore, useAuth } from '../../auth/store';
import { confirmAction } from '../../features/applications/confirm';
import { dateText } from '../../features/applications/format';
import { notify } from '../../ui/notify';

type TotpOverview = { available: boolean; enabled: boolean; recoveryCodesLeft: number };

const fail = (t: (k: string) => string) => (err: unknown) =>
  notify({ color: 'red', message: errorText(t as never, err) });

/** رموز الاسترداد تُعرض مرة واحدة مع زر نسخ */
const RecoveryCodesCard = ({ codes, onDone }: { codes: string[]; onDone: () => void }) => {
  const { t } = useTranslation();
  return (
    <Alert color="yellow" title={t('account.totp.recoveryTitle')} role="status">
      <Stack gap="xs">
        <Text size="sm">{t('account.totp.recoveryBody')}</Text>
        <SimpleGrid cols={2} spacing={4} dir="ltr">
          {codes.map((c) => (
            <Code key={c}>{c}</Code>
          ))}
        </SimpleGrid>
        <Group>
          <CopyButton value={codes.join('\n')}>
            {({ copied, copy }) => (
              <Button size="xs" variant="default" onClick={copy}>
                {copied ? t('admin.users.copied') : t('admin.users.copy')}
              </Button>
            )}
          </CopyButton>
          <Button size="xs" onClick={onDone}>
            {t('account.totp.saved')}
          </Button>
        </Group>
      </Stack>
    </Alert>
  );
};

const TotpSection = () => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const auth = useAuth();
  const overview = useQuery({
    queryKey: ['account', 'totp'],
    queryFn: () => api.get<TotpOverview>('/api/v1/account/totp'),
  });
  const [setup, setSetup] = useState<TotpSetup | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['account', 'totp'] });
    await authStore.reloadMe().catch(() => undefined);
  };
  const onError = fail(t);

  const start = useMutation({
    mutationFn: () => api.post<TotpSetup>('/api/v1/account/totp/setup'),
    onSuccess: (data) => {
      setSetup(data);
      setCode('');
    },
    onError,
  });
  const enable = useMutation({
    mutationFn: () => api.post<RecoveryCodes>('/api/v1/account/totp/enable', { code }),
    onSuccess: async (data) => {
      setSetup(null);
      setCode('');
      setCodes(data.codes);
      notify({ color: 'teal', message: t('account.totp.enabled') });
      await refresh();
    },
    onError,
  });
  const disable = useMutation({
    mutationFn: () => api.post('/api/v1/account/totp/disable', { password, code }),
    onSuccess: async () => {
      setCode('');
      setPassword('');
      notify({ color: 'teal', message: t('account.totp.disabled') });
      await refresh();
    },
    onError,
  });
  const regenerate = useMutation({
    mutationFn: () => api.post<RecoveryCodes>('/api/v1/account/totp/recovery-codes', { code }),
    onSuccess: async (data) => {
      setCode('');
      setCodes(data.codes);
      await refresh();
    },
    onError,
  });

  if (overview.isError) return null;
  if (!overview.data) return <Loader aria-label={t('auth.loading')} />;
  const o = overview.data;
  const codeInput = (
    <TextInput
      label={t('account.totp.code')}
      autoComplete="one-time-code"
      inputMode="numeric"
      maxLength={6}
      dir="ltr"
      value={code}
      onChange={(e) => setCode(e.currentTarget.value.replace(/\D/g, ''))}
      maw={200}
    />
  );
  const submit = (fn: () => void) => (e: FormEvent) => {
    e.preventDefault();
    fn();
  };

  return (
    <Card withBorder>
      <Stack>
        <Group justify="space-between">
          <Title order={3} size="h4">
            {t('account.totp.title')}
          </Title>
          <Badge color={o.enabled ? 'teal' : 'gray'} variant="light">
            {o.enabled ? t('account.totp.on') : t('account.totp.off')}
          </Badge>
        </Group>
        <Text size="sm" c="dimmed">
          {t('account.totp.body')}
        </Text>
        {auth.user?.mfaSetupRequired && (
          <Alert color="orange" role="alert">
            {t('account.totp.required')}
          </Alert>
        )}
        {!o.available && (
          <Alert color="gray" role="status">
            {t('auth.errors.TOTP_UNAVAILABLE')}
          </Alert>
        )}
        {codes && <RecoveryCodesCard codes={codes} onDone={() => setCodes(null)} />}

        {!o.enabled && o.available && !setup && (
          <Button onClick={() => start.mutate()} loading={start.isPending} w="fit-content">
            {t('account.totp.start')}
          </Button>
        )}
        {!o.enabled && setup && (
          <form onSubmit={submit(() => enable.mutate())}>
            <Stack>
              <Text size="sm">{t('account.totp.scan')}</Text>
              <Image
                src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qrSvg)}`}
                alt={t('account.totp.qrAlt')}
                w={180}
                h={180}
                bg="white"
                p={4}
                radius="sm"
              />
              <Text size="sm">
                {t('account.totp.manual')} <Code dir="ltr">{setup.secret}</Code>
              </Text>
              {codeInput}
              <Group>
                <Button type="submit" loading={enable.isPending} disabled={code.length !== 6}>
                  {t('account.totp.confirm')}
                </Button>
                <Button variant="default" onClick={() => setSetup(null)}>
                  {t('portal.cancel')}
                </Button>
              </Group>
            </Stack>
          </form>
        )}
        {o.enabled && (
          <form onSubmit={submit(() => regenerate.mutate())}>
            <Stack>
              <Text size="sm">{t('account.totp.codesLeft', { count: o.recoveryCodesLeft })}</Text>
              {codeInput}
              <Group>
                <Button
                  type="submit"
                  variant="default"
                  loading={regenerate.isPending}
                  disabled={code.length !== 6}
                >
                  {t('account.totp.regenerate')}
                </Button>
              </Group>
              <PasswordInput
                label={t('auth.currentPassword')}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.currentTarget.value)}
                maw={320}
              />
              <Button
                color="red"
                variant="light"
                w="fit-content"
                loading={disable.isPending}
                disabled={code.length !== 6 || !password}
                onClick={() =>
                  confirmAction({
                    title: t('account.totp.disable'),
                    body: t('account.totp.confirmDisable'),
                    confirm: t('account.totp.disable'),
                    danger: true,
                    onConfirm: () => disable.mutate(),
                  })
                }
              >
                {t('account.totp.disable')}
              </Button>
            </Stack>
          </form>
        )}
      </Stack>
    </Card>
  );
};

/** تذكيرات المتابعة (للطالب): بريد وتيليجرام حين يبدأ ولا يكمل */
const FollowUpsSection = () => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const key = ['account', 'follow-ups'];
  const pref = useQuery({
    queryKey: key,
    queryFn: () => api.get<{ enabled: boolean }>('/api/v1/account/follow-ups'),
  });
  const save = useMutation({
    mutationFn: (enabled: boolean) => api.put('/api/v1/account/follow-ups', { enabled }),
    onSuccess: (_d, enabled) => {
      qc.setQueryData(key, { enabled });
      notify({
        color: 'teal',
        message: t(enabled ? 'account.followUps.on' : 'account.followUps.off'),
      });
    },
    onError: fail(t),
  });
  if (pref.isError) return null;
  return (
    <Card withBorder>
      <Stack gap="xs">
        <Title order={3} size="h4">
          {t('account.followUps.title')}
        </Title>
        <Switch
          label={t('account.followUps.label')}
          description={t('account.followUps.body')}
          checked={pref.data?.enabled ?? true}
          disabled={!pref.data || save.isPending}
          onChange={(e) => save.mutate(e.currentTarget.checked)}
        />
      </Stack>
    </Card>
  );
};

const TelegramSection = () => {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: ['account', 'telegram'],
    queryFn: () => api.get<TelegramStatus>('/api/v1/account/telegram'),
  });
  const [link, setLink] = useState<TelegramLink | null>(null);
  const onError = fail(t);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['account', 'telegram'] });
  const create = useMutation({
    mutationFn: () => api.post<TelegramLink>('/api/v1/account/telegram/link'),
    onSuccess: setLink,
    onError,
  });
  const unlink = useMutation({
    mutationFn: () => api.delete('/api/v1/account/telegram'),
    onSuccess: () => {
      setLink(null);
      refresh();
    },
    onError,
  });

  if (status.isError) return null;
  if (!status.data) return <Loader aria-label={t('auth.loading')} />;
  const s = status.data;
  return (
    <Card withBorder>
      <Stack>
        <Group justify="space-between">
          <Title order={3} size="h4">
            {t('account.telegram.title')}
          </Title>
          <Badge color={s.linked ? 'teal' : 'gray'} variant="light">
            {s.linked ? t('account.telegram.linked') : t('account.telegram.notLinked')}
          </Badge>
        </Group>
        <Text size="sm" c="dimmed">
          {t('account.telegram.body')}
        </Text>
        {!s.available ? (
          <Alert color="gray" role="status">
            {t('auth.errors.TELEGRAM_UNAVAILABLE')}
          </Alert>
        ) : s.linked ? (
          <Group>
            <Text size="sm">
              {s.username ? <span dir="ltr">@{s.username}</span> : t('account.telegram.linked')}
              {s.linkedAt &&
                ` · ${new Date(s.linkedAt).toLocaleDateString(i18n.language === 'en' ? 'en-GB' : 'ar')}`}
            </Text>
            <Button
              variant="light"
              color="red"
              size="xs"
              loading={unlink.isPending}
              onClick={() => unlink.mutate()}
            >
              {t('account.telegram.unlink')}
            </Button>
          </Group>
        ) : link ? (
          <Stack gap="xs">
            <Text size="sm">{t('account.telegram.steps')}</Text>
            <Group>
              <Button component="a" href={link.url} target="_blank" rel="noopener noreferrer">
                {t('account.telegram.open')}
              </Button>
              <Button variant="default" onClick={refresh}>
                {t('account.telegram.check')}
              </Button>
            </Group>
            <Text size="xs" c="dimmed">
              {t('account.telegram.manual')} <Code dir="ltr">/start {link.code}</Code>
            </Text>
          </Stack>
        ) : (
          <Button w="fit-content" onClick={() => create.mutate()} loading={create.isPending}>
            {t('account.telegram.link')}
          </Button>
        )}
      </Stack>
    </Card>
  );
};

/** بيانات الطالب: تنزيل نسخة منها وطلب حذفها (بكلمة المرور) */
const PrivacySection = () => {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: ['portal', 'privacy'],
    queryFn: () => api.get<PrivacyStatus>('/api/v1/portal/privacy'),
  });
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState('');
  const [exporting, setExporting] = useState(false);
  const onError = fail(t);
  const request = useMutation({
    mutationFn: () =>
      api.post<PrivacyStatus>('/api/v1/portal/privacy/erasure-request', { password }),
    onSuccess: (data) => {
      qc.setQueryData(['portal', 'privacy'], data);
      setAsking(false);
      setPassword('');
      notify({ color: 'teal', message: t('account.dataRights.sent') });
    },
    onError,
  });
  const cancel = useMutation({
    mutationFn: () => api.delete('/api/v1/portal/privacy/erasure-request'),
    onSuccess: () => {
      qc.setQueryData(['portal', 'privacy'], { erasureRequestedAt: null });
      notify({ color: 'teal', message: t('account.dataRights.cancelled') });
    },
    onError,
  });
  const exportData = async () => {
    setExporting(true);
    try {
      await downloadFile(
        '/api/v1/portal/privacy/export',
        `afaq-my-data-${new Date().toISOString().slice(0, 10)}.json`,
      );
      notify({ color: 'teal', message: t('account.dataRights.exported') });
    } catch (err) {
      onError(err);
    } finally {
      setExporting(false);
    }
  };
  const requestedAt = status.data?.erasureRequestedAt;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    request.mutate();
  };

  return (
    <Card withBorder>
      <Stack gap="sm">
        <Title order={3} size="h4">
          {t('account.dataRights.title')}
        </Title>
        <Text size="sm">{t('account.dataRights.body')}</Text>
        <Group>
          <Button variant="default" loading={exporting} onClick={() => void exportData()}>
            {t('account.dataRights.export')}
          </Button>
          {status.data && !requestedAt && (
            <Button variant="light" color="red" onClick={() => setAsking(true)}>
              {t('account.dataRights.request')}
            </Button>
          )}
        </Group>
        <Text size="xs" c="dimmed">
          {t('account.dataRights.filesNote')}
        </Text>
        {requestedAt && (
          <Alert color="orange" role="status">
            <Group justify="space-between" wrap="wrap">
              <Text size="sm">
                {t('account.dataRights.requested', { date: dateText(i18n.language, requestedAt) })}
              </Text>
              <Button
                size="xs"
                variant="default"
                loading={cancel.isPending}
                onClick={() => cancel.mutate()}
              >
                {t('account.dataRights.cancel')}
              </Button>
            </Group>
          </Alert>
        )}
      </Stack>
      <Modal
        opened={asking}
        onClose={() => setAsking(false)}
        title={t('account.dataRights.requestTitle')}
        closeButtonProps={{ 'aria-label': t('actions.close') }}
      >
        <form onSubmit={submit}>
          <Stack>
            <Text size="sm">{t('account.dataRights.requestBody')}</Text>
            <PasswordInput
              label={t('auth.currentPassword')}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.currentTarget.value)}
            />
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setAsking(false)}>
                {t('admin.users.cancel')}
              </Button>
              <Button type="submit" color="red" loading={request.isPending} disabled={!password}>
                {t('account.dataRights.send')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </Card>
  );
};

/** حساب المستخدم: البريد، كلمة المرور، التحقق الثنائي (للموظف)، وتيليجرام، وبيانات الطالب */
export const AccountPage = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  if (!user) return null;
  return (
    <Stack>
      {/* في البوابة عنوان الصفحة الأعلى «بوابة الطالب» (h1)، وفي الإدارة هذا هو h1 */}
      <Title order={user.kind === 'student' ? 2 : 1} size="h2">
        {t('account.title')}
      </Title>
      <Card withBorder>
        <Group justify="space-between" wrap="wrap">
          <div>
            <Text size="xs" c="dimmed">
              {t('auth.email')}
            </Text>
            <Text dir="ltr" ta="start">
              {user.email}
            </Text>
          </div>
          {user.kind === 'student' && (
            <Badge color={user.emailVerified ? 'teal' : 'orange'} variant="light">
              {user.emailVerified ? t('account.verify.verified') : t('account.verify.pending')}
            </Badge>
          )}
          <Anchor component={Link} to="/account/password">
            {t('auth.changeTitle')}
          </Anchor>
        </Group>
      </Card>
      {user.kind === 'staff' && <TotpSection />}
      {/* قبل إعداد التحقق الثنائي لا يُسمح إلا به */}
      {!user.mfaSetupRequired && <TelegramSection />}
      {user.kind === 'student' && <FollowUpsSection />}
      {user.kind === 'student' && <PrivacySection />}
    </Stack>
  );
};
