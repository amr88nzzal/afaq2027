import {
  Alert,
  Button,
  Divider,
  Group,
  Modal,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Stepper,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconAlertCircle, IconCalendarDue } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  casKind,
  DEPOSIT_CURRENCIES,
  POST_OFFER_STEPS,
  postOfferStepIndex,
  type ApplicationDetail,
  type PostOffer,
  type PostOfferInput,
} from '@afaq/shared';
import { api } from '../../api/client';
import { errorText } from '../../auth/errors';
import { notify } from '../../ui/notify';

const locale = (lang: string) => (lang === 'en' ? 'en-GB' : 'ar');

/** تاريخ بلا وقت (YYYY-MM-DD) يُعرض كما هو دون إزاحة المنطقة الزمنية */
const dayText = (lang: string, v: string) =>
  new Intl.DateTimeFormat(locale(lang), { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${v}T00:00:00Z`),
  );

const moneyText = (lang: string, amount: number, currency: string) =>
  // بالعربية رمز العملة (GBP) أوضح من «£UK»
  new Intl.NumberFormat(locale(lang), {
    style: 'currency',
    currency,
    currencyDisplay: lang === 'en' ? 'symbol' : 'code',
  }).format(amount);

const todayIso = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <Group justify="space-between" gap="xs" wrap="nowrap">
    <Text size="sm" c="dimmed">
      {label}
    </Text>
    <Text size="sm" ta="end" style={{ overflowWrap: 'anywhere' }}>
      {children}
    </Text>
  </Group>
);

const CODE = /^[A-Za-z0-9-]{1,40}$/;

const EditModal = ({
  opened,
  onClose,
  app,
  onSaved,
}: {
  opened: boolean;
  onClose: () => void;
  app: ApplicationDetail;
  onSaved: () => void;
}) => {
  const { t } = useTranslation();
  const p = app.postOffer;
  const kind = t(`applications.postOffer.cas.${casKind(app.countryCode)}`);
  const [f, setF] = useState<PostOfferInput>({
    depositAmount: p?.depositAmount ?? null,
    depositCurrency: p?.depositCurrency ?? null,
    depositDueOn: p?.depositDueOn ?? null,
    depositPaidOn: p?.depositPaidOn ?? null,
    casNumber: p?.casNumber ?? null,
    casIssuedOn: p?.casIssuedOn ?? null,
    visaReference: p?.visaReference ?? null,
    visaAppliedOn: p?.visaAppliedOn ?? null,
    visaBiometricsOn: p?.visaBiometricsOn ?? null,
    visaDecisionOn: p?.visaDecisionOn ?? null,
  });
  const set = <K extends keyof PostOfferInput>(k: K, v: PostOfferInput[K]) =>
    setF((o) => ({ ...o, [k]: v }));
  const save = useMutation({
    mutationFn: () => api.put(`/api/v1/admin/applications/${app.id}/post-offer`, f),
    onSuccess: () => {
      notify({ color: 'teal', message: t('applications.postOffer.saved') });
      onSaved();
      onClose();
    },
    onError: (err) => notify({ color: 'red', message: errorText(t, err, 'admin.errors') }),
  });
  const currencyMissing = f.depositAmount != null && !f.depositCurrency;
  const badCode = (v: string | null | undefined) =>
    v && !CODE.test(v) ? t('applications.postOffer.codeInvalid') : undefined;
  const invalid = currencyMissing || !!badCode(f.casNumber) || !!badCode(f.visaReference);
  const date = (k: keyof PostOfferInput, label: string) => (
    <TextInput
      label={label}
      type="date"
      value={(f[k] as string | null) ?? ''}
      onChange={(e) => set(k, e.currentTarget.value || null)}
    />
  );
  const code = (k: 'casNumber' | 'visaReference', label: string) => (
    <TextInput
      label={label}
      dir="ltr"
      maxLength={40}
      value={f[k] ?? ''}
      error={badCode(f[k])}
      onChange={(e) => set(k, e.currentTarget.value.toUpperCase() || null)}
    />
  );

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t('applications.postOffer.editTitle')}
      size="lg"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid) save.mutate();
        }}
      >
        <Stack>
          <Text size="sm" c="dimmed">
            {t('applications.postOffer.autoDates')}
          </Text>
          <Title order={3} size="h5">
            {t('applications.postOffer.deposit')}
          </Title>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <NumberInput
              label={t('applications.postOffer.depositAmount')}
              min={0}
              max={1_000_000}
              decimalScale={2}
              thousandSeparator=","
              value={f.depositAmount ?? ''}
              onChange={(v) => set('depositAmount', typeof v === 'number' ? v : null)}
            />
            <Select
              label={t('applications.postOffer.depositCurrency')}
              data={[...DEPOSIT_CURRENCIES]}
              value={f.depositCurrency ?? null}
              onChange={(v) =>
                set('depositCurrency', (v as PostOfferInput['depositCurrency']) ?? null)
              }
              error={currencyMissing ? t('applications.postOffer.currencyRequired') : undefined}
              clearable
            />
            {date('depositDueOn', t('applications.postOffer.depositDueOn'))}
            {date('depositPaidOn', t('applications.postOffer.depositPaidOn'))}
          </SimpleGrid>
          <Divider />
          <Title order={3} size="h5">
            {kind}
          </Title>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            {code('casNumber', t('applications.postOffer.casNumber', { kind }))}
            {date('casIssuedOn', t('applications.postOffer.casIssuedOn', { kind }))}
          </SimpleGrid>
          <Divider />
          <Title order={3} size="h5">
            {t('applications.postOffer.visa')}
          </Title>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            {code('visaReference', t('applications.postOffer.visaReference'))}
            {date('visaAppliedOn', t('applications.postOffer.visaAppliedOn'))}
            {date('visaBiometricsOn', t('applications.postOffer.visaBiometricsOn'))}
            {date('visaDecisionOn', t('applications.postOffer.visaDecisionOn'))}
          </SimpleGrid>
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('applications.postOffer.cancel')}
            </Button>
            <Button type="submit" loading={save.isPending} disabled={invalid}>
              {t('applications.postOffer.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
};

/** تفاصيل مقروءة: تُخفى الحقول الفارغة */
const Details = ({ app, p }: { app: ApplicationDetail; p: PostOffer }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const kind = t(`applications.postOffer.cas.${casKind(app.countryCode)}`);
  const rows: [string, ReactNode][] = [];
  const add = (label: string, v: ReactNode | null | undefined) => {
    if (v != null && v !== '') rows.push([label, v]);
  };
  if (p.depositAmount != null && p.depositCurrency) {
    add(t('applications.postOffer.deposit'), moneyText(lang, p.depositAmount, p.depositCurrency));
  }
  add(t('applications.postOffer.depositDueOn'), p.depositDueOn && dayText(lang, p.depositDueOn));
  add(t('applications.postOffer.depositPaidOn'), p.depositPaidOn && dayText(lang, p.depositPaidOn));
  add(
    t('applications.postOffer.casNumber', { kind }),
    p.casNumber && <span dir="ltr">{p.casNumber}</span>,
  );
  add(
    t('applications.postOffer.casIssuedOn', { kind }),
    p.casIssuedOn && dayText(lang, p.casIssuedOn),
  );
  add(
    t('applications.postOffer.visaReference'),
    p.visaReference && <span dir="ltr">{p.visaReference}</span>,
  );
  add(t('applications.postOffer.visaAppliedOn'), p.visaAppliedOn && dayText(lang, p.visaAppliedOn));
  add(
    t('applications.postOffer.visaBiometricsOn'),
    p.visaBiometricsOn && dayText(lang, p.visaBiometricsOn),
  );
  add(
    t('applications.postOffer.visaDecisionOn'),
    p.visaDecisionOn && dayText(lang, p.visaDecisionOn),
  );
  if (rows.length === 0) return null;
  return (
    <Stack gap={6}>
      {rows.map(([label, v]) => (
        <Row key={label} label={label}>
          {v}
        </Row>
      ))}
    </Stack>
  );
};

/**
 * بطاقة ما بعد القبول: خطوات المتابعة، والتفاصيل، وتنبيه موعد العربون للطالب.
 * الموظف بصلاحية الإدارة يعدّل التفاصيل من نافذة.
 */
export const PostOfferPanel = ({
  app,
  editable = false,
  studentView = false,
  onSaved,
}: {
  app: ApplicationDetail;
  editable?: boolean;
  studentView?: boolean;
  onSaved?: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [editing, setEditing] = useState(false);
  const p = app.postOffer;
  const refused = app.status === 'visa_refused';
  const active = postOfferStepIndex(app.status);
  // قبول مشروط: لم تبدأ الخطوات؛ مسجَّل: كل الخطوات مكتملة
  const current = app.status === 'enrolled' ? POST_OFFER_STEPS.length : Math.max(active, 0);
  const awaitingDeposit =
    studentView &&
    p?.depositDueOn &&
    !p.depositPaidOn &&
    (app.status === 'conditional_offer' || app.status === 'unconditional_offer');
  const overdue = awaitingDeposit && p.depositDueOn! < todayIso();

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Title order={3} size="h4">
          {t('applications.postOffer.title')}
        </Title>
        {editable && (
          <Button size="xs" variant="light" onClick={() => setEditing(true)}>
            {t('applications.postOffer.edit')}
          </Button>
        )}
      </Group>
      {awaitingDeposit && (
        <Alert
          color={overdue ? 'red' : 'yellow'}
          icon={overdue ? <IconAlertCircle aria-hidden /> : <IconCalendarDue aria-hidden />}
        >
          {t(
            overdue ? 'applications.postOffer.depositOverdue' : 'applications.postOffer.depositDue',
            {
              date: dayText(lang, p.depositDueOn!),
            },
          )}
        </Alert>
      )}
      {studentView && refused && (
        <Alert color="red">{t('applications.postOffer.refusedHint')}</Alert>
      )}
      <Stepper
        active={current}
        orientation="vertical"
        size="sm"
        // خطوات متقاربة: البطاقة جانبية ضيقة
        styles={{ step: { minHeight: 44 }, verticalSeparator: { top: 36, bottom: -8 } }}
        aria-label={t('applications.postOffer.title')}
      >
        {POST_OFFER_STEPS.map((s, i) => (
          <Stepper.Step
            key={s}
            label={
              refused && s === 'visa_in_progress'
                ? t('applications.postOffer.refused')
                : t(`applications.postOffer.steps.${s}`)
            }
            color={refused && i === active ? 'red' : undefined}
            icon={refused && i === active ? <IconAlertCircle size={16} aria-hidden /> : undefined}
          />
        ))}
      </Stepper>
      {p ? (
        <Details app={app} p={p} />
      ) : (
        <Text size="sm" c="dimmed">
          {t('applications.postOffer.empty')}
        </Text>
      )}
      {editable && editing && (
        <EditModal opened onClose={() => setEditing(false)} app={app} onSaved={() => onSaved?.()} />
      )}
    </Stack>
  );
};
