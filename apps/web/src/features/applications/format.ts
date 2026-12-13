import type { ApplicationStatus } from '@afaq/shared';
import { monthName } from '../../pages/admin/catalog/format';

const locale = (lang: string) => (lang === 'en' ? 'en-GB' : 'ar');

export const dateText = (lang: string, value: string): string =>
  new Intl.DateTimeFormat(locale(lang), { dateStyle: 'medium' }).format(new Date(value));

export const dateTimeText = (lang: string, value: string): string =>
  new Intl.DateTimeFormat(locale(lang), { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );

export const intakeText = (lang: string, year: number, month: number): string =>
  `${monthName(lang, month)} ${new Intl.NumberFormat(locale(lang), { useGrouping: false }).format(year)}`;

export const sizeText = (lang: string, bytes: number): string => {
  const units = ['byte', 'kilobyte', 'megabyte'] as const;
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return new Intl.NumberFormat(locale(lang), {
    style: 'unit',
    unit: units[i],
    unitDisplay: 'short',
    maximumFractionDigits: i === 0 ? 0 : 1,
  }).format(value);
};

/** ألوان الحالات من لوحة الثيم فقط */
export const STATUS_COLORS: Record<ApplicationStatus, string> = {
  draft: 'gray',
  submitted: 'blue',
  under_review: 'cyan',
  action_required: 'orange',
  sent_to_university: 'indigo',
  conditional_offer: 'lime',
  unconditional_offer: 'teal',
  deposit_paid: 'grape',
  cas_issued: 'violet',
  visa_in_progress: 'yellow',
  visa_granted: 'teal',
  visa_refused: 'pink',
  enrolled: 'green',
  rejected: 'red',
  withdrawn: 'gray',
};

// رموز ISO 3166-1 للجنسية وبلد الإقامة؛ الأسماء من المتصفح (Intl.DisplayNames) بلا نص ثابت
const ISO_CODES =
  'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW'.split(
    ' ',
  );

export const countryOptions = (lang: string): { value: string; label: string }[] => {
  const names = new Intl.DisplayNames([locale(lang)], { type: 'region', fallback: 'code' });
  return ISO_CODES.map((code) => ({ value: code, label: names.of(code) ?? code })).sort((a, b) =>
    a.label.localeCompare(b.label, locale(lang)),
  );
};

export const countryName = (lang: string, code: string | null): string => {
  if (!code) return '—';
  try {
    return (
      new Intl.DisplayNames([locale(lang)], { type: 'region', fallback: 'code' }).of(code) ?? code
    );
  } catch {
    return code;
  }
};
