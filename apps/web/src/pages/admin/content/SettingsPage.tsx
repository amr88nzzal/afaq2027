import {
  Button,
  Group,
  NumberInput,
  SimpleGrid,
  Stack,
  Switch,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BUDGET_CURRENCIES,
  DEFAULT_FX,
  whatsappLink,
  type BudgetCurrency,
  type SettingsKey,
  type SiteSettings,
} from '@afaq/shared';
import { api } from '../../../api/client';
import { errorText } from '../../../auth/errors';
import { MediaField } from '../../../features/content/MediaPicker';
import { DateField } from '../../../ui/dates';
import { notify } from '../../../ui/notify';

type Values = Record<string, string | boolean | null>;

/** نموذج مجموعة واحدة: يحفظ المجموعة كاملة (PUT) */
const Section = <K extends SettingsKey>({
  group,
  initial,
  children,
}: {
  group: K;
  initial: SiteSettings[K];
  children: (
    field: (k: string) => {
      value: string;
      onChange: (e: { currentTarget: { value: string } }) => void;
    },
    values: Values,
    set: (k: string, v: string | boolean | null) => void,
  ) => ReactNode;
}) => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [values, setValues] = useState<Values>(() => ({ ...(initial as Values) }));
  const set = (k: string, v: string | boolean | null) => setValues((s) => ({ ...s, [k]: v }));
  const field = (k: string) => ({
    value: typeof values[k] === 'string' ? values[k] : '',
    onChange: (e: { currentTarget: { value: string } }) => set(k, e.currentTarget.value),
  });
  const save = useMutation({
    mutationFn: () => api.put(`/api/v1/admin/settings/${group}`, values),
    onSuccess: () => {
      notify({ color: 'teal', message: t('admin.content.saved') });
      void qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'media'] });
    },
    onError: (err) => notify({ color: 'red', message: errorText(t, err, 'admin.content.errors') }),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <Stack pt="md">
        {children(field, values, set)}
        <Group justify="flex-end">
          <Button type="submit" loading={save.isPending}>
            {t('admin.content.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
};

/** أدوات التحويل: المتابعة التلقائية وأسعار الصرف التقريبية (الفارغ = الافتراضي) */
const ConversionSection = ({ initial }: { initial: SiteSettings['conversion'] }) => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [followUps, setFollowUps] = useState(initial.followUps !== false);
  const [fxDate, setFxDate] = useState<string | null>(initial.fxDate || null);
  const [rates, setRates] = useState<Partial<Record<BudgetCurrency, number | string>>>(() => ({
    ...(initial.fxRates ?? {}),
  }));
  const custom = Object.fromEntries(
    Object.entries(rates).filter(([, v]) => typeof v === 'number' && v > 0),
  );
  const save = useMutation({
    mutationFn: () =>
      api.put('/api/v1/admin/settings/conversion', {
        followUps,
        fxDate: Object.keys(custom).length ? (fxDate ?? '') : '',
        fxRates: custom,
      }),
    onSuccess: () => {
      notify({ color: 'teal', message: t('admin.content.saved') });
      void qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
    },
    onError: (err) => notify({ color: 'red', message: errorText(t, err, 'admin.content.errors') }),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <Stack pt="md">
        <Switch
          label={t('admin.content.followUps')}
          description={t('admin.content.followUpsHint')}
          checked={followUps}
          onChange={(e) => setFollowUps(e.currentTarget.checked)}
        />
        <Title order={2} size="h4" mt="md">
          {t('admin.content.fxTitle')}
        </Title>
        <Text size="sm" c="dimmed">
          {t('admin.content.fxHint', { date: DEFAULT_FX.date })}
        </Text>
        <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }}>
          {BUDGET_CURRENCIES.filter((c) => c !== 'USD').map((c) => (
            <NumberInput
              key={c}
              label={t('admin.content.fxRate', { currency: c })}
              placeholder={String(DEFAULT_FX.perUsd[c])}
              value={rates[c] ?? ''}
              onChange={(v) => setRates((r) => ({ ...r, [c]: v }))}
              min={0}
              max={100_000}
              decimalScale={4}
              allowNegative={false}
              dir="ltr"
            />
          ))}
        </SimpleGrid>
        <DateField
          label={t('admin.content.fxDate')}
          description={t('admin.content.fxDateHint')}
          value={fxDate}
          onChange={setFxDate}
        />
        <Group justify="flex-end">
          <Button type="submit" loading={save.isPending}>
            {t('admin.content.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SOCIAL = ['facebook', 'instagram', 'x', 'linkedin', 'youtube', 'tiktok', 'telegram'] as const;

export const SettingsPage = () => {
  const { t } = useTranslation();
  const settings = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => api.get<SiteSettings>('/api/v1/admin/settings'),
  });
  const data = settings.data;

  return (
    <Stack>
      <Title order={1} size="h2">
        {t('admin.content.settings')}
      </Title>
      {data && (
        <Tabs defaultValue="contact">
          <Tabs.List>
            <Tabs.Tab value="contact">{t('admin.content.contact')}</Tabs.Tab>
            <Tabs.Tab value="social">{t('admin.content.social')}</Tabs.Tab>
            <Tabs.Tab value="seo">{t('admin.content.seo')}</Tabs.Tab>
            <Tabs.Tab value="analytics">{t('admin.content.analytics')}</Tabs.Tab>
            <Tabs.Tab value="conversion">{t('admin.content.conversion')}</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="contact">
            <Section group="contact" initial={data.contact}>
              {(field, values, set) => (
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <TextInput
                    label={t('admin.content.email')}
                    type="email"
                    dir="ltr"
                    maxLength={254}
                    {...field('email')}
                  />
                  <TextInput
                    label={t('admin.content.phone')}
                    description={t('admin.content.phoneHint')}
                    type="tel"
                    dir="ltr"
                    maxLength={30}
                    {...field('phone')}
                  />
                  <TextInput
                    label={t('admin.content.whatsapp')}
                    description={t('admin.content.phoneHint')}
                    type="tel"
                    dir="ltr"
                    maxLength={30}
                    {...field('whatsapp')}
                    error={
                      typeof values.whatsapp === 'string' &&
                      values.whatsapp.trim() !== '' &&
                      !whatsappLink(values.whatsapp)
                        ? t('admin.content.whatsappInvalid')
                        : undefined
                    }
                  />
                  <Switch
                    mt={{ sm: 'xl' }}
                    label={t('admin.content.whatsappButton')}
                    description={t('admin.content.whatsappButtonHint')}
                    checked={values.whatsappButton !== false}
                    onChange={(e) => set('whatsappButton', e.currentTarget.checked)}
                  />
                  <Textarea
                    label={t('admin.content.whatsappMessageAr')}
                    description={t('admin.content.whatsappMessageHint')}
                    placeholder={t('whatsapp.defaultMessage', { lng: 'ar' })}
                    autosize
                    maxLength={300}
                    {...field('whatsappMessageAr')}
                  />
                  <Textarea
                    label={t('admin.content.whatsappMessageEn')}
                    description={t('admin.content.whatsappMessageHint')}
                    placeholder={t('whatsapp.defaultMessage', { lng: 'en' })}
                    dir="ltr"
                    autosize
                    maxLength={300}
                    {...field('whatsappMessageEn')}
                  />
                  <Textarea
                    label={t('admin.content.addressAr')}
                    autosize
                    maxLength={300}
                    {...field('addressAr')}
                  />
                  <Textarea
                    label={t('admin.content.addressEn')}
                    dir="ltr"
                    autosize
                    maxLength={300}
                    {...field('addressEn')}
                  />
                  <TextInput
                    label={t('admin.content.hoursAr')}
                    maxLength={200}
                    {...field('hoursAr')}
                  />
                  <TextInput
                    label={t('admin.content.hoursEn')}
                    dir="ltr"
                    maxLength={200}
                    {...field('hoursEn')}
                  />
                </SimpleGrid>
              )}
            </Section>
          </Tabs.Panel>
          <Tabs.Panel value="social">
            <Section group="social" initial={data.social}>
              {(field) => (
                <>
                  <Text size="sm" c="dimmed">
                    {t('admin.content.socialHint')}
                  </Text>
                  <SimpleGrid cols={{ base: 1, sm: 2 }}>
                    {SOCIAL.map((k) => (
                      <TextInput
                        key={k}
                        label={t(`admin.content.${k}`)}
                        type="url"
                        dir="ltr"
                        placeholder="https://"
                        maxLength={500}
                        {...field(k)}
                      />
                    ))}
                  </SimpleGrid>
                </>
              )}
            </Section>
          </Tabs.Panel>
          <Tabs.Panel value="seo">
            <Section group="seo" initial={data.seo}>
              {(field, values, set) => (
                <>
                  <Text size="sm" c="dimmed">
                    {t('admin.content.seoHint')}
                  </Text>
                  <SimpleGrid cols={{ base: 1, sm: 2 }}>
                    <TextInput
                      label={t('admin.content.seoTitleAr')}
                      maxLength={70}
                      {...field('titleAr')}
                    />
                    <TextInput
                      label={t('admin.content.seoTitleEn')}
                      dir="ltr"
                      maxLength={70}
                      {...field('titleEn')}
                    />
                    <Textarea
                      label={t('admin.content.seoDescriptionAr')}
                      autosize
                      maxLength={300}
                      {...field('descriptionAr')}
                    />
                    <Textarea
                      label={t('admin.content.seoDescriptionEn')}
                      dir="ltr"
                      autosize
                      maxLength={300}
                      {...field('descriptionEn')}
                    />
                  </SimpleGrid>
                  <MediaField
                    label={t('admin.content.ogImage')}
                    description={t('admin.content.ogImageHint')}
                    value={(values['ogImageMediaId'] as string | null) ?? null}
                    onChange={(v) => set('ogImageMediaId', v)}
                  />
                  <Switch
                    label={t('admin.content.allowIndexing')}
                    description={t('admin.content.allowIndexingHint')}
                    checked={values['allowIndexing'] === true}
                    onChange={(e) => set('allowIndexing', e.currentTarget.checked)}
                  />
                </>
              )}
            </Section>
          </Tabs.Panel>
          <Tabs.Panel value="analytics">
            <Section group="analytics" initial={data.analytics}>
              {(field, values, set) => {
                const id =
                  typeof values['umamiWebsiteId'] === 'string'
                    ? values['umamiWebsiteId'].trim()
                    : '';
                return (
                  <>
                    <Text size="sm" c="dimmed">
                      {t('admin.content.analyticsHint')}
                    </Text>
                    <Switch
                      label={t('admin.content.analyticsEnabled')}
                      checked={values['enabled'] === true}
                      onChange={(e) => set('enabled', e.currentTarget.checked)}
                    />
                    <TextInput
                      label={t('admin.content.umamiWebsiteId')}
                      description={t('admin.content.umamiWebsiteIdHint')}
                      dir="ltr"
                      maxLength={36}
                      maw={420}
                      {...field('umamiWebsiteId')}
                      error={
                        id !== '' && !UUID_RE.test(id)
                          ? t('admin.content.umamiWebsiteIdInvalid')
                          : undefined
                      }
                    />
                  </>
                );
              }}
            </Section>
          </Tabs.Panel>
          <Tabs.Panel value="conversion">
            <ConversionSection initial={data.conversion} />
          </Tabs.Panel>
        </Tabs>
      )}
    </Stack>
  );
};
