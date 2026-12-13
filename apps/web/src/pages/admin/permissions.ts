import type { Permission } from '@afaq/shared';

/** الصلاحيات التي تفتح مكتبة الوسائط (المحتوى، شعارات الجامعات، صورة المشاركة) */
export const MEDIA_PERMISSIONS: Permission[] = [
  'content.manage',
  'universities.manage',
  'settings.manage',
];
