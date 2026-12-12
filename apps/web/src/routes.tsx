import {
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from '@tanstack/react-router';
import { z } from 'zod';
import { RequireAuth } from './auth/RequireAuth';
import { AppLayout } from './layout/AppLayout';
import { AdminHomePage } from './pages/admin/AdminHomePage';
import { AdminLayout } from './pages/admin/AdminLayout';
import { AuditPage } from './pages/admin/AuditPage';
import { RolesPage } from './pages/admin/RolesPage';
import { UsersPage } from './pages/admin/UsersPage';
import { ChangePasswordPage } from './pages/auth/ChangePasswordPage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PortalPage } from './pages/portal/PortalPage';

const redirectSearch = z.object({ redirect: z.string().optional() });

const rootRoute = createRootRoute({ component: AppLayout, notFoundComponent: NotFoundPage });
const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: HomePage });

const studentLoginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  validateSearch: redirectSearch,
  component: function StudentLogin() {
    const { redirect } = studentLoginRoute.useSearch();
    return <LoginPage kind="student" redirect={redirect} />;
  },
});
const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/register',
  component: RegisterPage,
});
const passwordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/account/password',
  component: ChangePasswordPage,
});
const portalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/portal',
  component: () => (
    <RequireAuth kind="student">
      <PortalPage />
    </RequireAuth>
  ),
});

const staffLoginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/login',
  validateSearch: redirectSearch,
  component: function StaffLogin() {
    const { redirect } = staffLoginRoute.useSearch();
    return <LoginPage kind="staff" redirect={redirect} />;
  },
});
const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin',
  component: AdminLayout,
});
const adminIndexRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/',
  component: AdminHomePage,
});
const adminUsersRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/users',
  component: () => (
    <RequireAuth kind="staff" permission="users.read">
      <UsersPage />
    </RequireAuth>
  ),
});
const adminRolesRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/roles',
  component: () => (
    <RequireAuth kind="staff" permission="users.read">
      <RolesPage />
    </RequireAuth>
  ),
});
const adminAuditRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/audit',
  component: () => (
    <RequireAuth kind="staff" permission="audit.read">
      <AuditPage />
    </RequireAuth>
  ),
});

const routeTree = rootRoute.addChildren([
  homeRoute,
  studentLoginRoute,
  registerRoute,
  passwordRoute,
  portalRoute,
  staffLoginRoute,
  adminRoute.addChildren([adminIndexRoute, adminUsersRoute, adminRolesRoute, adminAuditRoute]),
]);

export const createAppRouter = (history?: RouterHistory) => createRouter({ routeTree, history });

export const router = createAppRouter();

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
