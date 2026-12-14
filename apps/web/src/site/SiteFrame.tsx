import type { ReactNode } from 'react';
import { SiteFooter } from './SiteFooter';

/**
 * إطار الموقع العام لصفحات خارج /{-$lang} (الدخول والتسجيل و«غير موجودة»): ألوان الموقع وخطه
 * وتذييله، والتذييل في أسفل الشاشة حتى مع نموذج قصير.
 */
export const SiteFrame = ({
  enabled = true,
  children,
}: {
  enabled?: boolean;
  children: ReactNode;
}) => (
  <div className={enabled ? 'site site-frame' : undefined}>
    <div className={enabled ? 'site-frame-body' : undefined}>{children}</div>
    {enabled && <SiteFooter />}
  </div>
);
