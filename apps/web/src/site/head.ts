import { useEffect } from 'react';
import { fullTitle } from '@afaq/shared';
import { useBrand } from './lang';

const setDescription = (text: string) => {
  let el = document.head.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (!el) {
    el = document.createElement('meta');
    el.name = 'description';
    document.head.appendChild(el);
  }
  el.content = text;
};

/**
 * عنوان الصفحة ووصفها عند التنقل داخل التطبيق. الزيارة الأولى يصلها الزاحف بالوسوم من الخادم
 * (SSI)، وهذا يُبقي العنوان صحيحاً بعد ذلك. title غائب = اسم الموقع وحده.
 */
export const usePageMeta = (title?: string | null, description?: string | null) => {
  const brand = useBrand();
  useEffect(() => {
    document.title = title ? fullTitle(title, brand) : brand;
    if (description) setDescription(description);
  }, [title, description, brand]);
};
