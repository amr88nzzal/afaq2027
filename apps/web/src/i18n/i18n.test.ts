import { describe, expect, it } from 'vitest';
import { ar } from './ar';
import { en } from './en';

const keys = (o: object, prefix = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );

describe('تغطية الترجمات', () => {
  it('المفاتيح نفسها في العربية والإنجليزية', () => {
    expect(keys(en).sort()).toEqual(keys(ar).sort());
  });

  it('لا قيم فارغة', () => {
    for (const dict of [ar, en]) {
      for (const k of keys(dict)) {
        const v = k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], dict);
        expect(v, k).not.toBe('');
      }
    }
  });
});
