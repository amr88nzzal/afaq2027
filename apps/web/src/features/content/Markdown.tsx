import { Typography } from '@mantine/core';
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';

/**
 * عرض نص Markdown بأمان: HTML الخام يُتجاهل (skipHtml)، والروابط غير http(s)/mailto/tel
 * والمسارات النسبية تُحذف. يُستعمل في معاينة الإدارة وفي الموقع العام (المرحلة 7).
 */
const safeUrl = (url: string): string => {
  const out = defaultUrlTransform(url);
  return /^(https?:|mailto:|tel:|\/|#)/i.test(out) ? out : '';
};

export const Markdown = ({ children, dir }: { children: string; dir?: 'rtl' | 'ltr' }) => (
  <Typography dir={dir}>
    <ReactMarkdown skipHtml urlTransform={safeUrl}>
      {children}
    </ReactMarkdown>
  </Typography>
);
