import { Anchor, Container, Stack, Text, Title } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { usePageMeta } from './head';
import { useLangParam } from './lang';

/** «غير موجودة» داخل الموقع العام (عنصر غير منشور أو رابط قديم) */
export const SiteNotFound = () => {
  const { t } = useTranslation();
  const lp = useLangParam();
  usePageMeta(t('notFound.title'));
  return (
    <Container size="sm" py={64}>
      <Stack gap="md" align="center" ta="center">
        <Title order={1}>{t('notFound.title')}</Title>
        <Text c="dimmed">{t('site.notFoundBody')}</Text>
        <Anchor renderRoot={(p) => <Link {...p} to="/{-$lang}" params={lp} />}>
          {t('notFound.back')}
        </Anchor>
      </Stack>
    </Container>
  );
};
