import { describe, expect, it } from 'vitest';
import {
  countryUpdateSchema,
  programInputSchema,
  programUpdateSchema,
  slugify,
  universityInputSchema,
  universityUpdateSchema,
} from './index';

describe('catalog schemas', () => {
  it('slugify يشتق رابطاً نظيفاً', () => {
    expect(slugify('  University of Leeds ')).toBe('university-of-leeds');
    expect(slugify('King’s College London & Co.')).toBe('king-s-college-london-and-co');
    expect(slugify('Université Côte')).toBe('universite-cote');
    expect(slugify('جامعة')).toBe('');
  });

  it('الجامعة: قيم افتراضية عند الإنشاء ورمز الدولة موحّد', () => {
    const u = universityInputSchema.parse({ countryCode: 'gb', nameAr: 'ليدز', nameEn: 'Leeds' });
    expect(u).toMatchObject({ countryCode: 'GB', isPublished: false, isFeatured: false });
  });

  it('الموقع http(s) فقط، والفارغ مقبول', () => {
    const base = { countryCode: 'GB', nameAr: 'أ', nameEn: 'A' };
    expect(() =>
      universityInputSchema.parse({ ...base, website: 'javascript:alert(1)' }),
    ).toThrow();
    expect(() => universityInputSchema.parse({ ...base, website: 'ftp://x.com' })).toThrow();
    expect(universityInputSchema.parse({ ...base, website: '' }).website).toBe('');
    expect(universityInputSchema.parse({ ...base, website: 'https://leeds.ac.uk' }).website).toBe(
      'https://leeds.ac.uk',
    );
  });

  it('التعديل الجزئي لا يضيف قيماً افتراضية', () => {
    expect(universityUpdateSchema.parse({ nameEn: 'X' })).toEqual({ nameEn: 'X' });
    expect(programUpdateSchema.parse({ isPublished: true })).toEqual({ isPublished: true });
    expect(countryUpdateSchema.parse({ isActive: false })).toEqual({ isActive: false });
    expect(() => universityUpdateSchema.parse({})).toThrow();
  });

  it('الرابط بصيغة صحيحة فقط', () => {
    expect(() => universityUpdateSchema.parse({ slug: 'Bad Slug' })).toThrow();
    expect(() => universityUpdateSchema.parse({ slug: '../x' })).toThrow();
  });

  it('التخصص: الرسوم تحتاج عملة، وIELTS بخطوات نصف درجة', () => {
    const base = { nameAr: 'إدارة', nameEn: 'MBA', level: 'master', field: 'business' };
    expect(programInputSchema.parse(base)).toMatchObject({
      studyMode: 'full_time',
      intakes: [],
      isPublished: false,
    });
    expect(() => programInputSchema.parse({ ...base, tuitionFee: 20000 })).toThrow();
    expect(programInputSchema.parse({ ...base, tuitionFee: 20000, currency: 'GBP' }).currency).toBe(
      'GBP',
    );
    expect(() => programInputSchema.parse({ ...base, ieltsOverall: 6.3 })).toThrow();
    expect(() => programInputSchema.parse({ ...base, intakes: [13] })).toThrow();
    expect(() => programInputSchema.parse({ ...base, level: 'kindergarten' })).toThrow();
  });
});
