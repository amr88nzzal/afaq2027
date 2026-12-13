import { AppShell, NavLink, ScrollArea, Stack } from '@mantine/core';
import {
  IconBuildingBank,
  IconCalendarEvent,
  IconChartBar,
  IconMessageQuestion,
  IconFile,
  IconFileDescription,
  IconLayoutList,
  IconNews,
  IconPhoto,
  IconSettings,
  IconSchool,
  IconListDetails,
  IconLock,
  IconShieldLock,
  IconUsers,
  IconWorld,
} from '@tabler/icons-react';
import { Link, Outlet, useLocation } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { Permission } from '@afaq/shared';
import { RequireAuth } from '../../auth/RequireAuth';
import { canAny, useAuth } from '../../auth/store';
import { useSideNav } from '../../layout/sideNav';

import { MEDIA_PERMISSIONS } from './permissions';

export { MEDIA_PERMISSIONS };

const ITEMS: {
  to: string;
  label: string;
  permission: Permission | Permission[];
  icon: typeof IconUsers;
}[] = [
  {
    to: '/admin/reports',
    label: 'admin.nav.reports',
    permission: 'reports.read',
    icon: IconChartBar,
  },
  {
    to: '/admin/inquiries',
    label: 'admin.nav.inquiries',
    permission: 'inquiries.read',
    icon: IconMessageQuestion,
  },
  {
    to: '/admin/meetings',
    label: 'admin.nav.meetings',
    permission: 'meetings.manage',
    icon: IconCalendarEvent,
  },
  {
    to: '/admin/applications',
    label: 'admin.nav.applications',
    permission: 'applications.read',
    icon: IconFileDescription,
  },
  {
    to: '/admin/students',
    label: 'admin.nav.students',
    permission: 'students.read',
    icon: IconSchool,
  },
  { to: '/admin/users', label: 'admin.nav.users', permission: 'users.read', icon: IconUsers },
  { to: '/admin/roles', label: 'admin.nav.roles', permission: 'users.read', icon: IconShieldLock },
  {
    to: '/admin/universities',
    label: 'admin.nav.universities',
    permission: 'universities.read',
    icon: IconBuildingBank,
  },
  {
    to: '/admin/countries',
    label: 'admin.nav.countries',
    permission: 'universities.read',
    icon: IconWorld,
  },
  { to: '/admin/pages', label: 'admin.nav.pages', permission: 'content.manage', icon: IconFile },
  {
    to: '/admin/articles',
    label: 'admin.nav.articles',
    permission: 'content.manage',
    icon: IconNews,
  },
  {
    to: '/admin/blocks',
    label: 'admin.nav.blocks',
    permission: 'content.manage',
    icon: IconLayoutList,
  },
  { to: '/admin/media', label: 'admin.nav.media', permission: MEDIA_PERMISSIONS, icon: IconPhoto },
  {
    to: '/admin/settings',
    label: 'admin.nav.settings',
    permission: 'settings.manage',
    icon: IconSettings,
  },
  { to: '/admin/audit', label: 'admin.nav.audit', permission: 'audit.read', icon: IconListDetails },
];

const AdminNav = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { close } = useSideNav();
  return (
    <nav
      aria-label={t('admin.title')}
      onClick={(e) => {
        // الضغط على رابط (حتى الصفحة الحالية) يغلق الدرج على الجوال
        if ((e.target as HTMLElement).closest('a')) close();
      }}
    >
      <Stack gap={4}>
        {ITEMS.filter((i) => canAny(user, i.permission)).map((item) => (
          <NavLink
            key={item.to}
            component={Link}
            to={item.to}
            label={t(item.label)}
            leftSection={<item.icon size={18} aria-hidden />}
            active={pathname.startsWith(item.to)}
            aria-current={pathname.startsWith(item.to) ? 'page' : undefined}
          />
        ))}
        <NavLink
          component={Link}
          to="/admin/security"
          label={t('admin.nav.security')}
          leftSection={<IconLock size={18} aria-hidden />}
          active={pathname.startsWith('/admin/security')}
          aria-current={pathname.startsWith('/admin/security') ? 'page' : undefined}
        />
      </Stack>
    </nav>
  );
};

// القائمة في AppShell.Navbar: ثابتة بجانب المحتوى على الشاشات الواسعة،
// ودرج يفتحه زر التبديل في الرأس على الجوال (AppLayout يملك حالة الفتح)
export const AdminLayout = () => (
  <RequireAuth kind="staff">
    <AppShell.Navbar id="admin-sidenav" p="xs">
      <AppShell.Section grow component={ScrollArea}>
        <AdminNav />
      </AppShell.Section>
    </AppShell.Navbar>
    <Outlet />
  </RequireAuth>
);
