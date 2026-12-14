import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { theme } from './theme';

// حزمة الثيم للمشاريع الأخرى (design/theme-kit) نسخة من theme.ts: تفشل هنا إن اختلفتا
const kit = (file: string) =>
  readFileSync(resolve(__dirname, '../../../design/theme-kit', file), 'utf8');
const tokens = JSON.parse(kit('tokens.json')) as {
  color: Record<'green' | 'gold', Record<string, { $value: string }>>;
};
const scale = (name: 'green' | 'gold') =>
  Array.from({ length: 10 }, (_, i) => tokens.color[name][String(i)]!.$value);

describe('حزمة الثيم design/theme-kit', () => {
  it('tokens.json مطابق لألوان theme.ts', () => {
    expect(scale('green')).toEqual(theme.colors?.teal);
    expect(scale('gold')).toEqual(theme.colors?.gold);
  });

  it.each(['tokens.css', 'tailwind.css', 'mantine-theme.ts'])('%s يحمل الدرجات نفسها', (file) => {
    const text = kit(file).toLowerCase();
    for (const hex of [...scale('green'), ...scale('gold')]) expect(text).toContain(hex);
  });
});
