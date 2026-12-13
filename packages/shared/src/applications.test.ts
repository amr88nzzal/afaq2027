import { describe, expect, it } from 'vitest';
import {
  APPLICATION_STATUSES,
  applicationInputSchema,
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
