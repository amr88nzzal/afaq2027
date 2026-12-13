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
import { CountriesPage } from './pages/admin/catalog/CountriesPage';
import { UniversitiesPage } from './pages/admin/catalog/UniversitiesPage';
import { UniversityDetailPage } from './pages/admin/catalog/UniversityDetailPage';
import { RolesPage } from './pages/admin/RolesPage';
import { MEDIA_PERMISSIONS } from './pages/admin/AdminLayout';
import { BlocksPage } from './pages/admin/content/BlocksPage';
import { MediaPage } from './pages/admin/content/MediaPage';
import { PostEditorPage } from './pages/admin/content/PostEditorPage';
import { PostsPage } from './pages/admin/content/PostsPage';
import { SettingsPage } from './pages/admin/content/SettingsPage';
import { UsersPage } from './pages/admin/UsersPage';
import { ChangePasswordPage } from './pages/auth/ChangePasswordPage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { AccountPage } from './pages/account/AccountPage';
import { AcceptInvitePage } from './pages/auth/AcceptInvitePage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { ConsultationPage } from './pages/ConsultationPage';
import { InquiriesPage } from './pages/admin/inquiries/InquiriesPage';
import { InquiryDetailPage } from './pages/admin/inquiries/InquiryDetailPage';
import { AvailabilityPage } from './pages/admin/meetings/AvailabilityPage';
import { MeetingsPage } from './pages/admin/meetings/MeetingsPage';
import { PortalMeetingsPage } from './pages/portal/PortalMeetingsPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ApplicationDetailPage } from './pages/admin/applications/ApplicationDetailPage';
import { ApplicationsPage } from './pages/admin/applications/ApplicationsPage';
import { StudentDetailPage } from './pages/admin/students/StudentDetailPage';
import { StudentsPage } from './pages/admin/students/StudentsPage';
import { NewApplicationPage } from './pages/portal/NewApplicationPage';
import { PortalApplicationPage } from './pages/portal/PortalApplicationPage';
import { PortalDocumentsPage } from './pages/portal/PortalDocumentsPage';
import { PortalLayout } from './pages/portal/PortalLayout';
import { PortalPage } from './pages/portal/PortalPage';
import { PortalProfilePage } from './pages/portal/PortalProfilePage';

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
// صفحات الروابط البريدية: التوكن في الجزء # (انظر auth/hashToken.ts)
const forgotRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/forgot-password',
  component: () => <ForgotPasswordPage kind="student" />,
});
const staffForgotRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/forgot-password',
  component: () => <ForgotPasswordPage kind="staff" />,
});
const resetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reset-password',
  component: ResetPasswordPage,
});
const verifyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/verify-email',
  component: VerifyEmailPage,
});
const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invite',
  component: AcceptInvitePage,
});
const privacyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/privacy',
  component: PrivacyPage,
});
// النموذج العام للاستفسار وحجز الاستشارة (يُدمج في الموقع العام في المرحلة 7)
const consultationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/consultation',
  component: ConsultationPage,
});
const passwordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/account/password',
  component: ChangePasswordPage,
});
// بوابة الطالب: الحارس في PortalLayout، والعزل الفعلي على الخادم (RLS)
const portalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/portal',
  component: PortalLayout,
});
const portalIndexRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '/',
  component: PortalPage,
});
const portalProfileRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '/profile',
  component: PortalProfilePage,
});
const portalDocumentsRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '/documents',
  component: PortalDocumentsPage,
});
const portalMeetingsRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '/meetings',
  component: PortalMeetingsPage,
});
const portalAccountRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '/account',
  component: AccountPage,
});
const portalNewApplicationRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '/applications/new',
  component: NewApplicationPage,
});
const portalApplicationRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '/applications/$id',
  component: function PortalApplication() {
    const { id } = portalApplicationRoute.useParams();
    return <PortalApplicationPage key={id} id={id} />;
  },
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
// متاحة لكل موظف (ولمدير النظام قبل تفعيل التحقق الثنائي)
const adminSecurityRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/security',
  component: AccountPage,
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

const adminUniversitiesRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/universities',
  component: () => (
    <RequireAuth kind="staff" permission="universities.read">
      <UniversitiesPage />
    </RequireAuth>
  ),
});
const adminUniversityRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/universities/$id',
  component: function AdminUniversity() {
    const { id } = adminUniversityRoute.useParams();
    return (
      <RequireAuth kind="staff" permission="universities.read">
        <UniversityDetailPage key={id} id={id} />
      </RequireAuth>
    );
  },
});
const adminCountriesRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/countries',
  component: () => (
    <RequireAuth kind="staff" permission="universities.read">
      <CountriesPage />
    </RequireAuth>
  ),
});

const adminApplicationsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/applications',
  component: () => (
    <RequireAuth kind="staff" permission="applications.read">
      <ApplicationsPage />
    </RequireAuth>
  ),
});
const adminApplicationRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/applications/$id',
  component: function AdminApplication() {
    const { id } = adminApplicationRoute.useParams();
    return (
      <RequireAuth kind="staff" permission="applications.read">
        <ApplicationDetailPage key={id} id={id} />
      </RequireAuth>
    );
  },
});
const adminStudentsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/students',
  component: () => (
    <RequireAuth kind="staff" permission="students.read">
      <StudentsPage />
    </RequireAuth>
  ),
});
const adminStudentRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/students/$id',
  component: function AdminStudent() {
    const { id } = adminStudentRoute.useParams();
    return (
      <RequireAuth kind="staff" permission="students.read">
        <StudentDetailPage key={id} id={id} />
      </RequireAuth>
    );
  },
});

const adminInquiriesRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/inquiries',
  component: () => (
    <RequireAuth kind="staff" permission="inquiries.read">
      <InquiriesPage />
    </RequireAuth>
  ),
});
const adminInquiryRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/inquiries/$id',
  component: function AdminInquiry() {
    const { id } = adminInquiryRoute.useParams();
    return (
      <RequireAuth kind="staff" permission="inquiries.read">
        <InquiryDetailPage key={id} id={id} />
      </RequireAuth>
    );
  },
});
const adminMeetingsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/meetings',
  component: () => (
    <RequireAuth kind="staff" permission="meetings.manage">
      <MeetingsPage />
    </RequireAuth>
  ),
});
const adminAvailabilityRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/meetings/availability',
  component: () => (
    <RequireAuth kind="staff" permission="meetings.manage">
      <AvailabilityPage />
    </RequireAuth>
  ),
});

// المحتوى والوسائط والإعدادات (المرحلة 6)
const adminPagesRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/pages',
  component: () => (
    <RequireAuth kind="staff" permission="content.manage">
      <PostsPage key="page" kind="page" />
    </RequireAuth>
  ),
});
const adminPageRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/pages/$id',
  component: function AdminPage() {
    const { id } = adminPageRoute.useParams();
    return (
      <RequireAuth kind="staff" permission="content.manage">
        <PostEditorPage key={id} kind="page" id={id} />
      </RequireAuth>
    );
  },
});
const adminArticlesRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/articles',
  component: () => (
    <RequireAuth kind="staff" permission="content.manage">
      <PostsPage key="article" kind="article" />
    </RequireAuth>
  ),
});
const adminArticleRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/articles/$id',
  component: function AdminArticle() {
    const { id } = adminArticleRoute.useParams();
    return (
      <RequireAuth kind="staff" permission="content.manage">
        <PostEditorPage key={id} kind="article" id={id} />
      </RequireAuth>
    );
  },
});
const adminBlocksRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/blocks',
  component: () => (
    <RequireAuth kind="staff" permission="content.manage">
      <BlocksPage />
    </RequireAuth>
  ),
});
const adminMediaRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/media',
  component: () => (
    <RequireAuth kind="staff" permission={MEDIA_PERMISSIONS}>
      <MediaPage />
    </RequireAuth>
  ),
});
const adminSettingsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/settings',
  component: () => (
    <RequireAuth kind="staff" permission="settings.manage">
      <SettingsPage />
    </RequireAuth>
  ),
});

const routeTree = rootRoute.addChildren([
  homeRoute,
  studentLoginRoute,
  registerRoute,
  forgotRoute,
  staffForgotRoute,
  resetRoute,
  verifyRoute,
  inviteRoute,
  privacyRoute,
  consultationRoute,
  passwordRoute,
  portalRoute.addChildren([
    portalIndexRoute,
    portalProfileRoute,
    portalDocumentsRoute,
    portalMeetingsRoute,
    portalAccountRoute,
    portalNewApplicationRoute,
    portalApplicationRoute,
  ]),
  staffLoginRoute,
  adminRoute.addChildren([
    adminIndexRoute,
    adminSecurityRoute,
    adminUsersRoute,
    adminRolesRoute,
    adminAuditRoute,
    adminUniversitiesRoute,
    adminUniversityRoute,
    adminCountriesRoute,
    adminApplicationsRoute,
    adminApplicationRoute,
    adminStudentsRoute,
    adminStudentRoute,
    adminInquiriesRoute,
    adminInquiryRoute,
    adminMeetingsRoute,
    adminAvailabilityRoute,
    adminPagesRoute,
    adminPageRoute,
    adminArticlesRoute,
    adminArticleRoute,
    adminBlocksRoute,
    adminMediaRoute,
    adminSettingsRoute,
  ]),
]);

export const createAppRouter = (history?: RouterHistory) => createRouter({ routeTree, history });

export const router = createAppRouter();

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
