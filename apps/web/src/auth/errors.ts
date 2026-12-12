import type { TFunction } from 'i18next';
import { ApiError } from '../api/client';

/** رسالة مترجمة لخطأ الخادم: من مجموعة المفاتيح المعطاة وإلا رسالة عامة */
export const errorText = (t: TFunction, err: unknown, group = 'auth.errors'): string => {
  if (err instanceof ApiError) {
    for (const g of [group, 'admin.errors', 'auth.errors']) {
      const key = `${g}.${err.code}`;
      const text = t(key);
      if (text !== key) return text;
    }
  }
  return t('auth.errors.generic');
};
