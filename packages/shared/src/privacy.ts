import { z } from 'zod';

/**
 * حق الطالب في بياناته (المرحلة 9): نسخة من بياناته، وطلب حذفها.
 * Student data rights: an export of their data and an erasure request.
 */

/** طلب الحذف يحتاج كلمة المرور الحالية (لا يكفي توكن مسروق) */
export const erasureRequestSchema = z.object({ password: z.string().min(1).max(200) });
export type ErasureRequestInput = z.infer<typeof erasureRequestSchema>;

/** تأكيد الموظف للمسح: يكتب بريد الطالب كما هو */
export const eraseStudentSchema = z.object({
  confirmEmail: z.string().trim().toLowerCase().max(254),
});
export type EraseStudentInput = z.infer<typeof eraseStudentSchema>;

export type PrivacyStatus = { erasureRequestedAt: string | null };

/** نسخة بيانات الطالب (JSON): ما يخصّه فقط، بلا الملاحظات الداخلية للموظفين */
export type StudentDataExport = {
  format: 'afaq-student-export';
  version: 1;
  generatedAt: string;
  account: {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    locale: string;
    createdAt: string;
    emailVerifiedAt: string | null;
    privacyAcceptedAt: string | null;
    privacyVersion: string | null;
    lastLoginAt: string | null;
    telegramLinked: boolean;
    twoFactorEnabled: boolean;
  };
  profile: Record<string, unknown> | null;
  applications: Array<
    Record<string, unknown> & {
      events: Record<string, unknown>[];
      messages: Record<string, unknown>[];
      postOffer: Record<string, unknown> | null;
    }
  >;
  /** بيانات المستندات؛ الملفات نفسها تُنزَّل من البوابة كلٌّ على حدة */
  documents: Record<string, unknown>[];
  meetings: Record<string, unknown>[];
  inquiries: Record<string, unknown>[];
};
