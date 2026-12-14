import { Center, Loader } from '@mantine/core';
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  notFound,
  type RouterHistory,
} from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  costsSearchSchema,
  directorySearchSchema,
  programSearchSchema,
  shortlistSearchSchema,
} from '@afaq/shared';
import { ConsultationPage } from './pages/ConsultationPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { ArticlesPage } from './site/ArticlesPage';
import { DestinationPage } from './site/DestinationPage';
import { HomePage } from './site/HomePage';
import { LangLayout } from './site/LangLayout';
import { PostPage } from './site/PostPage';
import { ProgramPage } from './site/programs/ProgramPage';
import { ProgramsPage } from './site/programs/ProgramsPage';
import { ShortlistPage } from './site/programs/ShortlistPage';
import { CostsPage } from './site/programs/CostsPage';
import { MatchPage } from './site/programs/MatchPage';
import { UniversitiesPage } from './site/UniversitiesPage';
import { UniversityPage } from './site/UniversityPage';
import { RequireAuth } from './auth/RequireAuth';
import { AppLayout } from './layout/AppLayout';
import { MEDIA_PERMISSIONS } from './pages/admin/permissions';
import { NotFoundPage } from './pages/NotFoundPage';

// الإدارة والبوابة وصفحات الحساب تُحمَّل كسولاً: زائر الموقع العام لا ينزّل شيفرتها
const AdminHomePage = lazyRouteComponent(
  () => import('./pages/admin/AdminHomePage'),
  'AdminHomePage',
);
const AdminLayout = lazyRouteComponent(() => import('./pages/admin/AdminLayout'), 'AdminLayout');
const AuditPage = lazyRouteComponent(() => import('./pages/admin/AuditPage'), 'AuditPage');
const ReportsPage = lazyRouteComponent(() => import('./pages/admin/ReportsPage'), 'ReportsPage');
const CountriesPage = lazyRouteComponent(
  () => import('./pages/admin/catalog/CountriesPage'),
  'CountriesPage',
);
const AdminUniversitiesPage = lazyRouteComponent(
  () => import('./pages/admin/catalog/UniversitiesPage'),
  'UniversitiesPage',
);
const UniversityDetailPage = lazyRouteComponent(
  () => import('./pages/admin/catalog/UniversityDetailPage'),
  'UniversityDetailPage',
);
const RolesPage = lazyRouteComponent(() => import('./pages/admin/RolesPage'), 'RolesPage');
const BlocksPage = lazyRouteComponent(
  () => import('./pages/admin/content/BlocksPage'),
  'BlocksPage',
);
const MediaPage = lazyRouteComponent(() => import('./pages/admin/content/MediaPage'), 'MediaPage');
const PostEditorPage = lazyRouteComponent(
  () => import('./pages/admin/content/PostEditorPage'),
  'PostEditorPage',
);
const PostsPage = lazyRouteComponent(() => import('./pages/admin/content/PostsPage'), 'PostsPage');
const SettingsPage = lazyRouteComponent(
  () => import('./pages/admin/content/SettingsPage'),
  'SettingsPage',
);
const UsersPage = lazyRouteComponent(() => import('./pages/admin/UsersPage'), 'UsersPage');
const ChangePasswordPage = lazyRouteComponent(
  () => import('./pages/auth/ChangePasswordPage'),
  'ChangePasswordPage',
);
const LoginPage = lazyRouteComponent(() => import('./pages/auth/LoginPage'), 'LoginPage');
const RegisterPage = lazyRouteComponent(() => import('./pages/auth/RegisterPage'), 'RegisterPage');
const AccountPage = lazyRouteComponent(() => import('./pages/account/AccountPage'), 'AccountPage');
const AcceptInvitePage = lazyRouteComponent(
  () => import('./pages/auth/AcceptInvitePage'),
  'AcceptInvitePage',
);
const ForgotPasswordPage = lazyRouteComponent(
  () => import('./pages/auth/ForgotPasswordPage'),
  'ForgotPasswordPage',
);
const ResetPasswordPage = lazyRouteComponent(
  () => import('./pages/auth/ResetPasswordPage'),
  'ResetPasswordPage',
);
const UnsubscribePage = lazyRouteComponent(
  () => import('./pages/auth/UnsubscribePage'),
  'UnsubscribePage',
);
const VerifyEmailPage = lazyRouteComponent(
  () => import('./pages/auth/VerifyEmailPage'),
  'VerifyEmailPage',
);
const InquiriesPage = lazyRouteComponent(
  () => import('./pages/admin/inquiries/InquiriesPage'),
  'InquiriesPage',
);
const InquiryDetailPage = lazyRouteComponent(
  () => import('./pages/admin/inquiries/InquiryDetailPage'),
  'InquiryDetailPage',
);
const AvailabilityPage = lazyRouteComponent(
  () => import('./pages/admin/meetings/AvailabilityPage'),
  'AvailabilityPage',
);
const MeetingsPage = lazyRouteComponent(
  () => import('./pages/admin/meetings/MeetingsPage'),
  'MeetingsPage',
);
const PortalMeetingsPage = lazyRouteComponent(
  () => import('./pages/portal/PortalMeetingsPage'),
  'PortalMeetingsPage',
);
const ApplicationDetailPage = lazyRouteComponent(
  () => import('./pages/admin/applications/ApplicationDetailPage'),
  'ApplicationDetailPage',
);
const ApplicationsPage = lazyRouteComponent(
  () => import('./pages/admin/applications/ApplicationsPage'),
  'ApplicationsPage',
);
const StudentDetailPage = lazyRouteComponent(
  () => import('./pages/admin/students/StudentDetailPage'),
  'StudentDetailPage',
);
const StudentsPage = lazyRouteComponent(
  () => import('./pages/admin/students/StudentsPage'),
  'StudentsPage',
);
const NewApplicationPage = lazyRouteComponent(
  () => import('./pages/portal/NewApplicationPage'),
  'NewApplicationPage',
);
const PortalApplicationPage = lazyRouteComponent(
  () => import('./pages/portal/PortalApplicationPage'),
  'PortalApplicationPage',
);
const PortalDocumentsPage = lazyRouteComponent(
  () => import('./pages/portal/PortalDocumentsPage'),
  'PortalDocumentsPage',
);
const PortalLayout = lazyRouteComponent(
  () => import('./pages/portal/PortalLayout'),
  'PortalLayout',
);
const PortalPage = lazyRouteComponent(() => import('./pages/portal/PortalPage'), 'PortalPage');
const PortalProfilePage = lazyRouteComponent(
  () => import('./pages/portal/PortalProfilePage'),
  'PortalProfilePage',
);

const redirectSearch = z.object({ redirect: z.string().optional() });

const PageLoader = () => {
  const { t } = useTranslation();
  return (
    <Center py="xl">
      <Loader aria-label={t('auth.loading')} />
    </Center>
  );
};

const rootRoute = createRootRoute({ component: AppLayout, notFoundComponent: NotFoundPage });

// ───────────── الموقع العام (المرحلة 7) ─────────────
// العربية بلا بادئة والإنجليزية تحت /en؛ أي بادئة أخرى «غير موجودة». الخريطة نفسها في
// packages/shared/src/site.ts يستعملها الخادم للوسوم وsitemap.
const langRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/{-$lang}',
  beforeLoad: ({ params }) => {
    if (params.lang !== undefined && params.lang !== 'en') throw notFound();
  },
  component: function SiteLayout() {
    const { lang } = langRoute.useParams();
    return <LangLayout lang={lang === 'en' ? 'en' : undefined} />;
  },
  notFoundComponent: NotFoundPage,
});
const homeRoute = createRoute({ getParentRoute: () => langRoute, path: '/', component: HomePage });
const universitiesRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/universities',
  validateSearch: directorySearchSchema,
  component: function Directory() {
    return <UniversitiesPage search={universitiesRoute.useSearch()} />;
  },
});
const universityRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/universities/$slug',
  component: function University() {
    const { slug } = universityRoute.useParams();
    return <UniversityPage key={slug} slug={slug} />;
  },
});
const programsRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/programs',
  validateSearch: programSearchSchema,
  component: function Programs() {
    return <ProgramsPage search={programsRoute.useSearch()} />;
  },
});
const programRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/universities/$slug/programs/$program',
  component: function Program() {
    const { slug, program } = programRoute.useParams();
    return <ProgramPage key={`${slug}/${program}`} university={slug} slug={program} />;
  },
});
const shortlistRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/shortlist',
  validateSearch: shortlistSearchSchema,
  component: function Shortlist() {
    return <ShortlistPage ids={shortlistRoute.useSearch().ids} />;
  },
});
const matchRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/match',
  component: MatchPage,
});
const costsRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/costs',
  validateSearch: costsSearchSchema,
  component: function Costs() {
    const { program } = costsRoute.useSearch();
    return <CostsPage key={program ?? 'manual'} programId={program} />;
  },
});
const destinationRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/destinations/$code',
  component: function Destination() {
    const { code } = destinationRoute.useParams();
    return <DestinationPage key={code} code={code} />;
  },
});
const articlesRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/articles',
  validateSearch: z.object({
    page: z.coerce.number().int().min(1).max(500).optional().catch(undefined),
  }),
  component: function Articles() {
    return <ArticlesPage page={articlesRoute.useSearch().page} />;
  },
});
const articleRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/articles/$slug',
  component: function Article() {
    const { slug } = articleRoute.useParams();
    return <PostPage key={slug} kind="article" slug={slug} />;
  },
});
const contentPageRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/pages/$slug',
  component: function ContentPage() {
    const { slug } = contentPageRoute.useParams();
    return <PostPage key={slug} kind="page" slug={slug} />;
  },
});
const privacyRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/privacy',
  component: PrivacyPage,
});
const consultationRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/consultation',
  component: ConsultationPage,
});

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
  validateSearch: redirectSearch,
  component: function Register() {
    const { redirect } = registerRoute.useSearch();
    return <RegisterPage redirect={redirect} />;
  },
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
// إيقاف رسائل المتابعة من رابط البريد (الرمز في الجزء #)
const unsubscribeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/unsubscribe',
  component: UnsubscribePage,
});
const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invite',
  component: AcceptInvitePage,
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
// من زر «قدّم الآن» في صفحة الجامعة: التخصص محدد مسبقاً
const portalNewApplicationRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '/applications/new',
  validateSearch: z.object({
    program: z.string().uuid().optional().catch(undefined),
    university: z.string().max(120).optional().catch(undefined),
  }),
  component: function NewApplication() {
    const { program, university } = portalNewApplicationRoute.useSearch();
    return <NewApplicationPage programId={program} universitySlug={university} />;
  },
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
const adminReportsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/reports',
  component: () => (
    <RequireAuth kind="staff" permission="reports.read">
      <ReportsPage />
    </RequireAuth>
  ),
});

const adminUniversitiesRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/universities',
  component: () => (
    <RequireAuth kind="staff" permission="universities.read">
      <AdminUniversitiesPage />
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
  langRoute.addChildren([
    homeRoute,
    universitiesRoute,
    universityRoute,
    programsRoute,
    programRoute,
    shortlistRoute,
    matchRoute,
    costsRoute,
    destinationRoute,
    articlesRoute,
    articleRoute,
    contentPageRoute,
    privacyRoute,
    consultationRoute,
  ]),
  studentLoginRoute,
  registerRoute,
  forgotRoute,
  staffForgotRoute,
  resetRoute,
  verifyRoute,
  inviteRoute,
  unsubscribeRoute,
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
    adminReportsRoute,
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

export const createAppRouter = (history?: RouterHistory) =>
  createRouter({
    routeTree,
    history,
    // يلف كل مسار بـ Suspense أثناء تنزيل الصفحات الكسولة
    defaultPendingComponent: PageLoader,
    scrollRestoration: true,
  });

export const router = createAppRouter();

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
