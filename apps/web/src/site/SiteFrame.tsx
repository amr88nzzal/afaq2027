import type { ReactNode } from 'react';
import { SiteFooter } from './SiteFooter';

/**
 * إطار الموقع العام لصفحات خارج /{-$lang} (الدخول والتسجيل و«غير موجودة»): ألوان الموقع وخطه
 * وتذييله، والتذييل في أسفل الشاشة حتى مع نموذج قصير.
 */
export const SiteFrame = ({ children }: { children: ReactNode }) => (
  <div className="site site-frame">
    <div className="site-frame-body">{children}</div>
    <SiteFooter />
  </div>
);
