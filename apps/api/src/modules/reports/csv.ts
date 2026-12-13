import type {
  FunnelStage,
  InquirySource,
  InquiryStatus,
  Lang,
  ProgramLevel,
  ReportDashboard,
} from '@afaq/shared';
import { STATUS_LABELS } from '../notifications/templates.js';
import type { ApplicationExportRow, InquiryExportRow } from './service.js';

/**
 * خلية CSV آمنة: تُحاط دائماً بعلامتي تنصيص وتُضاعف علاماتها الداخلية، وأي قيمة تبدأ
 * بمحرف صيغة (= + - @ أو جدولة/سطر) تُسبق بـ ' فلا ينفّذها Excel أو Sheets (CSV injection).
 * Safe CSV cell: always quoted; formula-leading values are prefixed with ' (CSV injection).
 */
export const csvCell = (value: unknown): string => {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

/** ملف CSV كامل: BOM لـ UTF-8 (يفتحه Excel بالعربية صحيحاً) وأسطر CRLF حسب RFC 4180 */
export const toCsv = (header: string[], rows: unknown[][]): string =>
  '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

const LEVELS: Record<Lang, Record<ProgramLevel, string>> = {
  ar: {
    foundation: 'سنة تأسيسية',
    diploma: 'دبلوم',
    bachelor: 'بكالوريوس',
    master: 'ماجستير',
    phd: 'دكتوراه',
  },
  en: {
    foundation: 'Foundation',
    diploma: 'Diploma',
    bachelor: 'Bachelor',
    master: 'Master',
    phd: 'PhD',
  },
};
const INQUIRY_STATUS: Record<Lang, Record<InquiryStatus, string>> = {
  ar: {
    new: 'جديد',
    contacted: 'تم التواصل',
    qualified: 'مؤهَّل',
    converted: 'تحوّل لطالب',
    closed: 'مغلق',
  },
  en: {
    new: 'New',
    contacted: 'Contacted',
    qualified: 'Qualified',
    converted: 'Became a student',
    closed: 'Closed',
  },
};
const SOURCES: Record<Lang, Record<InquirySource, string>> = {
  ar: { contact_form: 'نموذج التواصل', booking: 'حجز استشارة', staff: 'سجّله موظف' },
  en: { contact_form: 'Contact form', booking: 'Booking', staff: 'Added by staff' },
};
const FUNNEL: Record<Lang, Record<FunnelStage, string>> = {
  ar: { submitted: 'مقدَّم', offer: 'قبول', visa_granted: 'تأشيرة', enrolled: 'مسجَّل' },
  en: {
    submitted: 'Submitted',
    offer: 'Offer',
    visa_granted: 'Visa granted',
    enrolled: 'Enrolled',
  },
};
const label = <K extends string>(map: Record<K, string>, key: string | null): string =>
  key === null ? '' : (map[key as K] ?? key);

const T = {
  ar: {
    applications: [
      'المرجع',
      'الحالة',
      'الطالب',
      'البريد',
      'الجنسية',
      'التخصص',
      'المستوى',
      'الجامعة',
      'الدولة',
      'موعد البدء',
      'المستشار',
      'تاريخ التقديم',
      'تاريخ القبول',
      'آخر تحديث',
    ],
    inquiries: [
      'المرجع',
      'التاريخ',
      'الحالة',
      'المصدر',
      'الاسم',
      'البريد',
      'بلد الإقامة',
      'الوجهة',
      'المستوى',
      'المسؤول',
      'له حساب طالب',
    ],
    summary: ['القسم', 'البند', 'القيمة', 'إضافي'],
    yes: 'نعم',
    no: 'لا',
    unassigned: 'بلا مستشار',
    sections: {
      range: 'الفترة',
      kpis: 'المؤشرات',
      funnel: 'القمع',
      status: 'الحالة الحالية',
      monthly: 'شهرياً (مقدَّم / قبول / استفسارات)',
      country: 'الدولة',
      university: 'الجامعة (طلبات / قبول)',
      counselor: 'المستشار (مفتوح / مقدَّم / قبول)',
      source: 'مصدر الاستفسار',
      inquiryStatus: 'حالة الاستفسار',
    },
    kpis: {
      submitted: 'طلبات مقدَّمة',
      offers: 'قبولات',
      visaGranted: 'تأشيرات صادرة',
      enrolled: 'مسجَّلون',
      newStudents: 'طلاب جدد',
      newInquiries: 'استفسارات جديدة',
      convertedInquiries: 'استفسارات تحوّلت لطلاب',
      meetingsCompleted: 'اجتماعات تمت',
      meetingsNoShow: 'اجتماعات لم يُحضر لها',
      openApplications: 'طلبات مفتوحة الآن',
      unassignedApplications: 'طلبات مفتوحة بلا مستشار',
      depositsDueSoon: 'عربون مستحق خلال 14 يوماً',
    },
    from: 'من',
    to: 'إلى',
    tz: 'المنطقة الزمنية',
  },
  en: {
    applications: [
      'Reference',
      'Status',
      'Student',
      'Email',
      'Nationality',
      'Program',
      'Level',
      'University',
      'Country',
      'Intake',
      'Counselor',
      'Submitted at',
      'Offer at',
      'Last update',
    ],
    inquiries: [
      'Reference',
      'Date',
      'Status',
      'Source',
      'Name',
      'Email',
      'Residence',
      'Destination',
      'Level',
      'Assignee',
      'Has student account',
    ],
    summary: ['Section', 'Item', 'Value', 'Extra'],
    yes: 'Yes',
    no: 'No',
    unassigned: 'Unassigned',
    sections: {
      range: 'Range',
      kpis: 'KPIs',
      funnel: 'Funnel',
      status: 'Current status',
      monthly: 'Monthly (submitted / offers / inquiries)',
      country: 'Country',
      university: 'University (applications / offers)',
      counselor: 'Counselor (open / submitted / offers)',
      source: 'Inquiry source',
      inquiryStatus: 'Inquiry status',
    },
    kpis: {
      submitted: 'Applications submitted',
      offers: 'Offers',
      visaGranted: 'Visas granted',
      enrolled: 'Enrolled',
      newStudents: 'New students',
      newInquiries: 'New inquiries',
      convertedInquiries: 'Inquiries converted to students',
      meetingsCompleted: 'Meetings completed',
      meetingsNoShow: 'Meetings no-show',
      openApplications: 'Open applications now',
      unassignedApplications: 'Open applications without counselor',
      depositsDueSoon: 'Deposits due within 14 days',
    },
    from: 'From',
    to: 'To',
    tz: 'Time zone',
  },
} as const;

export const applicationsCsv = (rows: ApplicationExportRow[], lang: Lang): string =>
  toCsv(
    [...T[lang].applications],
    rows.map((r) => [
      r.reference,
      STATUS_LABELS[lang][r.status] ?? r.status,
      r.student,
      r.email,
      r.nationality,
      r.program,
      label(LEVELS[lang], r.level),
      r.university,
      r.country,
      r.intake,
      r.counselor ?? T[lang].unassigned,
      r.submitted,
      r.offered,
      r.updated,
    ]),
  );

export const inquiriesCsv = (rows: InquiryExportRow[], lang: Lang): string =>
  toCsv(
    [...T[lang].inquiries],
    rows.map((r) => [
      r.reference,
      r.created,
      label(INQUIRY_STATUS[lang], r.status),
      label(SOURCES[lang], r.source),
      r.name,
      r.email,
      r.residence,
      r.destination,
      label(LEVELS[lang], r.level),
      r.assignee,
      r.student ? T[lang].yes : T[lang].no,
    ]),
  );

/** ملخص اللوحة كاملاً في جدول واحد: قسم، بند، قيمة، وقيمة إضافية حيث تلزم */
export const summaryCsv = (d: ReportDashboard, lang: Lang): string => {
  const t = T[lang];
  const s = t.sections;
  const out: unknown[][] = [
    [s.range, t.from, d.range.from, ''],
    [s.range, t.to, d.range.to, ''],
    [s.range, t.tz, d.range.tz, ''],
    ...Object.entries(d.kpis).map(([k, v]) => [s.kpis, t.kpis[k as keyof typeof t.kpis], v, '']),
    ...d.funnel.map((f) => [s.funnel, FUNNEL[lang][f.stage], f.count, '']),
    ...d.byStatus.map((r) => [s.status, STATUS_LABELS[lang][r.status] ?? r.status, r.count, '']),
    ...d.monthly.map((m) => [s.monthly, m.month, m.submitted, `${m.offers} / ${m.inquiries}`]),
    ...d.byCountry.map((r) => [s.country, r.code, r.count, '']),
    ...d.topUniversities.map((u) => [
      s.university,
      lang === 'ar' ? u.nameAr : u.nameEn,
      u.count,
      u.offers,
    ]),
    ...d.byCounselor.map((c) => [
      s.counselor,
      c.name ?? t.unassigned,
      c.open,
      `${c.submitted} / ${c.offers}`,
    ]),
    ...d.inquiriesBySource.map((r) => [s.source, label(SOURCES[lang], r.source), r.count, '']),
    ...d.inquiriesByStatus.map((r) => [
      s.inquiryStatus,
      label(INQUIRY_STATUS[lang], r.status),
      r.count,
      '',
    ]),
  ];
  return toCsv([...t.summary], out);
};
