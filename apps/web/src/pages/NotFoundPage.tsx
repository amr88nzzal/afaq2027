import { SiteFrame } from '../site/SiteFrame';
import { SiteNotFound } from '../site/NotFound';

/** «غير موجودة» لأي رابط خارج الموقع العام: بشكل الموقع وتذييله كصفحاته */
export const NotFoundPage = () => (
  <SiteFrame>
    <SiteNotFound />
  </SiteFrame>
);
