import { Button, Code, CopyButton, Group, Modal, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';

export const TempPasswordModal = ({
  value,
  onClose,
}: {
  value: string | null;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <Modal opened={!!value} onClose={onClose} title={t('admin.users.tempTitle')} centered>
      <Stack>
        <Text size="sm">{t('admin.users.tempBody')}</Text>
        <Group justify="space-between">
          <Code fz="lg" dir="ltr">
            {value}
          </Code>
          <CopyButton value={value ?? ''}>
            {({ copied, copy }) => (
              <Button variant="light" onClick={copy}>
                {copied ? t('admin.users.copied') : t('admin.users.copy')}
              </Button>
            )}
          </CopyButton>
        </Group>
      </Stack>
    </Modal>
  );
};
