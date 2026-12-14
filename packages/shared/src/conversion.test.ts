import { describe, expect, it } from 'vitest';
import {
  annualLivingOf,
  convert,
  conversionSettingsSchema,
  DEFAULT_FX,
  effectiveFx,
  estimateCosts,
  gradeToPercent,
  isLondon,
  matchInputSchema,
  scoreProgram,
  type MatchCandidate,
} from './conversion';

const rates = DEFAULT_FX.perUsd;
const p = (o: Partial<MatchCandidate> = {}): MatchCandidate => ({
  tuitionFee: 20000,
  currency: 'GBP',
  ieltsOverall: 6.5,
  studyMode: 'full_time',
  field: 'business',
  minGradePercent: 70,
  university: { countryCode: 'GB', cityEn: 'Leeds', worldRanking: 150 },
  ...o,
});

describe('حاسبة التكاليف', () => {
  it('بريطانيا: معيشة لندن وخارجها، 9 أشهر لإثبات المال، ورسم الصحة لكل سنة أو جزء منها', () => {
    const outside = estimateCosts({
      country: 'GB',
      london: false,
      tuitionPerYear: 20000,
      durationMonths: 12,
    });
    expect(outside).toMatchObject({
      currency: 'GBP',
      tuitionTotal: 20000,
      livingMonthly: 1203,
      livingTotal: 14436,
      visaFee: 558,
      healthTotal: 776,
      proofOfFunds: 20000 + 1203 * 9,
    });
    expect(outside.total).toBe(20000 + 14436 + 558 + 776);
    const london = estimateCosts({
      country: 'GB',
      london: true,
      tuitionPerYear: 30000,
      durationMonths: 18,
    });
    expect(london.livingMonthly).toBe(1570);
    expect(london.livingTotal).toBe(1570 * 18);
    expect(london.tuitionTotal).toBe(45000);
    expect(london.healthTotal).toBe(776 * 2);
    expect(london.firstYear).toBe(30000 + 1570 * 12 + 558 + 776);
  });

  it('أستراليا ونيوزيلندا: الرقم السنوي الرسمي، والتأمين الصحي بلا رقم ثابت', () => {
    const au = estimateCosts({
      country: 'AU',
      london: false,
      tuitionPerYear: 40000,
      durationMonths: 24,
    });
    expect(au.livingTotal).toBe(29710 * 2);
    expect(au.healthTotal).toBeNull();
    expect(au.visaFee).toBe(2500);
    expect(au.proofOfFunds).toBe(40000 + 29710);
    const nz = estimateCosts({
      country: 'NZ',
      london: false,
      tuitionPerYear: 35000,
      durationMonths: 6,
    });
    expect(nz.livingTotal).toBe(10000);
    expect(annualLivingOf('NZ', false)).toBe(20000);
  });

  it('الدراسة عن بعد بلا معيشة ولا تأشيرة', () => {
    const r = estimateCosts({
      country: 'GB',
      london: false,
      tuitionPerYear: 9000,
      durationMonths: 12,
      online: true,
    });
    expect(r).toMatchObject({
      livingTotal: 0,
      visaFee: 0,
      healthTotal: 0,
      total: 9000,
      proofOfFunds: 0,
    });
  });

  it('لندن من اسم المدينة', () => {
    expect(isLondon('London')).toBe(true);
    expect(isLondon('Greater London')).toBe(true);
    expect(isLondon('Londonderry')).toBe(false);
    expect(isLondon(null)).toBe(false);
  });
});

describe('أسعار الصرف', () => {
  it('التحويل عبر الدولار، والمعدّل يعلو الافتراضي', () => {
    expect(convert(3.75, 'SAR', 'USD', rates)).toBeCloseTo(1);
    expect(convert(100, 'GBP', 'GBP', rates)).toBe(100);
    const fx = effectiveFx({ fxDate: '2027-02-01', fxRates: { GBP: 0.8 } });
    expect(fx.date).toBe('2027-02-01');
    expect(fx.perUsd.GBP).toBe(0.8);
    expect(fx.perUsd.SAR).toBe(3.75);
    expect(effectiveFx(null).date).toBe(DEFAULT_FX.date);
    expect(effectiveFx({ fxDate: '2027-02-01' }).date).toBe(DEFAULT_FX.date);
  });

  it('الإعدادات ترفض الأسعار السالبة والعملات المجهولة', () => {
    expect(conversionSettingsSchema.safeParse({ fxRates: { GBP: -1 } }).success).toBe(false);
    expect(conversionSettingsSchema.safeParse({ fxRates: { XYZ: 1 } }).success).toBe(false);
    expect(
      conversionSettingsSchema.safeParse({ followUps: false, fxRates: { SAR: 3.76 } }).success,
    ).toBe(true);
  });
});

describe('اقتراح التخصصات', () => {
  it('المعدل بالنسبة: خطي لكل سلّم', () => {
    expect(gradeToPercent(3.6, 'gpa4')).toBe(90);
    expect(gradeToPercent(4, 'gpa5')).toBe(80);
    expect(gradeToPercent(87.5, 'percent')).toBe(87.5);
  });

  it('المطابق في كل شيء = مناسب جداً', () => {
    const r = scoreProgram(
      p(),
      {
        grade: { value: 85, scale: 'percent' },
        ielts: 7,
        budget: { amount: 40000, currency: 'GBP' },
      },
      rates,
    );
    expect(r?.fit).toBe('strong');
    expect(r?.reasons).toMatchObject({ academic: 'strong', english: 'meets', budget: 'within' });
  });

  it('القريب = ممكن بشروط، والبعيد يُستبعد', () => {
    const borderline = scoreProgram(p(), { grade: { value: 66, scale: 'percent' } }, rates);
    expect(borderline?.fit).toBe('stretch');
    expect(scoreProgram(p(), { grade: { value: 60, scale: 'percent' } }, rates)).toBeNull();
    expect(scoreProgram(p(), { ielts: 5.5 }, rates)?.reasons.english).toBe('presessional');
    expect(scoreProgram(p(), { ielts: 5 }, rates)).toBeNull();
    // 34436 جنيهاً: ميزانية 31000 ضمن 15% زيادة، و29000 لا
    expect(
      scoreProgram(p(), { budget: { amount: 31000, currency: 'GBP' } }, rates)?.reasons.budget,
    ).toBe('stretch');
    expect(scoreProgram(p(), { budget: { amount: 29000, currency: 'GBP' } }, rates)).toBeNull();
  });

  it('المجهول لا يستبعد: رسوم أو شرط غير مسجّل = «يؤكده المستشار»', () => {
    const r = scoreProgram(
      p({ tuitionFee: null, minGradePercent: null, ieltsOverall: null }),
      {
        grade: { value: 50, scale: 'percent' },
        ielts: 4,
        budget: { amount: 1000, currency: 'SAR' },
      },
      rates,
    );
    expect(r?.reasons).toMatchObject({
      academic: 'unknown',
      english: 'unknown',
      budget: 'unknown',
      annualCost: null,
    });
    expect(r?.fit).toBe('good');
  });

  it('لم يختبر IELTS بعد: لا يُستبعد ويُنبَّه', () => {
    expect(scoreProgram(p(), { ielts: 'none' }, rates)?.reasons.english).toBe('needed');
  });

  it('التكلفة بعملة الطالب وتشمل المعيشة، والدراسة عن بعد بلا معيشة', () => {
    const sar = scoreProgram(p(), { budget: { amount: 500000, currency: 'SAR' } }, rates);
    expect(sar?.reasons.annualCost?.currency).toBe('SAR');
    expect(sar?.reasons.annualCost?.amount).toBe(Math.round(((20000 + 14436) / rates.GBP) * 3.75));
    const online = scoreProgram(p({ studyMode: 'online' }), {}, rates);
    expect(online?.reasons.annualCost).toEqual({
      amount: 20000,
      currency: 'GBP',
      livingIncluded: true,
    });
  });

  it('المدخلات: المعدل ضمن سلّمه، والمجالات 3 على الأكثر، ولا حقول زائدة', () => {
    expect(matchInputSchema.safeParse({ level: 'master' }).success).toBe(true);
    expect(
      matchInputSchema.safeParse({ level: 'master', grade: { value: 4.2, scale: 'gpa4' } }).success,
    ).toBe(false);
    expect(
      matchInputSchema.safeParse({ level: 'master', grade: { value: 4.2, scale: 'gpa5' } }).success,
    ).toBe(true);
    expect(matchInputSchema.safeParse({ level: 'master', email: 'a@b.c' }).success).toBe(false);
    expect(matchInputSchema.parse({ level: 'master', countries: ['gb'] }).countries).toEqual([
      'GB',
    ]);
  });
});
