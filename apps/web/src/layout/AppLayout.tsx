import { ActionIcon, AppShell, Button, Group, Title, useMantineColorScheme } from '@mantine/core';
import { IconMoon, IconSun } from '@tabler/icons-react';
import { Link, Outlet } from '@tanstack/react-router';
import { useEffect } from 'react';
import { authStore, useAuth } from '../auth/store';
import { useTranslation } from 'react-i18next';
import { setLang, type Lang } from '../i18n';

export const AppLayout = () => {
  const { t, i18n } = useTranslation();
  const { toggleColorScheme, colorScheme } = useMantineColorScheme();
  const next: Lang = i18n.language === 'ar' ? 'en' : 'ar';
  const auth = useAuth();
  // يستعيد الجلسة مرة عند فتح التطبيق (كوكي التحديث)
  useEffect(() => {
    void authStore.restore();
  }, []);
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
            {auth.status === 'authenticated' ? (
              <>
                <Button
                  component={Link}
                  to={auth.user.kind === 'staff' ? '/admin' : '/portal'}
                  variant="subtle"
                >
                  {t(auth.user.kind === 'staff' ? 'nav.admin' : 'nav.portal')}
                </Button>
                <Button component={Link} to="/account/password" variant="subtle">
                  {t('nav.password')}
                </Button>
                <Button variant="default" onClick={() => void authStore.logout()}>
                  {t('auth.logout')}
                </Button>
              </>
            ) : (
              <Button component={Link} to="/login" variant="subtle">
                {t('nav.studentLogin')}
              </Button>
            )}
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
