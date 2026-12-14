import { z } from 'zod';
import { MIN_PASSWORD_LENGTH, USER_KINDS } from './identity';

/**
 * اسم المنصة بلغتين: المكان الوحيد للعلامة (الواجهة والبريد يقرآن منه).
 * Brand name, the single place shared by the web UI and the emails.
 */
export const BRAND_NAME = { ar: 'آفاق العالمية', en: 'Afaq Global' } as const;

/** لغات الواجهة والبريد (مطابقة لـ LANGS في index) */
const LOCALES = ['ar', 'en'] as const;

/** إصدار سياسة الخصوصية الذي يوافق عليه الطالب؛ يُرفع عند تعديل السياسة */
export const PRIVACY_VERSION = '2026-12';

const email = z.string().trim().toLowerCase().email().max(254);
const newPassword = z.string().min(MIN_PASSWORD_LENGTH).max(200);
/** التوكن معتم base64url (32 بايت) */
const token = z
  .string()
  .regex(/^[A-Za-z0-9_-]{20,100}$/)
  .max(100);

export const forgotPasswordSchema = z.object({ email, kind: z.enum(USER_KINDS) });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({ token, password: newPassword });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const verifyEmailSchema = z.object({ token });
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export const acceptInviteSchema = z.object({
  token,
  password: newPassword,
  acceptPrivacy: z.literal(true),
});
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

export const inviteStudentSchema = z.object({
  fullName: z.string().trim().min(2).max(200),
  email,
  phone: z.string().trim().max(30).optional(),
  locale: z.enum(LOCALES).default('ar'),
});
export type InviteStudentInput = z.infer<typeof inviteStudentSchema>;

/** تفعيل حساب طالب أو تعطيله من شاشة الطلاب (students.manage) */
export const studentStatusSchema = z.object({ status: z.enum(['active', 'disabled']) });
export type StudentStatusInput = z.infer<typeof studentStatusSchema>;

export const preferencesSchema = z.object({ locale: z.enum(LOCALES) });
export type PreferencesInput = z.infer<typeof preferencesSchema>;

/** رمز TOTP من 6 أرقام، أو رمز استرداد بصيغة xxxxx-xxxxx */
export const TOTP_CODE = /^\d{6}$/;
export const RECOVERY_CODE = /^[a-z2-9]{5}-[a-z2-9]{5}$/;
const mfaCode = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => v.replace(/\s+/g, ''))
  .refine((v) => TOTP_CODE.test(v) || RECOVERY_CODE.test(v));

export const mfaLoginSchema = z.object({ mfaToken: z.string().min(20).max(1000), code: mfaCode });
export type MfaLoginInput = z.infer<typeof mfaLoginSchema>;

export const totpCodeSchema = z.object({ code: z.string().trim().regex(TOTP_CODE) });
export const totpDisableSchema = z.object({
  password: z.string().min(1).max(200),
  code: z.string().trim().regex(TOTP_CODE),
});

/** ردّ الدخول حين يلزم التحقق الثنائي: لا جلسة بعد */
export type MfaChallenge = { mfaRequired: true; mfaToken: string; expiresIn: number };

export type TotpSetup = { secret: string; otpauthUrl: string; qrSvg: string };
export type RecoveryCodes = { codes: string[] };

export type TelegramStatus = {
  /** البوت مضبوط على الخادم */
  available: boolean;
  linked: boolean;
  username: string | null;
  linkedAt: string | null;
};
export type TelegramLink = { url: string; code: string; expiresAt: string };

/** قوالب الإشعارات (المفاتيح نفسها في الخادم) */
export const NOTIFICATION_TEMPLATES = [
  'password_reset',
  'email_verify',
  'student_invite',
  'password_changed',
  'totp_changed',
  'application_status',
  'application_message',
  'application_message_staff',
  'application_submitted_staff',
  'inquiry_received',
  'inquiry_new_staff',
  'meeting_scheduled',
  'meeting_updated',
  'meeting_cancelled',
  'meeting_reminder',
  'deposit_reminder',
  'deposit_reminder_staff',
  'erasure_requested_staff',
  'follow_up_no_application',
  'follow_up_draft',
] as const;
export type NotificationTemplate = (typeof NOTIFICATION_TEMPLATES)[number];
