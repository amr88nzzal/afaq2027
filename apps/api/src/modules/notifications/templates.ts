import { buildIcs } from './ics.js';
import {
  APPLICATION_STATUSES,
  BRAND_NAME,
  DEFAULT_TIMEZONE,
  isValidTimeZone,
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
  /** مرفق البريد (ملف ics للاجتماعات) */
  attachment?: { filename: string; content: string; contentType: string };
  /**
   * رسائل المتابعة الاختيارية: رابط إيقافها (صفحة للإنسان) ورابط الإيقاف بنقرة واحدة
   * لترويسة List-Unsubscribe (RFC 8058) يستعمله Gmail وYahoo.
   */
  unsubscribe?: { pageUrl: string; oneClickUrl: string; label: string };
};

export type RenderInput = {
  template: string;
  locale: Lang;
  name: string;
  payload: Record<string, unknown>;
  publicUrl: string;
};

export const STATUS_LABELS: Record<Lang, Record<ApplicationStatus, string>> = {
  ar: {
    draft: 'مسودة',
    submitted: 'مقدَّم',
    under_review: 'قيد المراجعة',
    action_required: 'مطلوب استكمال',
    sent_to_university: 'أُرسل للجامعة',
    conditional_offer: 'قبول مشروط',
    unconditional_offer: 'قبول نهائي',
    deposit_paid: 'العربون مدفوع',
    cas_issued: 'صدر CAS/CoE',
    visa_in_progress: 'التأشيرة قيد الإجراء',
    visa_granted: 'صدرت التأشيرة',
    visa_refused: 'رُفضت التأشيرة',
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
    deposit_paid: 'Deposit paid',
    cas_issued: 'CAS/CoE issued',
    visa_in_progress: 'Visa in progress',
    visa_granted: 'Visa granted',
    visa_refused: 'Visa refused',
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

/** تحية بالاسم إن وُجد (الزائر بلا حساب يُحيّا بلا اسم: الاسم من نموذج عام) */
const hello = (locale: Lang, name: string): string =>
  locale === 'ar' ? (name ? `مرحباً ${name}،` : 'مرحباً،') : name ? `Hello ${name},` : 'Hello,';

/** وقت الاجتماع بمنطقة المستلم الزمنية، مع اسم المنطقة */
export const whenText = (locale: Lang, iso: unknown, tz: unknown): string => {
  const zone = typeof tz === 'string' && isValidTimeZone(tz) ? tz : DEFAULT_TIMEZONE;
  const d = new Date(str(iso, 40));
  if (Number.isNaN(d.getTime())) return '';
  const text = new Intl.DateTimeFormat(locale === 'ar' ? 'ar' : 'en-GB', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: zone,
  }).format(d);
  return `${text} (${zone})`;
};

/** موعد العربون (تاريخ بلا وقت) مع المبلغ والعملة إن وُجدا */
export const dueText = (locale: Lang, payload: Record<string, unknown>): string => {
  const raw = str(payload['dueOn'], 10);
  const d = new Date(`${raw}T00:00:00Z`);
  const tag = locale === 'ar' ? 'ar' : 'en-GB';
  const date = Number.isNaN(d.getTime())
    ? raw
    : new Intl.DateTimeFormat(tag, { dateStyle: 'long', timeZone: 'UTC' }).format(d);
  const amount = Number(str(payload['amount'], 20));
  const currency = str(payload['currency'], 3);
  if (!str(payload['amount'], 20) || !Number.isFinite(amount) || !/^[A-Z]{3}$/.test(currency)) {
    return date;
  }
  const money = new Intl.NumberFormat(tag, {
    style: 'currency',
    currency,
    currencyDisplay: locale === 'ar' ? 'code' : 'symbol',
  }).format(amount);
  return `${date} (${money})`;
};

const safeUrl = (v: unknown): string | null => {
  const u = str(v, 500);
  return /^https:\/\/[^\s]+$/.test(u) ? u : null;
};
const optLink = (i: RenderInput): string | null =>
  typeof i.payload['path'] === 'string' ? linkOf(i.publicUrl, i.payload['path']) : null;

type MeetingKind = 'scheduled' | 'updated' | 'cancelled' | 'reminder';

/** قوالب الاجتماعات: للحاضر (طالب أو زائر) وللمستشار، مع ملف ics إلا في التذكير */
const meeting = (kind: MeetingKind): Record<Lang, Builder> =>
  ({
    ar: (i, brand) => meetingText(kind, 'ar', i, brand),
    en: (i, brand) => meetingText(kind, 'en', i, brand),
  }) as Record<Lang, Builder>;

const meetingText = (kind: MeetingKind, locale: Lang, i: RenderInput, brand: string): Rendered => {
  const p = i.payload;
  const counselorView = p['role'] === 'counselor';
  const other = str(p['otherName'], 200);
  const when = whenText(locale, p['startsAt'], p['timezone']);
  const url = safeUrl(p['url']);
  const topic = str(p['topic'], 200);
  const reason = str(p['reason'], 500);
  const link = optLink(i);
  const ar = locale === 'ar';
  const subjects: Record<MeetingKind, string> = ar
    ? {
        scheduled: `تأكيد استشارة ${brand}: ${when}`,
        updated: `تعديل موعد استشارة ${brand}: ${when}`,
        cancelled: `إلغاء استشارة ${brand}`,
        reminder: `تذكير باستشارة ${brand}: ${when}`,
      }
    : {
        scheduled: `${brand} consultation confirmed: ${when}`,
        updated: `${brand} consultation changed: ${when}`,
        cancelled: `${brand} consultation cancelled`,
        reminder: `Reminder: ${brand} consultation ${when}`,
      };
  const leads: Record<MeetingKind, string> = ar
    ? {
        scheduled: counselorView
          ? `حُجزت استشارة جديدة معك مع ${other}.`
          : `تأكّد موعد استشارتك مع ${other || `فريق ${brand}`}.`,
        updated: counselorView
          ? `تغيّرت تفاصيل استشارتك مع ${other}.`
          : `تغيّرت تفاصيل استشارتك مع ${other || `فريق ${brand}`}.`,
        cancelled: counselorView
          ? `أُلغيت استشارتك مع ${other}.`
          : `أُلغيت استشارتك مع ${other || `فريق ${brand}`}.`,
        reminder: counselorView
          ? `تذكير: لديك استشارة مع ${other}.`
          : `تذكير: موعد استشارتك مع ${other || `فريق ${brand}`} يقترب.`,
      }
    : {
        scheduled: counselorView
          ? `A new consultation with ${other} was booked with you.`
          : `Your consultation with ${other || `the ${brand} team`} is confirmed.`,
        updated: counselorView
          ? `Your consultation with ${other} was changed.`
          : `Your consultation with ${other || `the ${brand} team`} was changed.`,
        cancelled: counselorView
          ? `Your consultation with ${other} was cancelled.`
          : `Your consultation with ${other || `the ${brand} team`} was cancelled.`,
        reminder: counselorView
          ? `Reminder: you have a consultation with ${other}.`
          : `Reminder: your consultation with ${other || `the ${brand} team`} is coming up.`,
      };
  const lines = [
    hello(locale, i.name),
    leads[kind],
    `${ar ? 'الموعد' : 'When'}: ${when}`,
    ...(topic ? [`${ar ? 'الموضوع' : 'Topic'}: ${topic}`] : []),
    ...(kind === 'cancelled'
      ? reason
        ? [`${ar ? 'السبب' : 'Reason'}: ${reason}`]
        : []
      : url
        ? [`${ar ? 'رابط الاجتماع' : 'Meeting link'}: ${url}`]
        : [
            ar
              ? 'سيصلك رابط الاجتماع قبل الموعد.'
              : 'You will get the meeting link before the time.',
          ]),
    ...(kind === 'scheduled' || kind === 'updated'
      ? [
          ar
            ? 'أضف الموعد إلى تقويمك من الملف المرفق.'
            : 'Add it to your calendar with the attached file.',
        ]
      : []),
  ];
  const summary = ar ? `استشارة ${brand}` : `${brand} consultation`;
  const validTimes =
    !Number.isNaN(new Date(str(p['startsAt'], 40)).getTime()) &&
    !Number.isNaN(new Date(str(p['endsAt'], 40)).getTime());
  const ics =
    kind === 'reminder' || !validTimes
      ? undefined
      : buildIcs({
          uid: str(p['meetingId'], 40),
          sequence: typeof p['sequence'] === 'number' ? p['sequence'] : 0,
          startsAt: str(p['startsAt'], 40),
          endsAt: str(p['endsAt'], 40),
          summary: counselorView && other ? `${summary}: ${other}` : summary,
          description: topic || undefined,
          url,
          cancelled: kind === 'cancelled',
        });
  const action =
    url && kind !== 'cancelled'
      ? { label: ar ? 'دخول الاجتماع' : 'Join meeting', url }
      : link
        ? { label: ar ? 'عرض الموعد' : 'View booking', url: link }
        : undefined;
  return {
    subject: subjects[kind],
    text: lines.join('\n\n'),
    action,
    telegram: `${brand}: ${leads[kind]}\n${when}${url && kind !== 'cancelled' ? `\n${url}` : ''}`,
    attachment: ics
      ? { filename: 'consultation.ics', content: ics, contentType: 'text/calendar; charset=utf-8' }
      : undefined,
  };
};

type Builder = (i: RenderInput, brand: string) => Rendered;

/** رمز إيقاف المتابعة: أحرف base64url ونقطة فقط (يُبنى في وحدة المتابعة) */
const unsubscribeOf = (i: RenderInput): Rendered['unsubscribe'] => {
  const token = str(i.payload['unsubscribeToken'], 300);
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw new Error('invalid unsubscribe token');
  const base = i.publicUrl.replace(/\/+$/, '');
  return {
    // الرمز في الجزء # كبقية روابط البريد: لا يصل إلى سجلات الخادم ولا إلى القياس
    pageUrl: `${base}/unsubscribe${i.locale === 'en' ? '?lang=en' : ''}#token=${token}`,
    oneClickUrl: `${base}/api/v1/follow-ups/unsubscribe?t=${token}`,
    label:
      i.locale === 'ar'
        ? 'لا تريد هذه التذكيرات؟ أوقفها من هنا'
        : "Don't want these reminders? Turn them off here",
  };
};

/** مسار عام بلغة المستلم مع وسوم الحملة (يقرؤها Umami) */
const sitePath = (locale: Lang, path: string, campaign: string): string =>
  `${locale === 'en' ? '/en' : ''}${path}?utm_source=follow_up&utm_medium=email&utm_campaign=${campaign}`;

const followUpTemplates: Record<
  'follow_up_no_application' | 'follow_up_draft',
  Record<Lang, Builder>
> = {
  follow_up_no_application: {
    ar: (i, brand) => {
      const last = Number(i.payload['step']) >= 2;
      const match = linkOf(i.publicUrl, sitePath('ar', '/match', 'no_application'));
      const consult = linkOf(i.publicUrl, sitePath('ar', '/consultation', 'no_application'));
      return {
        subject: last ? `هل ما زلت تبحث عن تخصصك؟` : `خطوتك التالية في ${brand}`,
        text: `${hello('ar', i.name)}\n\n${
          last
            ? 'لاحظنا أنك لم تبدأ طلب قبول بعد. إن كنت محتاراً بين التخصصات فمستشارونا يساعدونك مجاناً في اختيار ما يناسب معدلك وميزانيتك.'
            : `أنشأت حسابك في ${brand} ولم تبدأ طلب قبول بعد. أداة «اقترح لي تخصصاً» تعرض لك في دقيقة التخصصات المناسبة لمعدلك ودرجة IELTS وميزانيتك.`
        }\n\nتفضّل استشارة؟ احجز موعداً مجانياً: ${consult}`,
        action: { label: 'اقترح لي تخصصاً', url: match },
        telegram: `${brand}: لم تبدأ طلب قبول بعد. جرّب أداة اقتراح التخصصات:\n${match}`,
        unsubscribe: unsubscribeOf(i),
      };
    },
    en: (i, brand) => {
      const last = Number(i.payload['step']) >= 2;
      const match = linkOf(i.publicUrl, sitePath('en', '/match', 'no_application'));
      const consult = linkOf(i.publicUrl, sitePath('en', '/consultation', 'no_application'));
      return {
        subject: last ? 'Still looking for the right course?' : `Your next step with ${brand}`,
        text: `${hello('en', i.name)}\n\n${
          last
            ? "We noticed you haven't started an application yet. If you're unsure which course to pick, our counselors can help for free, based on your grades and budget."
            : `You created your ${brand} account but haven't started an application yet. Our course matcher shows, in a minute, the courses that fit your grades, IELTS score and budget.`
        }\n\nPrefer to talk? Book a free consultation: ${consult}`,
        action: { label: 'Match me with courses', url: match },
        telegram: `${brand}: you haven't started an application yet. Try the course matcher:\n${match}`,
        unsubscribe: unsubscribeOf(i),
      };
    },
  },
  follow_up_draft: {
    ar: (i, brand) => {
      const last = Number(i.payload['step']) >= 2;
      const program = str(i.payload['programAr'], 200) || str(i.payload['programEn'], 200);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: last ? `تذكير أخير: طلبك ${program} ما زال مسودة` : `أكمل طلبك: ${program}`,
        text: `${hello('ar', i.name)}\n\n${
          last
            ? `طلبك لتخصص ${program} ما زال مسودة ولم يصل لفريق القبول. المقاعد ومواعيد البدء محدودة، فأكمله حين تستطيع، أو اكتب لنا إن احتجت مساعدة.`
            : `بدأت طلب قبول لتخصص ${program} ولم تقدّمه بعد. أكمل البيانات والمستندات ثم اضغط «تقديم الطلب» ليراجعه فريق القبول.`
        }`,
        action: { label: 'إكمال الطلب', url },
        telegram: `${brand}: طلبك لتخصص ${program} ما زال مسودة. أكمله من هنا:\n${url}`,
        unsubscribe: unsubscribeOf(i),
      };
    },
    en: (i, brand) => {
      const last = Number(i.payload['step']) >= 2;
      const program = str(i.payload['programEn'], 200) || str(i.payload['programAr'], 200);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: last
          ? `Last reminder: your ${program} application is still a draft`
          : `Finish your application: ${program}`,
        text: `${hello('en', i.name)}\n\n${
          last
            ? `Your application for ${program} is still a draft and hasn't reached the admissions team. Places and start dates are limited, so finish it when you can, or message us if you need help.`
            : `You started an application for ${program} but haven't submitted it yet. Complete your details and documents, then press "Submit application" so the admissions team can review it.`
        }`,
        action: { label: 'Finish application', url },
        telegram: `${brand}: your application for ${program} is still a draft. Finish it here:\n${url}`,
        unsubscribe: unsubscribeOf(i),
      };
    },
  },
};

const T: Record<NotificationTemplate, Record<Lang, Builder>> = {
  ...followUpTemplates,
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
  application_submitted_staff: {
    ar: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const student = str(i.payload['studentName'], 200);
      const url = linkOf(i.publicUrl, i.payload['path']);
      const what = i.payload['resubmitted']
        ? `أعاد ${student} تقديم الطلب ${ref} بعد الاستكمال`
        : `طلب جديد ${ref} من ${student}`;
      return {
        subject: what,
        text: `${hello('ar', i.name)}\n\n${what}، وينتظر المراجعة.`,
        action: { label: 'فتح الطلب', url },
        telegram: `${brand}: ${what}.\n${url}`,
      };
    },
    en: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const student = str(i.payload['studentName'], 200);
      const url = linkOf(i.publicUrl, i.payload['path']);
      const what = i.payload['resubmitted']
        ? `${student} resubmitted application ${ref}`
        : `New application ${ref} from ${student}`;
      return {
        subject: what,
        text: `${hello('en', i.name)}\n\n${what}. It is waiting for review.`,
        action: { label: 'Open application', url },
        telegram: `${brand}: ${what}.\n${url}`,
      };
    },
  },
  inquiry_received: {
    ar: (i, brand) => ({
      subject: `استلمنا استفسارك ${str(i.payload['reference'], 30)}`,
      text: `${hello('ar', i.name)}\n\nشكراً لتواصلك مع ${brand}. استلمنا استفسارك برقم ${str(i.payload['reference'], 30)}، وسيتواصل معك أحد مستشارينا خلال يوم عمل.\n\nإن لم ترسل هذا الطلب فتجاهل الرسالة.`,
      telegram: '',
    }),
    en: (i, brand) => ({
      subject: `We received your enquiry ${str(i.payload['reference'], 30)}`,
      text: `${hello('en', i.name)}\n\nThank you for contacting ${brand}. We received your enquiry ${str(i.payload['reference'], 30)} and a counsellor will get back to you within one working day.\n\nIf you did not send this, ignore this email.`,
      telegram: '',
    }),
  },
  inquiry_new_staff: {
    ar: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const who = str(i.payload['visitorName'], 200);
      const booked = i.payload['startsAt']
        ? whenText('ar', i.payload['startsAt'], i.payload['timezone'])
        : '';
      const url = linkOf(i.publicUrl, i.payload['path']);
      const what = booked ? `حجز ${who} استشارة (${booked})` : `استفسار جديد من ${who}`;
      return {
        subject: `${what}: ${ref}`,
        text: `${hello('ar', i.name)}\n\n${what} برقم ${ref}.`,
        action: { label: 'فتح الاستفسار', url },
        telegram: `${brand}: ${what} (${ref}).\n${url}`,
      };
    },
    en: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const who = str(i.payload['visitorName'], 200);
      const booked = i.payload['startsAt']
        ? whenText('en', i.payload['startsAt'], i.payload['timezone'])
        : '';
      const url = linkOf(i.publicUrl, i.payload['path']);
      const what = booked ? `${who} booked a consultation (${booked})` : `New enquiry from ${who}`;
      return {
        subject: `${what}: ${ref}`,
        text: `${hello('en', i.name)}\n\n${what}, reference ${ref}.`,
        action: { label: 'Open enquiry', url },
        telegram: `${brand}: ${what} (${ref}).\n${url}`,
      };
    },
  },
  meeting_scheduled: meeting('scheduled'),
  meeting_updated: meeting('updated'),
  meeting_cancelled: meeting('cancelled'),
  meeting_reminder: meeting('reminder'),
  deposit_reminder: {
    ar: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const due = dueText('ar', i.payload);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `تذكير بموعد العربون لطلبك ${ref}`,
        text: `${hello('ar', i.name)}\n\nنذكّرك بأن موعد دفع العربون لطلبك ${ref} هو ${due}. إن دفعته فأرسل الإيصال من البوابة ليتابع فريق القبول خطوة CAS/CoE.`,
        action: { label: 'عرض الطلب', url },
        telegram: `${brand}: موعد دفع العربون لطلبك ${ref} هو ${due}.\n${url}`,
      };
    },
    en: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const due = dueText('en', i.payload);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `Deposit reminder for application ${ref}`,
        text: `${hello('en', i.name)}\n\nA reminder that the deposit for application ${ref} is due on ${due}. Once paid, upload the receipt in the portal so the admissions team can move on to your CAS/CoE.`,
        action: { label: 'View application', url },
        telegram: `${brand}: the deposit for application ${ref} is due on ${due}.\n${url}`,
      };
    },
  },
  deposit_reminder_staff: {
    ar: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const who = str(i.payload['studentName'], 200);
      const due = dueText('ar', i.payload);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `عربون ${who} مستحق ${due}: ${ref}`,
        text: `${hello('ar', i.name)}\n\nعربون الطالب ${who} للطلب ${ref} مستحق ${due} ولم يُسجَّل دفعه بعد.`,
        action: { label: 'فتح الطلب', url },
        telegram: `${brand}: عربون ${who} للطلب ${ref} مستحق ${due}.\n${url}`,
      };
    },
    en: (i, brand) => {
      const ref = str(i.payload['reference'], 30);
      const who = str(i.payload['studentName'], 200);
      const due = dueText('en', i.payload);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `Deposit for ${who} due ${due}: ${ref}`,
        text: `${hello('en', i.name)}\n\nThe deposit from ${who} for application ${ref} is due on ${due} and is not recorded as paid yet.`,
        action: { label: 'Open application', url },
        telegram: `${brand}: deposit from ${who} for ${ref} is due on ${due}.\n${url}`,
      };
    },
  },
  erasure_requested_staff: {
    ar: (i, brand) => {
      const who = str(i.payload['studentName'], 200);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `طلب حذف بيانات من الطالب ${who}`,
        text: `${hello('ar', i.name)}\n\nطلب الطالب ${who} حذف بياناته الشخصية. راجع ملفه ونفّذ الحذف أو تواصل معه إن كان عليه التزام قائم.`,
        action: { label: 'فتح ملف الطالب', url },
        telegram: `${brand}: طلب الطالب ${who} حذف بياناته.\n${url}`,
      };
    },
    en: (i, brand) => {
      const who = str(i.payload['studentName'], 200);
      const url = linkOf(i.publicUrl, i.payload['path']);
      return {
        subject: `Data erasure request from ${who}`,
        text: `${hello('en', i.name)}\n\nThe student ${who} asked for their personal data to be erased. Review their file and erase it, or contact them if something is still in progress.`,
        action: { label: 'Open student file', url },
        telegram: `${brand}: ${who} asked for their data to be erased.\n${url}`,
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
  const footer = r.unsubscribe
    ? `<p style="font-size:12px;color:#555;margin-top:24px"><a href="${escapeHtml(r.unsubscribe.pageUrl)}" style="color:#555">${escapeHtml(r.unsubscribe.label)}</a></p>`
    : '';
  return `<!doctype html><html lang="${locale}" dir="${dir}"><body>
<div dir="${dir}" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.7;max-width:560px">
${paragraphs}${button}${footer}</div></body></html>`;
};

/** النسخة النصية: الرابط في سطر مستقل */
export const toText = (r: Rendered): string => {
  const body = r.action ? `${r.text}\n\n${r.action.label}: ${r.action.url}` : r.text;
  return r.unsubscribe ? `${body}\n\n--\n${r.unsubscribe.label}: ${r.unsubscribe.pageUrl}` : body;
};
