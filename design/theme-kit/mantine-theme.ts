/**
 * ثيم آفاق لـ Mantine 7+ (مطابق لـ apps/web/src/theme.ts في afaq2027).
 * الاستعمال: <MantineProvider theme={afaqTheme} defaultColorScheme="auto"> مع <DirectionProvider> للعربية.
 * الأخضر باسم teal ليبقى primaryColor؛ الذهبي باسم gold (color="gold.4" لزر الدعوة).
 */
import { createTheme, type MantineColorsTuple } from '@mantine/core';

export const afaqGreen: MantineColorsTuple = [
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
];

export const afaqGold: MantineColorsTuple = [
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
];

export const afaqTheme = createTheme({
  fontFamily: '"Noto Sans Arabic Variable", system-ui, -apple-system, "Segoe UI", sans-serif',
  headings: { fontFamily: '"El Messiri", "Noto Sans Arabic Variable", system-ui, sans-serif' },
  primaryColor: 'teal',
  primaryShade: { light: 6, dark: 8 },
  autoContrast: true,
  luminanceThreshold: 0.179,
  colors: { teal: afaqGreen, gold: afaqGold },
});
