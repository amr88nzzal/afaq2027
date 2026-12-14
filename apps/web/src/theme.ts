import { createTheme, Pagination, TableScrollContainer } from '@mantine/core';
import { i18n } from './i18n';

export const theme = createTheme({
  fontFamily: '"Noto Sans Arabic Variable", system-ui, -apple-system, "Segoe UI", sans-serif',
  primaryColor: 'teal',
  // نص أبيض/أسود تلقائي على الألوان المملوءة بأعلى تباين
  autoContrast: true,
  luminanceThreshold: 0.179,
  // تدرّج teal أغمق من الدرجة 6: أبيض على الدرجة 6 بتباين ≥ 5:1
  colors: {
    teal: [
      '#e6fcf5',
      '#c3fae8',
      '#96f2d7',
      '#63e6be',
      '#38d9a9',
      '#12b886',
      '#087f5b',
      '#066f51',
      '#056046',
      '#04503a',
    ],
  },
  components: {
    // أزرار السابق/التالي أيقونات فقط: تسمية مقروءة لقارئ الشاشة في كل جداول الإدارة (axe button-name)
    Pagination: Pagination.extend({
      defaultProps: {
        getControlProps: (control) => ({ 'aria-label': i18n.t(`site.pagination.${control}`) }),
        getItemProps: (page) => ({ 'aria-label': i18n.t('site.pagination.page', { page }) }),
      },
    }),
    // الجدول العريض يُمرَّر أفقياً على الجوال: يلزم أن يصله مستخدم لوحة المفاتيح (axe scrollable-region-focusable)
    TableScrollContainer: TableScrollContainer.extend({
      defaultProps: { scrollAreaProps: { viewportProps: { tabIndex: 0 } } },
    }),
  },
});
