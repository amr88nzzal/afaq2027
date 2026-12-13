import { createContext, useContext } from 'react';

/**
 * حالة درج القائمة الجانبية على الجوال: الرأس (AppLayout) يملك زر التبديل،
 * والقسم الذي يملك القائمة (AdminLayout، يُحمَّل كسولاً) يرسمها داخل AppShell.Navbar.
 */
export type SideNavState = { opened: boolean; close: () => void };

export const SideNavContext = createContext<SideNavState>({ opened: false, close: () => {} });

export const useSideNav = () => useContext(SideNavContext);

/** صفحات الإدارة التي لها قائمة جانبية (لا صفحات الدخول واستعادة كلمة المرور) */
export const hasAdminSideNav = (pathname: string) =>
  (pathname === '/admin' || pathname.startsWith('/admin/')) &&
  !pathname.startsWith('/admin/login') &&
  !pathname.startsWith('/admin/forgot-password');
