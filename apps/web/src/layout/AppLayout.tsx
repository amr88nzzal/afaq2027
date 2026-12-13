import {
  ActionIcon,
  AppShell,
  Burger,
  Button,
  Group,
  Image,
  Menu,
  Text,
  UnstyledButton,
  useMantineColorScheme,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  IconLanguage,
  IconLock,
  IconLogout,
  IconMenu2,
  IconMoon,
  IconSun,
  IconUserCircle,
} from '@tabler/icons-react';
import { Link, Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { alternatePath, parsePublicPath } from '@afaq/shared';
import { authStore, useAuth } from '../auth/store';
import { useTranslation } from 'react-i18next';
import { setLang, type Lang } from '../i18n';
import { useLangParam } from '../site/lang';
import { hasAdminSideNav, SideNavContext } from './sideNav';

const NAV = [
  { to: '/{-$lang}/universities', label: 'site.nav.universities' },
  { to: '/{-$lang}/articles', label: 'site.nav.articles' },
] as const;

export const AppLayout = () => {
  const { t, i18n } = useTranslation();
  const { toggleColorScheme, colorScheme } = useMantineColorScheme();
  const next: Lang = i18n.language === 'ar' ? 'en' : 'ar';
  const auth = useAuth();
  const isStaff = auth.status === 'authenticated' && auth.user.kind === 'staff';
  const home = isStaff ? '/admin' : '/portal';
  const homeLabel = isStaff ? 'nav.admin' : 'nav.portal';
  const account = isStaff ? '/admin/security' : '/portal/account';
  const lp = useLangParam();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isPublic = parsePublicPath(pathname) !== null;
  // لوحة الإدارة: قائمة جانبية ثابتة على الشاشات الواسعة، ودرج يفتح ويُغلق بزر التبديل على الجوال (كما في HRMS)
  const sideNav = isStaff && hasAdminSideNav(pathname);
  const [navOpened, nav] = useDisclosure(false);
  const closeNav = nav.close;
  // الانتقال إلى صفحة أخرى يغلق الدرج
  useEffect(() => {
    closeNav();
  }, [pathname, closeNav]);
  // الرأس الأخضر الداكن في الموقع العام: أزرار بيضاء
  const onDark = isPublic ? 'white' : undefined;
  // في الصفحات العامة اللغة جزء من الرابط: التبديل ينتقل إلى الصفحة نفسها باللغة الأخرى
  const switchLang = async () => {
    const alt = alternatePath(pathname, next);
    await setLang(next);
    if (alt) await navigate({ to: alt as '/', search: true as never, replace: false });
    void authStore.saveLocale(next);
  };
  // الصفحات العامة تضع عنوانها بنفسها (usePageMeta)، وغيرها باسم الموقع
  useEffect(() => {
    if (!isPublic) document.title = t('app.name');
  }, [isPublic, t]);
  // يستعيد الجلسة مرة عند فتح التطبيق (كوكي التحديث)
  useEffect(() => {
    void authStore.restore();
  }, []);
  return (
    <SideNavContext.Provider value={{ opened: navOpened, close: nav.close }}>
      <AppShell
        header={{ height: 60 }}
        navbar={
          sideNav ? { width: 260, breakpoint: 'sm', collapsed: { mobile: !navOpened } } : undefined
        }
        padding={isPublic ? 0 : 'md'}
      >
        <a href="#main" className="skip-link">
          {t('nav.skip')}
        </a>
        <AppShell.Header className={isPublic ? 'site-header' : undefined}>
          <Group h="100%" px="md" justify="space-between" wrap="nowrap">
            <Group gap="xs" wrap="nowrap" miw={0}>
              {sideNav && (
                <Burger
                  opened={navOpened}
                  onClick={nav.toggle}
                  hiddenFrom="sm"
                  size="sm"
                  aria-label={t(navOpened ? 'nav.closeMenu' : 'nav.openMenu')}
                  aria-expanded={navOpened}
                  aria-controls="admin-sidenav"
                />
              )}
              <UnstyledButton
                renderRoot={(p) => <Link {...p} to="/{-$lang}" params={lp} />}
                aria-label={t('nav.homeLink', { brand: t('app.name') })}
                miw={0}
              >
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
                  {/* ليس عنواناً: كل صفحة لها h1 خاص بها */}
                  <Text
                    fw={700}
                    fz={{ base: 17, sm: 22 }}
                    c={isPublic ? undefined : 'var(--mantine-color-teal-text)'}
                    className={isPublic ? 'site-brand site-display' : undefined}
                    lineClamp={1}
                  >
                    {t('app.name')}
                  </Text>
                </Group>
              </UnstyledButton>
            </Group>
            {sideNav ? (
              <StaffHeaderActions
                name={auth.status === 'authenticated' ? auth.user.fullName : ''}
                onSwitchLang={() => void switchLang()}
              />
            ) : (
              <Group gap="xs" wrap="nowrap">
                {/* روابط الحساب: أزرار على الشاشات الواسعة وقائمة على الجوال كي لا يتداخل الرأس */}
                {isPublic && (
                  <Group
                    gap="xs"
                    wrap="nowrap"
                    visibleFrom="md"
                    component="nav"
                    aria-label={t('site.nav.label')}
                  >
                    {NAV.map((n) => (
                      <Button
                        key={n.to}
                        variant="subtle"
                        color={onDark}
                        renderRoot={(p) => <Link {...p} to={n.to} params={lp} />}
                      >
                        {t(n.label)}
                      </Button>
                    ))}
                    <Button
                      color="yellow"
                      renderRoot={(p) => <Link {...p} to="/{-$lang}/consultation" params={lp} />}
                    >
                      {t('site.nav.consultation')}
                    </Button>
                  </Group>
                )}
                <Group gap="xs" wrap="nowrap" visibleFrom="sm">
                  {auth.status === 'authenticated' ? (
                    <>
                      <Button component={Link} to={home} variant="subtle" color={onDark}>
                        {t(homeLabel)}
                      </Button>
                      <Button component={Link} to={account} variant="subtle" color={onDark}>
                        {t('nav.account')}
                      </Button>
                      <Button
                        variant={isPublic ? 'outline' : 'default'}
                        color={onDark}
                        onClick={() => void authStore.logout()}
                      >
                        {t('auth.logout')}
                      </Button>
                    </>
                  ) : (
                    <Button component={Link} to="/login" variant="subtle" color={onDark}>
                      {t('nav.studentLogin')}
                    </Button>
                  )}
                </Group>
                <Menu position="bottom-end" withinPortal>
                  <Menu.Target>
                    <ActionIcon
                      variant={isPublic ? 'outline' : 'default'}
                      color={onDark}
                      size="lg"
                      hiddenFrom="md"
                      aria-label={t('nav.menu')}
                    >
                      <IconMenu2 size={18} aria-hidden />
                    </ActionIcon>
                  </Menu.Target>
                  <Menu.Dropdown>
                    {isPublic &&
                      NAV.map((n) => (
                        <Menu.Item
                          key={n.to}
                          renderRoot={(p) => <Link {...p} to={n.to} params={lp} />}
                        >
                          {t(n.label)}
                        </Menu.Item>
                      ))}
                    {isPublic && (
                      <Menu.Item
                        renderRoot={(p) => <Link {...p} to="/{-$lang}/consultation" params={lp} />}
                      >
                        {t('site.nav.consultation')}
                      </Menu.Item>
                    )}
                    {isPublic && <Menu.Divider hiddenFrom="sm" />}
                    {auth.status === 'authenticated' ? (
                      <>
                        <Menu.Item hiddenFrom="sm" component={Link} to={home}>
                          {t(homeLabel)}
                        </Menu.Item>
                        <Menu.Item hiddenFrom="sm" component={Link} to={account}>
                          {t('nav.account')}
                        </Menu.Item>
                        <Menu.Item hiddenFrom="sm" onClick={() => void authStore.logout()}>
                          {t('auth.logout')}
                        </Menu.Item>
                      </>
                    ) : (
                      <Menu.Item hiddenFrom="sm" component={Link} to="/login">
                        {t('nav.studentLogin')}
                      </Menu.Item>
                    )}
                  </Menu.Dropdown>
                </Menu>
                <Button
                  variant="subtle"
                  color={onDark}
                  aria-label={t('actions.switchLangLabel')}
                  lang={next}
                  onClick={() => void switchLang()}
                >
                  {t('actions.switchLang')}
                </Button>
                <ActionIcon
                  variant={isPublic ? 'outline' : 'default'}
                  color={onDark}
                  size="lg"
                  aria-label={t('actions.toggleScheme')}
                  onClick={toggleColorScheme}
                >
                  {colorScheme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
                </ActionIcon>
              </Group>
            )}
          </Group>
        </AppShell.Header>
        <AppShell.Main id="main">
          <Outlet />
        </AppShell.Main>
      </AppShell>
    </SideNavContext.Provider>
  );
};

/** أيقونات رأس لوحة الإدارة (كما في HRMS): اللغة والوضع وقائمة الحساب، تبقى ظاهرة على الجوال */
const StaffHeaderActions = ({ name, onSwitchLang }: { name: string; onSwitchLang: () => void }) => {
  const { t } = useTranslation();
  const { toggleColorScheme, colorScheme } = useMantineColorScheme();
  return (
    <Group gap={4} wrap="nowrap">
      <ActionIcon
        variant="subtle"
        size="lg"
        aria-label={t('actions.switchLangLabel')}
        title={t('actions.switchLangLabel')}
        onClick={onSwitchLang}
      >
        <IconLanguage size={20} aria-hidden />
      </ActionIcon>
      <ActionIcon
        variant="subtle"
        size="lg"
        aria-label={t('actions.toggleScheme')}
        title={t('actions.toggleScheme')}
        onClick={toggleColorScheme}
      >
        {colorScheme === 'dark' ? (
          <IconSun size={20} aria-hidden />
        ) : (
          <IconMoon size={20} aria-hidden />
        )}
      </ActionIcon>
      <Menu position="bottom-end" withinPortal>
        <Menu.Target>
          <ActionIcon variant="subtle" size="lg" aria-label={t('nav.accountMenu', { name })}>
            <IconUserCircle size={22} aria-hidden />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>{name}</Menu.Label>
          <Menu.Item
            leftSection={<IconLock size={16} aria-hidden />}
            component={Link}
            to="/admin/security"
          >
            {t('nav.account')}
          </Menu.Item>
          <Menu.Item
            leftSection={<IconLogout size={16} aria-hidden />}
            onClick={() => void authStore.logout()}
          >
            {t('auth.logout')}
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
    </Group>
  );
};
