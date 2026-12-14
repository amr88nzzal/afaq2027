import { Container, Group, NavLink, Stack, Text, Title } from '@mantine/core';
import {
  IconCalendarEvent,
  IconFileText,
  IconId,
  IconListDetails,
  IconUserCircle,
} from '@tabler/icons-react';
import { Link, Outlet, useLocation } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { RequireAuth } from '../../auth/RequireAuth';
import { useAuth } from '../../auth/store';
import { VerifyEmailBanner } from '../../features/applications/VerifyEmailBanner';

const ITEMS = [
  { to: '/portal', label: 'portal.nav.home', icon: IconListDetails, exact: true },
  { to: '/portal/profile', label: 'portal.nav.profile', icon: IconId },
  { to: '/portal/documents', label: 'portal.nav.documents', icon: IconFileText },
  { to: '/portal/meetings', label: 'portal.nav.meetings', icon: IconCalendarEvent },
  { to: '/portal/account', label: 'portal.nav.account', icon: IconUserCircle },
] as const;

const PortalNav = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const isActive = (to: string, exact?: boolean) =>
    exact
      ? pathname === to || pathname.startsWith('/portal/applications')
      : pathname.startsWith(to);
  return (
    <nav aria-label={t('portal.title')}>
      <Group gap={4} wrap="wrap">
        {ITEMS.map((item) => {
          const active = isActive(item.to, 'exact' in item);
          return (
            <NavLink
              key={item.to}
              component={Link}
              to={item.to}
              // رابط «طلباتي» (/portal) لا يُعلَّم نشطاً في بقية صفحات البوابة
              activeOptions={{ exact: 'exact' in item }}
              label={t(item.label)}
              leftSection={<item.icon size={18} aria-hidden />}
              active={active}
              aria-current={active ? 'page' : undefined}
              w="auto"
            />
          );
        })}
      </Group>
    </nav>
  );
};

export const PortalLayout = () => {
  const { t } = useTranslation();
  const auth = useAuth();
  return (
    <RequireAuth kind="student">
      <Container size="lg" py="lg">
        <Stack>
          <div>
            <Title order={1} size="h2">
              {t('portal.title')}
            </Title>
            <Text c="dimmed">{t('portal.welcome', { name: auth.user?.fullName ?? '' })}</Text>
          </div>
          <PortalNav />
          <VerifyEmailBanner />
          <Outlet />
        </Stack>
      </Container>
    </RequireAuth>
  );
};
