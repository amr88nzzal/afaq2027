import {
  Alert,
  Anchor,
  Button,
  Card,
  Checkbox,
  Container,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { IconCircleCheck, IconClock, IconRoute } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DESTINATIONS,
  PAGE_META,
  PROGRAM_LEVELS,
  type FormToken,
  type Lang,
  type PublicInquiryResult,
  type Slot,
} from '@afaq/shared';
import { apiGet, apiRequest } from '../api/client';
import { errorText } from '../auth/errors';
import { useAuth } from '../auth/store';
import { countryName, countryOptions } from '../features/applications/format';
import { localZone, whenText } from '../features/consultations/format';
import { SlotPicker } from '../features/consultations/SlotPicker';
import { PageHeader } from '../site/components';
import { useLangParam } from '../site/lang';
import { usePageMeta } from '../site/head';
import { track } from '../analytics';

const EMPTY = {
  fullName: '',
  email: '',
  phone: '',
  residenceCountry: null as string | null,
  destination: null as string | null,
  studyLevel: null as string | null,
  message: '',
  website: '',
};

/**
 * النموذج العام: استفسار مع حجز استشارة اختياري، بلا حساب.
 * الحماية من الروبوتات على الخادم: رمز نموذج موقَّع بمهلة دنيا، حقل فخ مخفي، وحد معدّل.
 */
export const ConsultationPage = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const langParam = useLangParam();
  const meta = PAGE_META.consultation[lang === 'en' ? 'en' : 'ar'];
  usePageMeta(meta.title, meta.description);
  const auth = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [slot, setSlot] = useState<string | null>(null);
  const [privacy, setPrivacy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<PublicInquiryResult | null>(null);

  const token = useQuery({
    queryKey: ['public', 'form-token'],
    queryFn: () => apiGet<FormToken>('/api/v1/public/inquiries/form-token'),
    staleTime: 60 * 60_000,
    meta: { silent: true },
  });
  const slots = useQuery({
    queryKey: ['public', 'slots'],
    queryFn: () => apiGet<Slot[]>('/api/v1/public/consultations/slots?days=14'),
    meta: { silent: true },
  });

  const send = useMutation({
    mutationFn: async () =>
      (
        await apiRequest<PublicInquiryResult>('POST', '/api/v1/public/inquiries', {
          fullName: form.fullName,
          email: form.email,
          phone: form.phone || null,
          residenceCountry: form.residenceCountry,
          destination: form.destination,
          studyLevel: form.studyLevel,
          message: form.message || null,
          slot,
          timezone: localZone(),
          locale: lang as Lang,
          acceptPrivacy: privacy,
          website: form.website,
          formToken: token.data?.token ?? '',
        })
      ).data,
    onSuccess: (data) => {
      setDone(data);
      track(
        data.meeting ? 'consultation_booked' : 'inquiry_sent',
        form.destination ? { destination: form.destination } : undefined,
      );
      window.scrollTo({ top: 0 });
    },
    onError: (err) => {
      setError(errorText(t, err, 'consultations.errors'));
      // وقت محجوز للتو أو نموذج منتهٍ: نحدّث الأوقات والرمز
      void slots.refetch();
      void token.refetch();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!privacy) {
      setError(t('account.privacy.required'));
      return;
    }
    send.mutate();
  };
  const set = (key: keyof typeof EMPTY) => (v: string | null) =>
    setForm((f) => ({ ...f, [key]: v ?? '' }));

  if (done) {
    return (
      <Container size="sm" py="xl">
        <Card withBorder padding="xl">
          <Stack align="center" ta="center">
            <IconCircleCheck size={48} aria-hidden color="var(--mantine-primary-color-filled)" />
            <Title order={2}>{t('consultations.public.doneTitle')}</Title>
            <Text role="status">
              {done.meeting
                ? t('consultations.public.doneBooking', {
                    when: whenText(lang, done.meeting.startsAt),
                  })
                : t('consultations.public.doneInquiry')}
            </Text>
            <Button
              variant="default"
              onClick={() => {
                setDone(null);
                setForm(EMPTY);
                setSlot(null);
                setPrivacy(false);
                void token.refetch();
                void slots.refetch();
              }}
            >
              {t('consultations.public.another')}
            </Button>
          </Stack>
        </Card>
      </Container>
    );
  }

  // الطالب المسجَّل يحجز من بوابته فيُربط الموعد بحسابه، بدل استفسار جديد يكرّر بياناته
  if (auth.status === 'authenticated' && auth.user.kind === 'student') {
    return (
      <Container size="sm" py="xl">
        <Card withBorder padding="xl">
          <Stack align="center" ta="center">
            <Title order={1} size="h2">
              {t('consultations.public.title')}
            </Title>
            <Text>{t('consultations.public.signedIn', { name: auth.user.fullName })}</Text>
            <Button renderRoot={(p) => <Link {...p} to="/portal/meetings" />}>
              {t('consultations.public.signedInAction')}
            </Button>
          </Stack>
        </Card>
      </Container>
    );
  }

  return (
    <>
      <PageHeader
        title={t('consultations.public.title')}
        description={t('consultations.public.intro')}
        banner="/images/section-services.webp"
      />
      <Container size="md" py="lg">
        <ul className="site-trust" aria-label={t('consultations.public.title')}>
          {[
            { icon: IconCircleCheck, label: t('consultations.public.trustFree') },
            { icon: IconClock, label: t('consultations.public.trustReply') },
            { icon: IconRoute, label: t('consultations.public.trustFollowUp') },
          ].map(({ icon: Icon, label }) => (
            <li key={label}>
              <ThemeIcon variant="light" radius="xl" aria-hidden>
                <Icon size={16} aria-hidden />
              </ThemeIcon>
              {label}
            </li>
          ))}
        </ul>
      </Container>
      <Container size="md" pb="xl">
        <form onSubmit={submit} noValidate>
          <Stack gap="lg">
            {error && (
              <Alert color="red" role="alert">
                {error}
              </Alert>
            )}

            <Card withBorder>
              <Stack>
                <Title order={2} size="h4">
                  {t('consultations.public.contact')}
                </Title>
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <TextInput
                    label={t('auth.fullName')}
                    required
                    autoComplete="name"
                    maxLength={200}
                    value={form.fullName}
                    onChange={(e) => set('fullName')(e.currentTarget.value)}
                  />
                  <TextInput
                    label={t('auth.email')}
                    type="email"
                    required
                    dir="ltr"
                    autoComplete="email"
                    value={form.email}
                    onChange={(e) => set('email')(e.currentTarget.value)}
                  />
                  <TextInput
                    label={t('auth.phone')}
                    type="tel"
                    dir="ltr"
                    autoComplete="tel"
                    maxLength={30}
                    value={form.phone}
                    onChange={(e) => set('phone')(e.currentTarget.value)}
                  />
                  <Select
                    label={t('consultations.residenceCountry')}
                    searchable
                    clearable
                    value={form.residenceCountry}
                    onChange={set('residenceCountry')}
                    data={countryOptions(lang)}
                  />
                </SimpleGrid>
                {/* حقل فخ: مخفي عن البشر وقارئات الشاشة، والروبوت يملؤه */}
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    insetInlineStart: '-10000px',
                    height: 0,
                    overflow: 'hidden',
                  }}
                >
                  <label>
                    {t('consultations.public.trap')}
                    <input
                      type="text"
                      name="website"
                      tabIndex={-1}
                      autoComplete="off"
                      value={form.website}
                      onChange={(e) => set('website')(e.currentTarget.value)}
                    />
                  </label>
                </div>
              </Stack>
            </Card>

            <Card withBorder>
              <Stack>
                <Title order={2} size="h4">
                  {t('consultations.public.plan')}
                </Title>
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <Select
                    label={t('consultations.destination')}
                    clearable
                    placeholder={t('consultations.any')}
                    value={form.destination}
                    onChange={set('destination')}
                    data={DESTINATIONS.map((c) => ({ value: c, label: countryName(lang, c) }))}
                  />
                  <Select
                    label={t('consultations.studyLevel')}
                    clearable
                    placeholder={t('consultations.any')}
                    value={form.studyLevel}
                    onChange={set('studyLevel')}
                    data={PROGRAM_LEVELS.map((l) => ({
                      value: l,
                      label: t(`catalog.levels.${l}`),
                    }))}
                  />
                </SimpleGrid>
                <Textarea
                  label={t('consultations.message')}
                  autosize
                  minRows={3}
                  maxLength={2000}
                  value={form.message}
                  onChange={(e) => set('message')(e.currentTarget.value)}
                />
              </Stack>
            </Card>

            <Card withBorder>
              <Stack>
                <div>
                  <Title order={2} size="h4">
                    {t('consultations.public.slot')}
                  </Title>
                  <Text size="sm" c="dimmed">
                    {t('consultations.public.slotHint')}
                  </Text>
                </div>
                <SlotPicker
                  slots={slots.data}
                  loading={slots.isPending}
                  value={slot}
                  onChange={setSlot}
                  label={t('consultations.public.slot')}
                />
                {slot && (
                  <Group gap="xs">
                    <Text size="sm" fw={500}>
                      {t('consultations.selectedSlot', { when: whenText(lang, slot) })}
                    </Text>
                    <Button variant="subtle" size="compact-sm" onClick={() => setSlot(null)}>
                      {t('consultations.clearSlot')}
                    </Button>
                  </Group>
                )}
              </Stack>
            </Card>

            <Checkbox
              checked={privacy}
              onChange={(e) => setPrivacy(e.currentTarget.checked)}
              required
              label={
                <>
                  {t('consultations.public.privacy')}{' '}
                  <Anchor
                    renderRoot={(props) => (
                      <Link {...props} to="/{-$lang}/privacy" params={langParam} target="_blank" />
                    )}
                    inherit
                  >
                    {t('consultations.public.privacyLink')}
                  </Anchor>
                </>
              }
            />
            <Group>
              <Button type="submit" size="md" loading={send.isPending} disabled={!token.data}>
                {slot ? t('consultations.public.submitBooking') : t('consultations.public.submit')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Container>
    </>
  );
};
