import { Badge, Button, Checkbox, Group, Paper, Stack, Text, Textarea } from '@mantine/core';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ApplicationMessage } from '@afaq/shared';
import { api } from '../../api/client';
import { errorText } from '../../auth/errors';
import { notify } from '../../ui/notify';
import { dateTimeText } from './format';

type Props = {
  messages: ApplicationMessage[];
  /** مسار الإرسال POST */
  postPath: string;
  /** الموظف يرى خيار الملاحظة الداخلية */
  allowInternal?: boolean;
  /** معطّل للقراءة فقط (بلا صلاحية إدارة) */
  readOnly?: boolean;
  onSent: () => void;
};

export const MessagesPanel = ({ messages, postPath, allowInternal, readOnly, onSent }: Props) => {
  const { t, i18n } = useTranslation();
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const send = useMutation({
    mutationFn: () => api.post(postPath, { body, internal }),
    onSuccess: () => {
      setBody('');
      setInternal(false);
      notify({ color: 'teal', message: t('applications.sent') });
      onSent();
    },
    onError: (err) => notify({ color: 'red', message: errorText(t, err, 'admin.errors') }),
  });

  return (
    <Stack>
      {messages.length === 0 && <Text c="dimmed">{t('applications.noMessages')}</Text>}
      <Stack
        gap="xs"
        component="ol"
        style={{ listStyle: 'none', paddingInlineStart: 0, margin: 0 }}
      >
        {messages.map((m) => (
          <Paper
            key={m.id}
            component="li"
            withBorder
            p="sm"
            bg={m.internal ? 'var(--mantine-color-yellow-light)' : undefined}
            style={{
              marginInlineStart: m.authorKind === 'staff' ? 0 : 'var(--mantine-spacing-xl)',
              marginInlineEnd: m.authorKind === 'staff' ? 'var(--mantine-spacing-xl)' : 0,
            }}
          >
            <Group justify="space-between" gap="xs" mb={4}>
              <Group gap="xs">
                <Text fw={600} size="sm">
                  {m.authorName}
                </Text>
                {m.internal && (
                  <Badge size="xs" color="yellow" variant="filled">
                    {t('applications.internalBadge')}
                  </Badge>
                )}
              </Group>
              <Text size="xs" c="dimmed">
                {dateTimeText(i18n.language, m.createdAt)}
              </Text>
            </Group>
            <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
              {m.body}
            </Text>
          </Paper>
        ))}
      </Stack>
      {!readOnly && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim()) send.mutate();
          }}
        >
          <Stack gap="xs">
            <Textarea
              label={t('applications.message')}
              value={body}
              onChange={(e) => setBody(e.currentTarget.value)}
              autosize
              minRows={2}
              maxLength={5000}
            />
            <Group justify="space-between">
              {allowInternal ? (
                <Checkbox
                  label={t('applications.internal')}
                  checked={internal}
                  onChange={(e) => setInternal(e.currentTarget.checked)}
                />
              ) : (
                <span />
              )}
              <Button type="submit" loading={send.isPending} disabled={!body.trim()}>
                {t('applications.send')}
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </Stack>
  );
};
