import { describe, expect, it } from 'vitest';
import {
  availabilityInputSchema,
  isValidTimeZone,
  meetingInputSchema,
  overlappingRules,
  publicInquirySchema,
} from './consultations';

describe('مخططات الاستشارات', () => {
  const base = {
    fullName: 'خالد',
    email: ' Khaled@Example.TEST ',
    acceptPrivacy: true,
    formToken: '1.x',
  };

  it('النموذج العام يشترط الموافقة ويطبّع البريد', () => {
    expect(publicInquirySchema.safeParse({ ...base, acceptPrivacy: false }).success).toBe(false);
    const ok = publicInquirySchema.parse({ ...base, message: '  ' });
    expect(ok.email).toBe('khaled@example.test');
    expect(ok.message).toBeNull();
    expect(publicInquirySchema.safeParse({ ...base, destination: 'US' }).success).toBe(false);
  });

  it('رابط الاجتماع https فقط، والحاضر طالب أو استفسار لا كلاهما', () => {
    const m = {
      counselorId: '11111111-1111-4111-8111-111111111111',
      studentId: '22222222-2222-4222-8222-222222222222',
      startsAt: '2027-01-01T10:00:00Z',
      durationMinutes: 30,
    };
    expect(meetingInputSchema.safeParse(m).success).toBe(true);
    expect(meetingInputSchema.safeParse({ ...m, meetingUrl: 'http://x.test' }).success).toBe(false);
    expect(
      meetingInputSchema.safeParse({ ...m, inquiryId: '33333333-3333-4333-8333-333333333333' })
        .success,
    ).toBe(false);
    expect(meetingInputSchema.safeParse({ ...m, durationMinutes: 20 }).success).toBe(false);
  });

  it('الأوقات: منطقة صالحة ونهاية بعد البداية، وكشف التداخل', () => {
    expect(isValidTimeZone('Asia/Riyadh')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Base')).toBe(false);
    expect(
      availabilityInputSchema.safeParse({
        timezone: 'UTC',
        rules: [{ weekday: 1, startTime: '10:00', endTime: '09:00' }],
      }).success,
    ).toBe(false);
    expect(
      overlappingRules([
        { weekday: 1, startTime: '09:00', endTime: '12:00' },
        { weekday: 1, startTime: '12:00', endTime: '13:00' },
        { weekday: 2, startTime: '09:00', endTime: '12:00' },
      ]),
    ).toBe(false);
    expect(
      overlappingRules([
        { weekday: 1, startTime: '09:00', endTime: '12:00' },
        { weekday: 1, startTime: '11:30', endTime: '13:00' },
      ]),
    ).toBe(true);
  });
});
