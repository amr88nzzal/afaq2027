import {
  ActionIcon,
  AppShell,
  Button,
  Group,
  Image,
  Menu,
  Title,
  useMantineColorScheme,
} from '@mantine/core';
import { IconMenu2, IconMoon, IconSun } from '@tabler/icons-react';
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
  const isStaff = auth.status === 'authenticated' && auth.user.kind === 'staff';
  const home = isStaff ? '/admin' : '/portal';
  const homeLabel = isStaff ? 'nav.admin' : 'nav.portal';
  const account = isStaff ? '/admin/security' : '/portal/account';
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
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap" miw={0}>
            {/* الشعار نقطي ذهبي على أسود: يُعرض داخل إطار دائري حتى تصل نسخة SVG شفافة */}
            <Image
              src="/brand/logo-96.webp"
              alt=""
              w={36}
              h={36}
              miw={36}
              radius="50%"
              aria-hidden
            />
            <Title
              order={1}
              fz={{ base: 17, sm: 22 }}
              c="var(--mantine-color-teal-text)"
              lineClamp={1}
            >
              {t('app.name')}
            </Title>
          </Group>
          <Group gap="xs" wrap="nowrap">
            {/* روابط الحساب: أزرار على الشاشات الواسعة وقائمة على الجوال كي لا يتداخل الرأس */}
            <Group gap="xs" wrap="nowrap" visibleFrom="sm">
              {auth.status === 'authenticated' ? (
                <>
                  <Button component={Link} to={home} variant="subtle">
                    {t(homeLabel)}
                  </Button>
                  <Button component={Link} to={account} variant="subtle">
                    {t('nav.account')}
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
            </Group>
            <Menu position="bottom-end" withinPortal>
              <Menu.Target>
                <ActionIcon variant="default" size="lg" hiddenFrom="sm" aria-label={t('nav.menu')}>
                  <IconMenu2 size={18} aria-hidden />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                {auth.status === 'authenticated' ? (
                  <>
                    <Menu.Item component={Link} to={home}>
                      {t(homeLabel)}
                    </Menu.Item>
                    <Menu.Item component={Link} to={account}>
                      {t('nav.account')}
                    </Menu.Item>
                    <Menu.Item onClick={() => void authStore.logout()}>
                      {t('auth.logout')}
                    </Menu.Item>
                  </>
                ) : (
                  <Menu.Item component={Link} to="/login">
                    {t('nav.studentLogin')}
                  </Menu.Item>
                )}
              </Menu.Dropdown>
            </Menu>
            <Button
              variant="subtle"
              aria-label={t('actions.switchLangLabel')}
              lang={next}
              onClick={() => void setLang(next).then(() => authStore.saveLocale(next))}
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
