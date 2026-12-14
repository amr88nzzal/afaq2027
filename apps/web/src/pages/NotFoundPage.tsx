import { Anchor, Container, Stack, Title } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

export const NotFoundPage = () => {
  const { t } = useTranslation();
  return (
    <Container size="sm" py="xl">
      <Stack gap="md">
        <Title order={1} size="h2">
          {t('notFound.title')}
        </Title>
        <Anchor
          renderRoot={(props) => <Link {...props} to="/{-$lang}" params={{ lang: undefined }} />}
        >
          {t('notFound.back')}
        </Anchor>
      </Stack>
    </Container>
  );
};
