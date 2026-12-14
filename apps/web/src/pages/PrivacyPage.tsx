import { Container, List, Stack, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { BRAND_NAME, PAGE_META, PRIVACY_VERSION, type Lang } from '@afaq/shared';
import { usePageMeta } from '../site/head';

const SECTIONS = ['data', 'use', 'sharing', 'storage', 'cookies', 'rights', 'contact'] as const;

/** ملخص سياسة الخصوصية (النص القانوني الكامل في المرحلة 7 مع الموقع العام) */
export const PrivacyPage = () => {
  const { t, i18n } = useTranslation();
  const lang: Lang = i18n.language === 'en' ? 'en' : 'ar';
  const brand = BRAND_NAME[lang];
  usePageMeta(PAGE_META.privacy[lang].title, PAGE_META.privacy[lang].description);
  return (
    <Container size="sm" py="xl">
      <Stack>
        <Title order={1}>{t('account.privacy.title')}</Title>
        <Text c="dimmed" size="sm">
          {t('account.privacy.version', { version: PRIVACY_VERSION })}
        </Text>
        <Text>{t('account.privacy.intro', { brand })}</Text>
        {SECTIONS.map((s) => (
          <section key={s} aria-labelledby={`privacy-${s}`}>
            <Title order={2} size="h4" id={`privacy-${s}`} mb="xs">
              {t(`account.privacy.sections.${s}.title`)}
            </Title>
            <List spacing={4}>
              {(
                t(`account.privacy.sections.${s}.items`, { returnObjects: true, brand }) as string[]
              ).map((item) => (
                <List.Item key={item}>{item}</List.Item>
              ))}
            </List>
          </section>
        ))}
      </Stack>
    </Container>
  );
};
