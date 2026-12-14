import { describe, expect, it } from 'vitest';
import { alternatePath, clipText, fullTitle, parsePublicPath, publicPath } from './site';

describe('خريطة الموقع العام', () => {
  it('يحلل المسارات بلغتيها', () => {
    expect(parsePublicPath('/')).toEqual({ lang: 'ar', route: { name: 'home' } });
    expect(parsePublicPath('/en')).toEqual({ lang: 'en', route: { name: 'home' } });
    expect(parsePublicPath('/en/universities/leeds?x=1')).toEqual({
      lang: 'en',
      route: { name: 'university', slug: 'leeds' },
    });
    expect(parsePublicPath('/destinations/gb')?.route).toEqual({ name: 'destination', code: 'gb' });
    expect(parsePublicPath('/pages/about-us')?.route).toEqual({ name: 'page', slug: 'about-us' });
  });

  it('يرفض غير العام والمعرّفات الغريبة', () => {
    for (const p of [
      '/admin',
      '/portal/x',
      '/login',
      '/universities/Bad_Slug',
      '/destinations/gbr',
      '/en/x/y/z',
      '/english',
    ]) {
      expect(parsePublicPath(p)).toBeNull();
    }
  });

  it('يبني المسار ويقلب اللغة', () => {
    expect(publicPath({ name: 'home' }, 'ar')).toBe('/');
    expect(publicPath({ name: 'home' }, 'en')).toBe('/en');
    expect(publicPath({ name: 'destination', code: 'GB' }, 'en')).toBe('/en/destinations/gb');
    expect(alternatePath('/articles/hello', 'en')).toBe('/en/articles/hello');
    expect(alternatePath('/en/articles/hello', 'ar')).toBe('/articles/hello');
    expect(alternatePath('/admin', 'en')).toBeNull();
  });

  it('العنوان والوصف', () => {
    expect(fullTitle('المقالات', 'آفاق')).toBe('المقالات | آفاق');
    expect(fullTitle('آفاق: الرئيسية', 'آفاق')).toBe('آفاق: الرئيسية');
    const long = 'كلمة '.repeat(60);
    const clipped = clipText(long);
    expect(clipped.length).toBeLessThanOrEqual(160);
    expect(clipped.endsWith('…')).toBe(true);
    expect(clipText('**نص** _مائل_ [رابط](https://x)')).toBe('نص مائل رابط');
  });
});

describe('رابط واتساب', () => {
  it('أرقام فقط بالمفتاح الدولي ونص مرمَّز', async () => {
    const { whatsappLink } = await import('./content');
    expect(whatsappLink('+966 50 876 5432')).toBe('https://wa.me/966508765432');
    expect(whatsappLink('00 44 (20) 1234-5678', 'مرحباً & أهلاً')).toBe(
      `https://wa.me/442012345678?text=${encodeURIComponent('مرحباً & أهلاً')}`,
    );
    expect(whatsappLink('+447700900000', '  ')).toBe('https://wa.me/447700900000');
  });

  it('يرفض الفارغ والرقم المحلي والقصير', async () => {
    const { whatsappLink } = await import('./content');
    for (const p of [null, undefined, '', '050 876 5432', '+1234', '+1234567890123456']) {
      expect(whatsappLink(p), String(p)).toBeNull();
    }
  });
});
