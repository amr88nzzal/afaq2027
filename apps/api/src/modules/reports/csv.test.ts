import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './csv.js';

describe('CSV', () => {
  it('يحيط كل خلية بعلامتي تنصيص ويضاعف الداخلية', () => {
    expect(csvCell('a"b,c')).toBe('"a""b,c"');
    expect(csvCell(null)).toBe('""');
    expect(csvCell(12)).toBe('"12"');
    expect(csvCell('سطر\nثانٍ')).toBe('"سطر\nثانٍ"');
  });

  it('يعطّل الصيغ في بداية الخلية (CSV injection)', () => {
    for (const v of ['=1+1', '+1', '-2', '@SUM(A1)', '\tx', '\rx']) {
      expect(csvCell(v).startsWith(`"'`)).toBe(true);
    }
    expect(csvCell('a=1')).toBe('"a=1"');
  });

  it('يبدأ الملف بـ BOM وينهي الأسطر بـ CRLF', () => {
    expect(toCsv(['x', 'y'], [[1, 'ب']])).toBe('﻿"x","y"\r\n"1","ب"\r\n');
  });
});
