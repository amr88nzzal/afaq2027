import { describe, expect, it } from 'vitest';
import {
  cleanFileName,
  contentDisposition,
  decryptBytes,
  encryptBytes,
  parseFileKeys,
  sniffDocumentType,
  validateDocument,
} from './files.js';

const key = Buffer.alloc(32, 3);

describe('تشفير المستندات', () => {
  it('يفك ما شفّره، ويرفض مفتاحاً أو مساراً مختلفاً', () => {
    const data = Buffer.from('%PDF-1.7 secret');
    const enc = encryptBytes(key, data, 'a/b');
    expect(enc.includes(data)).toBe(false);
    expect(decryptBytes(key, enc, 'a/b').equals(data)).toBe(true);
    expect(() => decryptBytes(key, enc, 'a/c')).toThrow();
    expect(() => decryptBytes(Buffer.alloc(32, 4), enc, 'a/b')).toThrow();
  });

  it('يقرأ مواصفة المفاتيح والأول هو الحالي', () => {
    const b64 = key.toString('base64');
    const { current, keys } = parseFileKeys(`k2:${b64}, k1:${b64}`);
    expect(current).toBe('k2');
    expect([...keys.keys()]).toEqual(['k2', 'k1']);
    expect(() => parseFileKeys('k1:short')).toThrow(/32 bytes/);
    expect(() => parseFileKeys('nokey')).toThrow();
  });
});

describe('فحص الملفات', () => {
  it('يحدد النوع من التوقيع لا من الاسم', () => {
    expect(sniffDocumentType(Buffer.from('%PDF-1.4 xxxx'))).toBe('application/pdf');
    expect(sniffDocumentType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]))).toBe('image/jpeg');
    expect(sniffDocumentType(Buffer.from('<svg onload=x>'))).toBeNull();
    expect(() => validateDocument(Buffer.from('GIF89a......'))).toThrow(/غير مسموح/);
  });

  it('ينظّف الاسم ويفرض امتداد النوع الحقيقي', () => {
    expect(cleanFileName(encodeURIComponent('../../etc/passwd.exe'), 'application/pdf')).toBe(
      '.._.._etc_passwd.pdf',
    );
    expect(cleanFileName('%E0%A4%A', 'image/png')).toBe('document.png');
    expect(cleanFileName(undefined, 'image/jpeg')).toBe('document.jpg');
    expect(contentDisposition('جواز "سفر".pdf')).toMatch(
      /^attachment; filename="[^"]+"; filename\*=UTF-8''/,
    );
  });
});
