import type { AuditRow } from '@afaq/shared';
import type { TFunction } from 'i18next';
import { dateTimeText, intakeText, sizeText } from '../applications/format';
import { loc, monthName } from '../../pages/admin/catalog/format';

/**
 * يحوّل حدث تدقيق خام (قبل/بعد بصيغة JSON) إلى جمل مفهومة بلغة الواجهة.
 * لا يعرض رموزاً أو JSON: الحقول بتسميات مترجمة، والقيم منسّقة (تواريخ، قوائم ثابتة، أسماء بدل المعرّفات).
 */
export type AuditDescription = {
  /** اسم العنصر الذي وقع عليه الحدث (مستخدم، جامعة، صفحة...) إن عُرف */
  target: string | null;
  /** جمل التفاصيل بالترتيب؛ فارغة إن لم يكن هناك ما يُضاف */
  lines: string[];
};

type Obj = Record<string, unknown>;

const AUDIT = 'admin.audit';

/** حقول لا تفيد القارئ: معرّفات داخلية وطوابع تقنية */
const HIDDEN = new Set([
  'id',
  'createdAt',
  'updatedAt',
  'sequence',
  'sha256',
  'storageKey',
  'keyId',
  'permissionsVersion',
  'totpLastStep',
  'depositReminderAt',
  'reminderDayAt',
  'reminderHourAt',
]);

/** نصوص طويلة: يُذكر أنها عُدّلت دون عرضها */
const LONG_TEXT = new Set([
  'descriptionAr',
  'descriptionEn',
  'bodyAr',
  'bodyEn',
  'summaryAr',
  'summaryEn',
  'about',
  'message',
  'statement',
  'note',
]);

/** حقول تشغيل/إيقاف: الانتقال من فارغ إلى قيمة (أو false إلى true) جملة واحدة */
const FLAGS = new Set([
  'totpEnabledAt',
  'emailVerifiedAt',
  'erasureRequestedAt',
  'erasedAt',
  'invitedAt',
  'privacyAcceptedAt',
  'submittedAt',
  'mustChangePassword',
  'isPublished',
  'isActive',
  'isFeatured',
  'allowIndexing',
]);

/** حقول تحمل معرّفاً لعنصر آخر؛ الخادم يرسل أسماءها في refs */
const REF_FIELDS = new Set([
  'userId',
  'studentId',
  'counselorId',
  'assignedTo',
  'uploadedBy',
  'updatedBy',
  'createdBy',
  'roleId',
  'programId',
  'universityId',
  'applicationId',
  'inquiryId',
  'mediaId',
  'coverMediaId',
  'logoMediaId',
  'ogImageMediaId',
]);

const COUNTRY_FIELDS = new Set(['countryCode', 'nationality', 'residenceCountry', 'destination']);
const LEVEL_FIELDS = new Set(['level', 'programLevel', 'preferredLevel', 'studyLevel']);

/** القوائم الثابتة: الحقل ← بادئة مفاتيح الترجمة (بعضها يختلف حسب الكيان) */
const enumPrefix = (entity: string, field: string): string | null => {
  if (field === 'status') {
    if (entity === 'applications') return 'applications.statuses';
    if (entity === 'inquiries') return 'consultations.statuses';
    if (entity === 'meetings') return 'consultations.meetingStatuses';
    if (entity === 'users') return 'admin.users';
    return null;
  }
  if (field === 'kind' || field === 'uploadedByKind') {
    return entity === 'posts' ? `${AUDIT}.values` : 'admin.users';
  }
  if (LEVEL_FIELDS.has(field)) return 'catalog.levels';
  const map: Record<string, string> = {
    field: 'catalog.fields',
    studyMode: 'catalog.modes',
    category: 'applications.categories',
    gender: 'applications.genders',
    educationLevel: 'applications.educationLevels',
    englishTest: 'applications.englishTests',
    closeReason: 'consultations.closeReasons',
    source: 'consultations.sources',
    bookedBy: 'consultations.bookedBy',
    locale: `${AUDIT}.values`,
  };
  return map[field] ?? null;
};

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isEmpty = (v: unknown) => v === null || v === undefined || v === '';
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^(\d{2}):(\d{2})(?::\d{2})?$/;

const intlLocale = (lang: string) => (lang === 'en' ? 'en-GB' : 'ar');

/** تاريخ بلا وقت يُعرض بتوقيت UTC حتى لا يزحف يوماً حسب منطقة المتصفح */
const plainDate = (lang: string, value: string) =>
  new Intl.DateTimeFormat(intlLocale(lang), { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${value}T00:00:00Z`),
  );

const weekdayName = (lang: string, day: number) =>
  // 2027-01-03 يوم أحد؛ weekday في القاعدة 0=الأحد
  new Intl.DateTimeFormat(intlLocale(lang), { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2027, 0, 3 + day)),
  );

const regionName = (lang: string, code: string) => {
  try {
    return (
      new Intl.DisplayNames([intlLocale(lang)], { type: 'region', fallback: 'code' }).of(
        code.toUpperCase(),
      ) ?? code
    );
  } catch {
    return code;
  }
};

/** تسمية الحقل؛ حقل جديد بلا ترجمة يُعرض بكلمات مفصولة بدل اسمه البرمجي */
export const fieldLabel = (t: TFunction, field: string): string =>
  t(`${AUDIT}.fields.${field}`, {
    defaultValue: field
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/_/g, ' ')
      .toLowerCase(),
  });

type Ctx = { t: TFunction; lang: string; row: AuditRow };

const refName = ({ t, lang, row }: Ctx, id: string): string => {
  const ref = row.refs?.[id];
  return ref ? (lang === 'en' ? ref.en : ref.ar) : t(`${AUDIT}.values.unavailable`);
};

/** قيمة حقل منسّقة للعرض */
const formatValue = (c: Ctx, entity: string, field: string, v: unknown): string => {
  const { t, lang } = c;
  if (isEmpty(v)) return t(`${AUDIT}.values.empty`);
  if (typeof v === 'boolean') return t(`${AUDIT}.values.${v ? 'yes' : 'no'}`);
  if (REF_FIELDS.has(field) && typeof v === 'string') return refName(c, v);
  if (field === 'permission' && typeof v === 'string') {
    return t(`permissions.${v}`, { defaultValue: v });
  }
  if (field === 'weekday' && typeof v === 'number') return weekdayName(lang, v);
  if (field === 'intakeMonth' && typeof v === 'number') return monthName(lang, v);
  if (field === 'intakes' && Array.isArray(v)) {
    return v.map((m) => (typeof m === 'number' ? monthName(lang, m) : String(m))).join('، ');
  }
  if (field === 'sizeBytes' && typeof v === 'number') return sizeText(lang, v);
  if (COUNTRY_FIELDS.has(field) && typeof v === 'string' && /^[a-z]{2}$/i.test(v)) {
    return regionName(lang, v);
  }
  const prefix = enumPrefix(entity, field);
  if (prefix && typeof v === 'string') return t(`${prefix}.${v}`, { defaultValue: v });
  if (typeof v === 'number') {
    const grouping = !/year|ranking/i.test(field);
    return new Intl.NumberFormat(intlLocale(lang), { useGrouping: grouping }).format(v);
  }
  if (typeof v === 'string') {
    if (ISO_TIME.test(v) && !Number.isNaN(Date.parse(v))) return dateTimeText(lang, v);
    if (ISO_DATE.test(v)) return plainDate(lang, v);
    const clock = CLOCK.exec(v);
    if (clock) return `${clock[1]}:${clock[2]}`;
    return v.length > 120 ? `${v.slice(0, 117)}…` : v;
  }
  if (Array.isArray(v)) return v.map((x) => formatValue(c, entity, field, x)).join('، ');
  // كائن غير متوقع: أزواج «تسمية: قيمة» بدل JSON
  return Object.entries(v as Obj)
    .filter(([, x]) => !isEmpty(x))
    .map(([k, x]) => `${fieldLabel(t, k)}: ${formatValue(c, entity, k, x)}`)
    .join('، ');
};

/** جملة لتغيّر حقل واحد بين قبل وبعد */
const changeLine = (c: Ctx, entity: string, field: string, from: unknown, to: unknown) => {
  const { t } = c;
  if (FLAGS.has(field)) {
    const wasOn = !isEmpty(from) && from !== false;
    const isOn = !isEmpty(to) && to !== false;
    if (wasOn !== isOn) return t(`${AUDIT}.flags.${field}.${isOn ? 'on' : 'off'}`);
  }
  const label = fieldLabel(t, field);
  if (LONG_TEXT.has(field)) return t(`${AUDIT}.change.text`, { field: label });
  if (isEmpty(from)) {
    return t(`${AUDIT}.change.set`, { field: label, to: formatValue(c, entity, field, to) });
  }
  if (isEmpty(to)) {
    return t(`${AUDIT}.change.cleared`, {
      field: label,
      from: formatValue(c, entity, field, from),
    });
  }
  return t(`${AUDIT}.change.changed`, {
    field: label,
    from: formatValue(c, entity, field, from),
    to: formatValue(c, entity, field, to),
  });
};

const diffLines = (c: Ctx, entity: string, before: Obj, after: Obj): string[] => {
  const lines: string[] = [];
  for (const field of Object.keys({ ...before, ...after })) {
    if (HIDDEN.has(field) || same(before[field], after[field])) continue;
    // إعدادات الموقع: القيمة كائن، فتُقارن مفاتيحه واحداً واحداً
    if (isObj(before[field]) && isObj(after[field])) {
      lines.push(...diffLines(c, entity, before[field] as Obj, after[field] as Obj));
      continue;
    }
    lines.push(changeLine(c, entity, field, before[field], after[field]));
  }
  return lines;
};

/** حقول عنصر جديد (بلا الفارغ والطويل والمخفي) */
const createdLines = (c: Ctx, entity: string, data: Obj, skip: Set<string>): string[] =>
  Object.entries(data)
    .filter(
      ([k, v]) => !HIDDEN.has(k) && !LONG_TEXT.has(k) && !skip.has(k) && !isEmpty(v) && v !== false,
    )
    .filter(([, v]) => !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) =>
      c.t(`${AUDIT}.change.set`, { field: fieldLabel(c.t, k), to: formatValue(c, entity, k, v) }),
    );

/** الحقول التي تسمّي العنصر، فلا تتكرر في سطور التفاصيل */
const NAME_FIELDS = new Set([
  'nameAr',
  'nameEn',
  'titleAr',
  'titleEn',
  'fullName',
  'fileName',
  'originalName',
]);

/** اسم العنصر من بياناته أو من أسماء المعرّفات */
const targetOf = (c: Ctx, data: Obj): string | null => {
  const { lang, row } = c;
  const str = (k: string) => (typeof data[k] === 'string' ? (data[k] as string) : null);
  if (row.entityId && row.refs?.[row.entityId]) return refName(c, row.entityId);
  const named =
    loc(lang, str('nameAr'), str('nameEn')) || loc(lang, str('titleAr'), str('titleEn'));
  if (named) return named;
  if (row.entity === 'applications' || row.entity === 'inquiries') {
    const parts = [str('reference'), str('fullName')].filter(Boolean);
    if (parts.length) return parts.join(' · ');
  }
  if (row.entity === 'application_post_offer' && str('applicationId')) {
    return refName(c, str('applicationId')!);
  }
  if (row.entity === 'meetings' && str('startsAt')) {
    const who = str('counselorName');
    const when = dateTimeText(lang, str('startsAt')!);
    return who ? `${who} · ${when}` : when;
  }
  if (row.entity === 'site_settings' && str('key')) {
    return c.t(`${AUDIT}.settingGroups.${str('key')}`, { defaultValue: str('key')! });
  }
  if (
    (row.entity === 'counselor_availability' || row.entity === 'counselor_time_off') &&
    str('counselorId')
  ) {
    return refName(c, str('counselorId')!);
  }
  if (row.entity === 'user_roles' && str('userId')) return refName(c, str('userId')!);
  if (row.entity === 'role_permissions' && str('roleId')) return refName(c, str('roleId')!);
  return (
    str('fullName') ?? str('fileName') ?? str('originalName') ?? str('key') ?? str('code') ?? null
  );
};

/** جمل خاصة لجداول الربط والمواعيد والمستندات عند الإضافة والحذف */
const specialRowLines = (c: Ctx, data: Obj, inserted: boolean): string[] | null => {
  const { t, lang, row } = c;
  const f = (k: string) => formatValue(c, row.entity, k, data[k]);
  switch (row.entity) {
    case 'role_permissions':
      return [
        t(`${AUDIT}.summary.${inserted ? 'permissionGranted' : 'permissionRevoked'}`, {
          permission: f('permission'),
          role: f('roleId'),
        }),
      ];
    case 'user_roles':
      return [
        t(`${AUDIT}.summary.${inserted ? 'roleAssigned' : 'roleRemoved'}`, {
          role: f('roleId'),
          user: f('userId'),
        }),
      ];
    case 'counselor_availability':
      return [
        t(`${AUDIT}.summary.${inserted ? 'availabilityAdded' : 'availabilityRemoved'}`, {
          counselor: f('counselorId'),
          weekday: f('weekday'),
          start: f('startTime'),
          end: f('endTime'),
          tz: f('timezone'),
        }),
      ];
    case 'counselor_time_off':
      return [
        t(`${AUDIT}.summary.${inserted ? 'timeOffAdded' : 'timeOffRemoved'}`, {
          counselor: f('counselorId'),
          from: f('startsAt'),
          to: f('endsAt'),
        }),
      ];
    case 'documents': {
      const lines = [
        inserted
          ? t(`${AUDIT}.summary.documentUploaded`, {
              name: f('originalName'),
              category: f('category'),
              size: f('sizeBytes'),
            })
          : t(`${AUDIT}.summary.documentDeleted`, {
              name: f('originalName'),
              category: f('category'),
            }),
      ];
      if (inserted && data.applicationId) {
        lines.push(changeLine(c, row.entity, 'applicationId', null, data.applicationId));
      }
      return lines;
    }
    case 'applications':
      if (inserted && typeof data.intakeYear === 'number' && typeof data.intakeMonth === 'number') {
        return [
          ...createdLines(
            c,
            row.entity,
            data,
            new Set([
              'intakeYear',
              'intakeMonth',
              'programNameAr',
              'programNameEn',
              'universityNameAr',
              'universityNameEn',
            ]),
          ),
          t(`${AUDIT}.change.set`, {
            field: fieldLabel(t, 'intakeMonth'),
            to: intakeText(lang, data.intakeYear, data.intakeMonth),
          }),
        ];
      }
      return null;
    default:
      return null;
  }
};

/** جمل الأحداث الصريحة (دخول، تصدير، مسح...) من حمولتها الصغيرة */
const eventLines = (c: Ctx, after: Obj | null): string[] => {
  const { t, lang, row } = c;
  const hint = () => [t(`${AUDIT}.hints.${row.action}`, { defaultValue: '' })].filter(Boolean);
  if (!after) return hint();
  const portal = () => t(`${AUDIT}.portals.${after.kind === 'student' ? 'student' : 'staff'}`);
  const count = typeof after.failed === 'number' ? after.failed : null;
  switch (row.action) {
    case 'login':
      if (typeof after.mfa === 'string') {
        return [t(`${AUDIT}.summary.loginMfa`, { method: t(`${AUDIT}.mfaMethods.${after.mfa}`) })];
      }
      return hint();
    case 'login_failed':
      if (after.reason === 'unknown_account') {
        return [t(`${AUDIT}.summary.unknownAccount`, { portal: portal() })];
      }
      return count ? [t(`${AUDIT}.summary.wrongPassword`, { count })] : hint();
    case 'account_locked':
      return count ? [t(`${AUDIT}.summary.locked`, { count })] : hint();
    case 'mfa_failed':
      return count ? [t(`${AUDIT}.summary.wrongCode`, { count })] : hint();
    case 'password_reset_requested':
      return after.sent === false
        ? [t(`${AUDIT}.summary.resetUnknown`, { portal: portal() })]
        : hint();
    case 'export':
      if (row.entity === 'reports') {
        const day = (v: unknown) =>
          typeof v === 'string' && ISO_DATE.test(v) ? plainDate(lang, v) : '—';
        return [
          t(`${AUDIT}.summary.reportExport`, {
            report: t(`admin.reports.exports.${String(after.report)}`, {
              defaultValue: String(after.report),
            }),
            from: day(after.from),
            to: day(after.to),
            rows: new Intl.NumberFormat(intlLocale(lang)).format(Number(after.rows ?? 0)),
          }),
        ];
      }
      return hint();
    case 'erase':
      return [
        ...hint(),
        t(`${AUDIT}.summary.eraseCounts`, {
          applications: Number(after.applications ?? 0),
          documents: Number(after.documents ?? 0),
          inquiries: Number(after.inquiries ?? 0),
          meetings: Number(after.meetings ?? 0),
        }),
      ];
    default: {
      // حمولة غير معروفة لحدث جديد: أزواج «تسمية: قيمة» بعد التلميح
      const extra = Object.entries(after)
        .filter(([k, v]) => !HIDDEN.has(k) && !isEmpty(v))
        .map(([k, v]) =>
          t(`${AUDIT}.change.set`, {
            field: fieldLabel(t, k),
            to: formatValue(c, row.entity, k, v),
          }),
        );
      return [...hint(), ...extra];
    }
  }
};

const ROW_ACTIONS = new Set(['insert', 'update', 'delete']);

export const describeAudit = (row: AuditRow, t: TFunction, lang: string): AuditDescription => {
  const c: Ctx = { t, lang, row };
  const before = isObj(row.before) ? row.before : null;
  const after = isObj(row.after) ? row.after : null;
  // بعد مسح بيانات طالب تُستبدل الحمولة بـ {erased: true}
  if (before?.erased === true || after?.erased === true) {
    const target = row.entityId && row.refs?.[row.entityId] ? refName(c, row.entityId) : null;
    return { target, lines: [t(`${AUDIT}.summary.scrubbed`)] };
  }
  if (row.action === 'export' && row.entity === 'student_data') {
    return {
      target: row.entityId && row.refs?.[row.entityId] ? refName(c, row.entityId) : null,
      lines: [t(`${AUDIT}.summary.studentExport`)],
    };
  }
  if (!ROW_ACTIONS.has(row.action)) {
    const target = row.entityId && row.refs?.[row.entityId] ? refName(c, row.entityId) : null;
    return { target, lines: eventLines(c, after) };
  }
  const data = after ?? before ?? {};
  const target = targetOf(c, data);
  if (row.action === 'update') {
    const lines = diffLines(c, row.entity, before ?? {}, after ?? {});
    return { target, lines };
  }
  const inserted = row.action === 'insert';
  const special = specialRowLines(c, data, inserted);
  if (special) return { target, lines: special };
  return { target, lines: inserted ? createdLines(c, row.entity, data, NAME_FIELDS) : [] };
};
