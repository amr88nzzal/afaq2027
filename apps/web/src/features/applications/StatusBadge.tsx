import { Badge } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { ApplicationStatus } from '@afaq/shared';
import { STATUS_COLORS } from './format';

export const StatusBadge = ({ status }: { status: ApplicationStatus }) => {
  const { t } = useTranslation();
  return (
    <Badge variant="light" color={STATUS_COLORS[status]} miw="max-content">
      {t(`applications.statuses.${status}`)}
    </Badge>
  );
};
