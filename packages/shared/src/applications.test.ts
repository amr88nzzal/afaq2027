import { describe, expect, it } from 'vitest';
import {
  APPLICATION_STATUSES,
  applicationInputSchema,
  casKind,
  isPostOfferStatus,
  POST_OFFER_STEPS,
  postOfferSchema,
  postOfferStepIndex,
  canStaffMove,
  FINAL_STATUSES,
  missingProfileFields,
  STAFF_TRANSITIONS,
  studentCanSubmit,
  studentCanWithdraw,
  studentProfileSchema,
} from './index';

describe('حالات الطلب', () => {
  it('كل انتقال يشير إلى حالة معروفة، ولا انتقال للموظف من المسودة', () => {
    for (const s of APPLICATION_STATUSES) {
      for (const to of STAFF_TRANSITIONS[s]) expect(APPLICATION_STATUSES).toContain(to);
    }
    expect(STAFF_TRANSITIONS.draft).toEqual([]);
    expect(canStaffMove('submitted', 'under_review')).toBe(true);
    expect(canStaffMove('submitted', 'enrolled')).toBe(false);
  });

  it('الطالب يقدّم المسودة أو بعد طلب الاستكمال، ويسحب قبل النهاية فقط', () => {
    expect(studentCanSubmit('draft')).toBe(true);
    expect(studentCanSubmit('action_required')).toBe(true);
    expect(studentCanSubmit('under_review')).toBe(false);
    expect(studentCanWithdraw('draft')).toBe(false);
    for (const s of FINAL_STATUSES) expect(studentCanWithdraw(s)).toBe(false);
    expect(studentCanWithdraw('conditional_offer')).toBe(true);
  });
});

describe('مخططات الطالب', () => {
  it('الملف: يطبّع رموز الدول ويرفض التاريخ غير الصالح', () => {
    const p = studentProfileSchema.parse({ fullName: 'سارة', nationality: 'sa' });
    expect(p.nationality).toBe('SA');
    expect(() =>
      studentProfileSchema.parse({ fullName: 'سارة', dateOfBirth: '2004-13-40' }),
    ).toThrow();
    expect(missingProfileFields({ phone: '1', dateOfBirth: null, nationality: 'SA' })).toEqual([
      'dateOfBirth',
      'educationLevel',
    ]);
  });

  it('الطلب: سنة البدء من الحالية حتى ثلاث سنوات قادمة', () => {
    const y = new Date().getUTCFullYear();
    const base = { programId: '00000000-0000-4000-8000-000000000000', intakeMonth: 9 };
    expect(applicationInputSchema.safeParse({ ...base, intakeYear: y }).success).toBe(true);
    expect(applicationInputSchema.safeParse({ ...base, intakeYear: y - 1 }).success).toBe(false);
    expect(applicationInputSchema.safeParse({ ...base, intakeYear: y + 4 }).success).toBe(false);
  });
});

describe('ما بعد القبول', () => {
  it('سلسلة العربون ثم CAS/CoE ثم التأشيرة، وإعادة التقديم بعد الرفض', () => {
    expect(canStaffMove('unconditional_offer', 'deposit_paid')).toBe(true);
    expect(canStaffMove('deposit_paid', 'cas_issued')).toBe(true);
    expect(canStaffMove('cas_issued', 'visa_in_progress')).toBe(true);
    expect(canStaffMove('visa_in_progress', 'visa_granted')).toBe(true);
    expect(canStaffMove('visa_granted', 'enrolled')).toBe(true);
    expect(canStaffMove('visa_refused', 'visa_in_progress')).toBe(true);
    expect(canStaffMove('conditional_offer', 'deposit_paid')).toBe(false);
    expect(canStaffMove('visa_in_progress', 'enrolled')).toBe(false);
    expect(studentCanWithdraw('visa_refused')).toBe(true);
  });

  it('ترتيب الخطوات ونوع CAS/CoE حسب الدولة', () => {
    expect(postOfferStepIndex('unconditional_offer')).toBe(0);
    expect(postOfferStepIndex('visa_refused')).toBe(postOfferStepIndex('visa_in_progress'));
    expect(postOfferStepIndex('submitted')).toBe(-1);
    for (const s of POST_OFFER_STEPS) expect(isPostOfferStatus(s)).toBe(true);
    expect(isPostOfferStatus('sent_to_university')).toBe(false);
    expect(casKind('GB')).toBe('cas');
    expect(casKind('AU')).toBe('coe');
    expect(casKind('NZ')).toBe('casCoe');
  });

  it('التفاصيل: المبلغ مع العملة، والأرقام تُطبَّع، والتاريخ صالح', () => {
    const v = postOfferSchema.parse({
      depositAmount: 3000,
      depositCurrency: 'GBP',
      depositDueOn: '2027-06-30',
      casNumber: ' e4g8xy12345678 ',
      visaReference: '',
    });
    expect(v.casNumber).toBe('E4G8XY12345678');
    expect(v.visaReference).toBeNull();
    expect(postOfferSchema.safeParse({ depositAmount: 3000 }).success).toBe(false);
    expect(postOfferSchema.safeParse({ depositDueOn: '2027-02-30' }).success).toBe(false);
    expect(postOfferSchema.safeParse({ casNumber: 'AB 12' }).success).toBe(false);
    expect(postOfferSchema.safeParse({}).success).toBe(true);
  });
});
