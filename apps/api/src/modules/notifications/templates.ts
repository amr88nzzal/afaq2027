import {
  APPLICATION_STATUSES,
  BRAND_NAME,
  type ApplicationStatus,
  type Lang,
  type NotificationTemplate,
} from '@afaq/shared';

/**
 * قوالب الإشعارات بلغتين. النص قصير ولا يحمل بيانات حساسة (لا ملاحظات ولا محتوى رسائل):
 * يكفي الإشعار ورابط الدخول، والتفاصيل داخل البوابة بعد المصادقة.
 * Bilingual notification templates; deliberately carry no sensitive content.
 */
export type Rendered = {
  subject: string;
  /** نص البريد العادي (فقرات بسطر فارغ) */
  text: string;
  /** رابط الإجراء الأساسي إن وجد (زر في البريد) */
  action?: { label: string; url: string };
  /** رسالة تيليجرام (نص عادي) */
  telegram: string;
};

export type RenderInput = {
  template: string;
  locale: Lang;
  name: string;
  payload: Record<string, unknown>;
  publicUrl: string;
};

const STATUS_LABELS: Record<Lang, Record<ApplicationStatus, string>> = {
  ar: {
    draft: 'مسودة',
    submitted: 'مقدَّم',
    under_review: 'قيد المراجعة',
    action_required: 'مطلوب استكمال',
    sent_to_university: 'أُرسل للجامعة',
    conditional_offer: 'قبول مشروط',
    unconditional_offer: 'قبول نهائي',
    enrolled: 'مسجَّل',
    rejected: 'مرفوض',
    withdrawn: 'مسحوب',
  },
  en: {
    draft: 'Draft',
    submitted: 'Submitted',
    under_review: 'Under review',
    action_required: 'Action required',
    sent_to_university: 'Sent to university',
    conditional_offer: 'Conditional offer',
    unconditional_offer: 'Unconditional offer',
    enrolled: 'Enrolled',
    rejected: 'Rejected',
    withdrawn: 'Withdrawn',
  },
};

const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : '');

/** الرابط داخلي دائماً: مسار يبدأ بـ / يُلحق بـ PUBLIC_URL، وأي شيء آخر يُرفض */
export const linkOf = (publicUrl: string, path: unknown): string => {
  const p = str(path, 500);
  if (!p.startsWith('/') || p.startsWith('//')) throw new Error('invalid notification path');
  return publicUrl.replace(/\/+$/, '') + p;
};

const statusLabel = (locale: Lang, v: unknown): string =>
  (APPLICATION_STATUSES as readonly string[]).includes(str(v))
    ? STATUS_LABELS[locale][v as ApplicationStatus]
    : str(v, 50);

type Builder = (i: RenderInput, brand: string) => Rendered;

const T: Record<NotificationTemplate, Record<Lang, Builder>> = {
  password_reset: {
    ar: (i, brand) => {
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `استعادة كلمة المرور في ${brand}`,
        text: `مرحباً ${i.name}،\n\nطلبتَ استعادة كلمة المرور. الرابط صالح لمدة ساعة ولمرة واحدة.\n\nإن لم تطلب ذلك فتجاهل هذه الرسالة، وكلمة مرورك الحالية تبقى كما هي.`,
        action: { label: 'تعيين كلمة مرور جديدة', url },
        telegram: '',
      };
    },
    en: (i, brand) => {
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `Reset your ${brand} password`,
        text: `Hello ${i.name},\n\nYou asked to reset your password. The link works once and expires in one hour.\n\nIf you did not ask for this, ignore this email; your current password stays the same.`,
        action: { label: 'Set a new password', url },
        telegram: '',
      };
    },
  },
  email_verify: {
    ar: (i, brand) => ({
      subject: `أكّد بريدك في ${brand}`,
      text: `مرحباً ${i.name}،\n\nشكراً لتسجيلك. أكّد بريدك الإلكتروني لتتمكن من تقديم طلبات القبول. الرابط صالح 48 ساعة.`,
      action: { label: 'تأكيد البريد', url: linkOf(i.publicUrl, i.payload['path']) },
      telegram: '',
    }),
    en: (i, brand) => ({
      subject: `Confirm your email for ${brand}`,
      text: `Hello ${i.name},\n\nThanks for signing up. Confirm your email address so you can submit applications. The link expires in 48 hours.`,
      action: { label: 'Confirm email', url: linkOf(i.publicUrl, i.payload['path']) },
      telegram: '',
    }),
  },
  student_invite: {
    ar: (i, brand) => ({
      subject: `دعوة لحسابك في ${brand}`,
      text: `مرحباً ${i.name}،\n\nأنشأ لك فريق ${brand} حساباً في بوابة الطلاب لمتابعة طلبات القبول. اختر كلمة مرور لتفعيله. الدعوة صالحة 7 أيام.`,
      action: { label: 'تفعيل الحساب', url: linkOf(i.publicUrl, i.payload['path']) },
      telegram: '',
    }),
    en: (i, brand) => ({
      subject: `Your ${brand} account invitation`,
      text: `Hello ${i.name},\n\nThe ${brand} team created a student portal account for you to follow your applications. Choose a password to activate it. The invitation expires in 7 days.`,
      action: { label: 'Activate account', url: linkOf(i.publicUrl, i.payload['path']) },
      telegram: '',
    }),
  },
  password_changed: {
    ar: (i, brand) => ({
      subject: `تغيّرت كلمة المرور في ${brand}`,
      text: `مرحباً ${i.name}،\n\nتغيّرت كلمة مرور حسابك وأُنهيت جلساتك الأخرى. إن لم تفعل ذلك فاستعد كلمة المرور فوراً وتواصل معنا.`,
      telegram: `تغيّرت كلمة مرور حسابك في ${brand}. إن لم تفعل ذلك فاستعدها فوراً.`,
    }),
    en: (i, brand) => ({
      subject: `Your ${brand} password was changed`,
      text: `Hello ${i.name},\n\nYour password was changed and your other sessions were signed out. If this was not you, reset your password now and contact us.`,
      telegram: `Your ${brand} password was changed. If this was not you, reset it now.`,
    }),
  },
  totp_changed: {
    ar: (i, brand) => {
      const on = i.payload['enabled'] === true;
      const what = on ? 'فُعّل التحقق الثنائي' : 'أُوقف التحقق الثنائي';
      return {
        subject: `${what} في ${brand}`,
        text: `مرحباً ${i.name}،\n\n${what} لحسابك. إن لم تفعل ذلك فتواصل مع مدير النظام فوراً.`,
        telegram: `${what} لحسابك في ${brand}.`,
      };
    },
    en: (i, brand) => {
      const on = i.payload['enabled'] === true;
      const what = on
        ? 'Two-step verification was turned on'
        : 'Two-step verification was turned off';
      return {
        subject: `${what} (${brand})`,
        text: `Hello ${i.name},\n\n${what} for your account. If this was not you, contact your administrator now.`,
        telegram: `${what} for your ${brand} account.`,
      };
    },
  },
  application_status: {
    ar: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const status = statusLabel('ar', i.payload['status']);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `تحديث طلبك ${ref}: ${status}`,
        text: `مرحباً ${i.name}،\n\nتغيّرت حالة طلبك ${ref} إلى «${status}». ادخل إلى البوابة لعرض التفاصيل.`,
        action: { label: 'عرض الطلب', url },
        telegram: `${brand}: تغيّرت حالة طلبك ${ref} إلى «${status}».\n${url}`,
      };
    },
    en: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const status = statusLabel('en', i.payload['status']);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `Application ${ref} update: ${status}`,
        text: `Hello ${i.name},\n\nYour application ${ref} is now "${status}". Sign in to the portal to see the details.`,
        action: { label: 'View application', url },
        telegram: `${brand}: your application ${ref} is now "${status}".\n${url}`,
      };
    },
  },
  application_message: {
    ar: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `رسالة جديدة على طلبك ${ref}`,
        text: `مرحباً ${i.name}،\n\nأرسل لك فريق القبول رسالة جديدة على طلبك ${ref}. ادخل إلى البوابة لقراءتها والرد.`,
        action: { label: 'قراءة الرسالة', url },
        telegram: `${brand}: رسالة جديدة من فريق القبول على طلبك ${ref}.\n${url}`,
      };
    },
    en: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `New message on application ${ref}`,
        text: `Hello ${i.name},\n\nThe admissions team sent you a new message on application ${ref}. Sign in to the portal to read and reply.`,
        action: { label: 'Read message', url },
        telegram: `${brand}: new message from the admissions team on application ${ref}.\n${url}`,
      };
    },
  },
  application_message_staff: {
    ar: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const student = str(i.payload['studentName'], 200);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `رسالة من ${student} على الطلب ${ref}`,
        text: `مرحباً ${i.name}،\n\nكتب الطالب ${student} رسالة جديدة على الطلب ${ref} المسند إليك.`,
        action: { label: 'فتح الطلب', url },
        telegram: `${brand}: رسالة جديدة من ${student} على الطلب ${ref}.\n${url}`,
      };
    },
    en: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const student = str(i.payload['studentName'], 200);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `Message from ${student} on ${ref}`,
        text: `Hello ${i.name},\n\n${student} wrote a new message on application ${ref}, which is assigned to you.`,
        action: { label: 'Open application', url },
        telegram: `${brand}: new message from ${student} on application ${ref}.\n${url}`,
      };
    },
  },
};

export const isKnownTemplate = (t: string): t is NotificationTemplate => t in T;

export const render = (input: RenderInput): Rendered => {
  if (!isKnownTemplate(input.template)) throw new Error(`unknown template: ${input.template}`);
  const locale: Lang = input.locale === 'en' ? 'en' : 'ar';
  return T[input.template][locale]({ ...input, locale }, BRAND_NAME[locale]);
};

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** بريد HTML بسيط بالاتجاه المناسب، مع زر الإجراء ونسخة نصية من الرابط */
export const toHtml = (r: Rendered, locale: Lang): string => {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const paragraphs = r.text
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  const button = r.action
    ? `<p><a href="${escapeHtml(r.action.url)}" style="display:inline-block;padding:10px 18px;background:#099268;color:#fff;border-radius:6px;text-decoration:none">${escapeHtml(r.action.label)}</a></p>
<p style="font-size:13px;color:#555">${escapeHtml(r.action.url)}</p>`
    : '';
  return `<!doctype html><html lang="${locale}" dir="${dir}"><body>
<div dir="${dir}" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.7;max-width:560px">
${paragraphs}${button}</div></body></html>`;
};

/** النسخة النصية: الرابط في سطر مستقل */
export const toText = (r: Rendered): string =>
  r.action ? `${r.text}\n\n${r.action.label}: ${r.action.url}` : r.text;
