import { useEffect } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { parsePublicPath } from '@afaq/shared';
import { useAuth } from '../auth/store';
import { usePublicSite } from '../site/api';
import { isSiteAuthPath } from '../layout/sideNav';

/**
 * قياس الزيارات بـ Umami ذاتي الاستضافة على الخادم نفسه (خلف البوابة على /u/).
 * بلا كوكيز ولا تخزين في المتصفح، ويحترم «عدم التتبع» (DNT). لا يُحمَّل للموظفين ولا في الإدارة،
 * وتُعدّ مشاهدات الموقع العام وصفحات الدخول فقط؛ البوابة ترسل أحداث التحويل وحدها.
 */

/** أحداث التحويل. البيانات المرفقة وصفية فقط (مرحلة، دولة...) ولا تحمل بيانات شخصية أبداً */
export type ConversionEvent =
  | 'program_search'
  | 'shortlist_add'
  | 'compare_view'
  | 'match_submit'
  | 'cost_calculate'
  | 'apply_click'
  | 'consultation_click'
  | 'whatsapp_click'
  | 'register'
  | 'consultation_booked'
  | 'inquiry_sent'
  | 'application_created';

type EventData = Record<string, string | number | boolean>;
type Umami = {
  track: {
    (event: string, data?: EventData): void;
    (props: (p: Record<string, unknown>) => Record<string, unknown>): void;
  };
};
declare global {
  interface Window {
    umami?: Umami;
  }
}

export const SCRIPT_SRC = '/u/script.js';
const SCRIPT_ID = 'afaq-analytics';

const dntOn = () =>
  typeof navigator !== 'undefined' &&
  (navigator.doNotTrack === '1' || (window as { doNotTrack?: string }).doNotTrack === '1');

/** يرسل حدث تحويل إن كان القياس محمّلاً؛ وإلا لا شيء (لا طابور ولا تخزين) */
export const track = (event: ConversionEvent, data?: EventData) => {
  try {
    window.umami?.track(event, data);
  } catch {
    // القياس لا يكسر الموقع أبداً
  }
};

const trackPageview = (url: string) => {
  try {
    window.umami?.track((p) => ({ ...p, url, title: document.title }));
  } catch {
    // تجاهل
  }
};

const loadScript = (websiteId: string, onLoad: () => void) => {
  const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
  if (existing) {
    if (window.umami) onLoad();
    else existing.addEventListener('load', onLoad, { once: true });
    return;
  }
  const s = document.createElement('script');
  s.id = SCRIPT_ID;
  s.src = SCRIPT_SRC;
  s.defer = true;
  s.dataset['websiteId'] = websiteId;
  // التطبيق يرسل المشاهدات بنفسه عند كل انتقال، وللصفحات العامة فقط
  s.dataset['autoTrack'] = 'false';
  s.dataset['doNotTrack'] = 'true';
  s.addEventListener('load', onLoad, { once: true });
  document.head.appendChild(s);
};

/** يُعدّ المسار مشاهدة؟ الصفحات العامة وصفحات الدخول والتسجيل فقط */
export const isTrackedPath = (pathname: string) =>
  parsePublicPath(pathname) !== null || isSiteAuthPath(pathname);

/** يحمّل Umami حين تفعّله الإعدادات، ويرسل مشاهدة لكل انتقال في الصفحات العامة */
export const useAnalytics = () => {
  const analytics = usePublicSite().data?.settings?.analytics;
  const auth = useAuth();
  const isStaff = auth.status === 'authenticated' && auth.user.kind === 'staff';
  const location = useRouterState({ select: (s) => s.location });
  const pathname = location.pathname;
  const href = location.href;
  const websiteId = analytics?.enabled ? analytics.umamiWebsiteId : null;
  const active = !!websiteId && !isStaff && !pathname.startsWith('/admin') && !dntOn();

  useEffect(() => {
    if (!active || !websiteId || !isTrackedPath(pathname)) return;
    // ننتظر قليلاً كي تضع الصفحة عنوانها (usePageMeta) قبل الإرسال
    // صفحات الحساب قد تحمل رموزاً سرية في الرابط (استعادة، دعوة، تأكيد): المسار وحده بلا استعلام
    const url = parsePublicPath(pathname) ? href : pathname;
    const timer = window.setTimeout(() => loadScript(websiteId, () => trackPageview(url)), 300);
    return () => window.clearTimeout(timer);
  }, [active, websiteId, pathname, href]);

  // البوابة: يُحمَّل السكربت بلا مشاهدات كي تصل أحداث التحويل (إنشاء طلب)
  useEffect(() => {
    if (active && websiteId && pathname.startsWith('/portal')) loadScript(websiteId, () => {});
  }, [active, websiteId, pathname]);
};
