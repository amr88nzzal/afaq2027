import { Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import i18n from 'i18next';

/** نافذة تأكيد موحّدة قبل الإجراءات التي لا تُعكس */
export const confirmAction = (opts: {
  title: string;
  body?: string;
  confirm: string;
  danger?: boolean;
  onConfirm: () => void;
}) =>
  modals.openConfirmModal({
    title: opts.title,
    children: opts.body ? <Text size="sm">{opts.body}</Text> : undefined,
    labels: { confirm: opts.confirm, cancel: i18n.t('portal.cancel') },
    confirmProps: { color: opts.danger ? 'red' : undefined },
    onConfirm: opts.onConfirm,
  });
