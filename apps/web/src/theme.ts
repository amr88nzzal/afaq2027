import { createTheme, Pagination, TableScrollContainer } from '@mantine/core';
import { i18n } from './i18n';

export const theme = createTheme({
  fontFamily: '"Noto Sans Arabic Variable", system-ui, -apple-system, "Segoe UI", sans-serif',
  primaryColor: 'teal',
  // نص أبيض/أسود تلقائي على الألوان المملوءة بأعلى تباين
  autoContrast: true,
  luminanceThreshold: 0.179,
  // لوحة «أخضر زجاجي + ذهبي هادئ + كريمي» (مستوحاة من مرجع المستخدم، بأسلوب الزخرفة الإسلامية).
  // الاسم يبقى teal ليبقى primaryColor كما هو في كل الشاشات؛ أبيض على الدرجة 6 بتباين 5.2:1 وعلى 8 بتباين 8:1.
  colors: {
    teal: [
      '#edf7f2',
      '#d3ebdf',
      '#a8d6c0',
      '#7cc0a0',
      '#54a983',
      '#38916b',
      '#267a57',
      '#1f6a4c',
      '#1d5b45',
      '#164a37',
    ],
    // ذهبي الأزرار والزخرفة: نص داكن تلقائياً عليه (autoContrast)، والدرجة 0 «كريمي» لنصوص البطل
    gold: [
      '#fbf6ea',
      '#f4ebd3',
      '#ecdcb0',
      '#e5cd93',
      '#dfbe79',
      '#d2aa58',
      '#b48d3a',
      '#93722d',
      '#735823',
      '#55411a',
    ],
    // أخضر واتساب (#25d366 في الدرجة 5) ليُعرف الزر من لونه؛ النص والأيقونة عليه داكنان تلقائياً
    // (autoContrast) بتباين 10.6:1، فالأبيض عليه 2:1 فقط
    whatsapp: [
      '#e6fbef',
      '#c3f4d8',
      '#95ebba',
      '#62e199',
      '#3ad97d',
      '#25d366',
      '#1fb457',
      '#19934a',
      '#13733a',
      '#0d532a',
    ],
    // الوضع الداكن أخضر مائل بدل الرمادي (حزمة الثيم 2.0): 0 النص، 2 الخافت، 4 الحدود،
    // 6 الأسطح والحقول، 7 الخلفية. تباين النص على الخلفية 12:1 والخافت 7.6:1
    dark: [
      '#d4dcd8',
      '#b9c5bf',
      '#a3b1aa',
      '#71827a',
      '#3a4b44',
      '#2b3b34',
      '#16251f',
      '#10201a',
      '#0b1813',
      '#07110d',
    ],
  },
  primaryShade: { light: 6, dark: 8 },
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
