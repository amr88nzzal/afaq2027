import { ActionIcon, AppShell, Button, Group, Title, useMantineColorScheme } from '@mantine/core';
import { IconMoon, IconSun } from '@tabler/icons-react';
import { Outlet } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { setLang, type Lang } from '../i18n';

export const AppLayout = () => {
  const { t, i18n } = useTranslation();
  const { toggleColorScheme, colorScheme } = useMantineColorScheme();
  const next: Lang = i18n.language === 'ar' ? 'en' : 'ar';
  return (
    <AppShell header={{ height: 60 }} padding="md">
      <a href="#main" className="skip-link">
        {t('nav.skip')}
      </a>
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Title order={1} size="h3" c="var(--mantine-color-teal-text)">
            {t('app.name')}
          </Title>
          <Group gap="xs">
            <Button
              variant="subtle"
              aria-label={t('actions.switchLangLabel')}
              lang={next}
              onClick={() => void setLang(next)}
            >
              {t('actions.switchLang')}
            </Button>
            <ActionIcon
              variant="default"
              size="lg"
              aria-label={t('actions.toggleScheme')}
              onClick={toggleColorScheme}
            >
              {colorScheme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
            </ActionIcon>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Main id="main">
        <Outlet />
      </AppShell.Main>
    </AppShell>
  );
};
