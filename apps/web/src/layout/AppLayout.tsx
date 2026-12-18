import {
  ActionIcon,
  AppShell,
  Burger,
  Button,
  Container,
  Group,
  Image,
  Menu,
  Text,
  UnstyledButton,
  useMantineColorScheme,
} from '@mantine/core';
import { useDisclosure, useMediaQuery } from '@mantine/hooks';
import {
  IconLanguage,
  IconLock,
  IconLogout,
  IconMenu2,
  IconMoon,
  IconSun,
  IconUserCircle,
} from '@tabler/icons-react';
import { Link, Outlet, useLocation, useNavigate, useRouterState } from '@tanstack/react-router';
import { useEffect } from 'react';
import { alternatePath, fullTitle, parsePublicPath } from '@afaq/shared';
import { authStore, useAuth } from '../auth/store';
import { useTranslation } from 'react-i18next';
import { setLang, type Lang } from '../i18n';
import { useLangParam } from '../site/lang';
import { FloatingDock } from './FloatingDock';
import { hasAdminSideNav, isSiteAuthPath, SideNavContext } from './sideNav';
import { SiteFrame } from '../site/SiteFrame';
import { useAnalytics } from '../analytics';

const NAV = [
  { to: '/{-$lang}/programs', label: 'site.nav.programs' },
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
  // «غير موجودة» في أي مكان تُعرض بشكل الموقع العام وتضع عنوانها بنفسها
  const notFound = useRouterState({
    select: (s) =>
      s.matches.some(
        (m) => m.status === 'notFound' || (m as { globalNotFound?: boolean }).globalNotFound,
      ),
  });
  const siteAuth = isSiteAuthPath(pathname);
  // شكل الموقع العام (رأس أخضر داكن بروابط الموقع وتذييل): الصفحات العامة والدخول و«غير موجودة»
  const site = isPublic || siteAuth || notFound;
  // لوحة الإدارة: قائمة جانبية ثابتة على الشاشات الواسعة، ودرج يفتح ويُغلق بزر التبديل على الجوال (كما في HRMS)
  const sideNav = isStaff && hasAdminSideNav(pathname);
  const [navOpened, nav] = useDisclosure(false);
  const closeNav = nav.close;
  // الانتقال إلى صفحة أخرى يغلق الدرج
  useEffect(() => {
    closeNav();
  }, [pathname, closeNav]);
  // الرأس الأخضر الداكن في الموقع العام: أزرار بيضاء
  const onDark = site ? 'white' : undefined;
  // في الصفحات العامة اللغة جزء من الرابط: التبديل ينتقل إلى الصفحة نفسها باللغة الأخرى
  useAnalytics();
  const switchLang = async () => {
    const alt = alternatePath(pathname, next);
    await setLang(next);
    if (alt) await navigate({ to: alt as '/', search: true as never, replace: false });
    void authStore.saveLocale(next);
  };
  // الصفحات العامة تضع عنوانها بنفسها (usePageMeta). غيرها (الإدارة والبوابة والدخول) يأخذ
  // عنوان التبويب من عنوان الصفحة الظاهر (WCAG 2.4.2)، ويتبعه حين تصل البيانات أو تتغير اللغة.
  // البوابة عنوانها الثابت h1 «بوابة الطالب»، فالقسم من أول h2.
  useEffect(() => {
    if (isPublic || notFound) return;
    const brand = t('app.name');
    const portal = pathname.startsWith('/portal');
    const update = () => {
      const main = document.querySelector('main') ?? document.body;
      const el = (portal && main.querySelector('h2')) || main.querySelector('h1, h2');
      const heading = el?.textContent?.trim();
      const title = heading && heading !== brand ? fullTitle(heading, brand) : brand;
      if (document.title !== title) document.title = title;
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [isPublic, notFound, t, pathname]);
  // يستعيد الجلسة مرة عند فتح التطبيق (كوكي التحديث)
  useEffect(() => {
    void authStore.restore();
  }, []);
  // عرض الجوال: دون sm في لوحة الإدارة (حيث يظهر زر الدرج)، ودون md في غيرها (حيث تظهر قائمة الروابط)
  const compact = useMediaQuery(sideNav ? '(max-width: 47.99em)' : '(max-width: 61.99em)', false, {
    getInitialValueInEffect: false,
  });
  // علامة الشعار SVG المعتمد: كريمية/ذهبية على رأس الموقع الأخضر والوضع الداكن، وزمردية/ذهبية شفافة على الفاتح
  const logo = (
    <Image
      src={site || colorScheme === 'dark' ? '/brand/afaq-mark-on-dark.svg' : '/brand/afaq-mark.svg'}
      alt=""
      w={62}
      h={51}
      miw={62}
      aria-hidden
    />
  );
  const brand = (
    <UnstyledButton
      renderRoot={(p) => <Link {...p} to="/{-$lang}" params={lp} />}
      aria-label={t('nav.homeLink', { brand: t('app.name') })}
      miw={0}
    >
      <Group gap="xs" wrap="nowrap" miw={0}>
        {/* على الجوال الشعار في طرف الشاشة والاسم إلى الداخل؛ على الشاشة الواسعة الشعار في البداية */}
        {!compact && logo}
        {/* ليس عنواناً: كل صفحة لها h1 خاص بها */}
        <Text
          fw={700}
          fz={{ base: 17, sm: 22 }}
          c={site ? undefined : 'var(--mantine-color-teal-text)'}
          className={site ? 'site-brand site-display' : undefined}
          lineClamp={1}
        >
          {t('app.name')}
        </Text>
        {compact && logo}
      </Group>
    </UnstyledButton>
  );
  const langButton = (
    <Button
      variant="subtle"
      color={onDark}
      px={compact ? 'xs' : undefined}
      aria-label={t('actions.switchLangLabel')}
      lang={next}
      onClick={() => void switchLang()}
    >
      {t('actions.switchLang')}
    </Button>
  );
  const schemeButton = (
    <ActionIcon
      variant={site ? 'outline' : 'default'}
      color={onDark}
      size="lg"
      aria-label={t('actions.toggleScheme')}
      onClick={toggleColorScheme}
    >
      {colorScheme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
    </ActionIcon>
  );
  const accountButtons = (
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
            variant={site ? 'outline' : 'default'}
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
  );
  const menu = (
    <Menu position={compact ? 'bottom-start' : 'bottom-end'} withinPortal>
      <Menu.Target>
        <ActionIcon
          variant={site ? 'outline' : 'default'}
          color={onDark}
          size="lg"
          hiddenFrom="md"
          aria-label={t('nav.menu')}
        >
          <IconMenu2 size={18} aria-hidden />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {site &&
          NAV.map((n) => (
            <Menu.Item key={n.to} renderRoot={(p) => <Link {...p} to={n.to} params={lp} />}>
              {t(n.label)}
            </Menu.Item>
          ))}
        {site && (
          <Menu.Item renderRoot={(p) => <Link {...p} to="/{-$lang}/consultation" params={lp} />}>
            {t('site.nav.consultation')}
          </Menu.Item>
        )}
        {site && <Menu.Divider hiddenFrom="sm" />}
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
  );
  const burger = sideNav ? (
    <Burger
      opened={navOpened}
      onClick={nav.toggle}
      hiddenFrom="sm"
      size="sm"
      aria-label={t(navOpened ? 'nav.closeMenu' : 'nav.openMenu')}
      aria-expanded={navOpened}
      aria-controls="admin-sidenav"
    />
  ) : null;
  const staffActions = (
    <StaffHeaderActions
      name={auth.status === 'authenticated' ? auth.user.fullName : ''}
      onSwitchLang={() => void switchLang()}
      menuPosition={compact ? 'bottom-start' : 'bottom-end'}
    />
  );
  const actions = sideNav ? (
    <Group gap="xs" wrap="nowrap">
      {burger}
      {staffActions}
    </Group>
  ) : compact ? (
    <Group gap={6} wrap="nowrap">
      {menu}
      {langButton}
      {schemeButton}
      {accountButtons}
    </Group>
  ) : (
    <Group gap="xs" wrap="nowrap">
      {/* روابط الحساب: أزرار على الشاشات الواسعة وقائمة على الجوال كي لا يتداخل الرأس */}
      {site && (
        <Group gap="xs" wrap="nowrap" component="nav" aria-label={t('site.nav.label')}>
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
            color="gold.4"
            renderRoot={(p) => <Link {...p} to="/{-$lang}/consultation" params={lp} />}
          >
            {t('site.nav.consultation')}
          </Button>
        </Group>
      )}
      {accountButtons}
      {langButton}
      {schemeButton}
    </Group>
  );
  return (
    <SideNavContext.Provider value={{ opened: navOpened, close: nav.close }}>
      <AppShell
        header={{ height: 60 }}
        navbar={
          sideNav ? { width: 260, breakpoint: 'sm', collapsed: { mobile: !navOpened } } : undefined
        }
        // الموقع والبوابة: الحاويات تضع هوامشها بنفسها (مصطفّة مع الرأس)؛ لوحة الإدارة بهامش ثابت
        padding={sideNav ? 'md' : 0}
      >
        <a href="#main" className="skip-link">
          {t('nav.skip')}
        </a>
        <AppShell.Header className={site ? 'site-header' : undefined}>
          {/* على الجوال: زر القائمة في الزاوية (يمين العربية ويسار الإنجليزية) والشعار في الجهة المقابلة.
              الترتيب في DOM يتبع الترتيب المرئي فيبقى تسلسل التنقل بلوحة المفاتيح منطقياً */}
          {/* خارج لوحة الإدارة: محتوى الرأس في حاوية الصفحة نفسها فيصطف الشعار والروابط مع المحتوى تحته */}
          <Container size="lg" fluid={sideNav} px={sideNav ? 'md' : undefined} h="100%">
            <Group h="100%" justify="space-between" wrap="nowrap">
              {compact ? (
                <>
                  {actions}
                  {brand}
                </>
              ) : (
                <>
                  {brand}
                  {actions}
                </>
              )}
            </Group>
          </Container>
        </AppShell.Header>
        <AppShell.Main id="main">
          {/* شجرة ثابتة: تبديل الغلاف بين صفحة الدخول ووجهتها كان يعيد تركيب Outlet فيلغي الانتقال */}
          <SiteFrame enabled={siteAuth}>
            <Outlet />
          </SiteFrame>
        </AppShell.Main>
        {/* واتساب للزوار والطلاب؛ لا في لوحة الإدارة */}
        <FloatingDock whatsapp={!sideNav} />
      </AppShell>
    </SideNavContext.Provider>
  );
};

/** أيقونات رأس لوحة الإدارة (كما في HRMS): اللغة والوضع وقائمة الحساب، تبقى ظاهرة على الجوال */
const StaffHeaderActions = ({
  name,
  onSwitchLang,
  menuPosition,
}: {
  name: string;
  onSwitchLang: () => void;
  menuPosition: 'bottom-start' | 'bottom-end';
}) => {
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
      <Menu position={menuPosition} withinPortal>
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
