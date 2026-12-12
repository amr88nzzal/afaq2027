import { notifications, type NotificationData } from '@mantine/notifications';
import i18n from 'i18next';

/** إشعار بزر إغلاق مُسمّى (a11y: button-name) بلغة الواجهة الحالية */
export const notify = (data: NotificationData): string =>
  notifications.show({
    ...data,
    closeButtonProps: { 'aria-label': i18n.t('actions.close'), ...data.closeButtonProps },
  });
