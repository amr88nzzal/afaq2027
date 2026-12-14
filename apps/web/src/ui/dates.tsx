import { DateInput, DatesProvider, DateTimePicker } from '@mantine/dates';
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import arLocale from 'dayjs/locale/ar';
import 'dayjs/locale/en-gb';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

dayjs.extend(customParseFormat);
// العربية بأسماء الأشهر العربية وأرقام لاتينية كبقية الواجهة (لغة dayjs «ar» تحوّل الأرقام إلى ٠١٢)
const arLatn: Record<string, unknown> = { ...arLocale, name: 'ar-latn' };
delete arLatn.preparse;
delete arLatn.postformat;
dayjs.locale(arLatn as unknown as ILocale, undefined, true);

/** صيغة العرض الموحّدة: يوم/شهر/سنة في اللغتين (لا صيغة المتصفح الأمريكية شهر/يوم) */
export const DATE_FORMAT = 'DD/MM/YYYY';
export const DATE_TIME_FORMAT = 'DD/MM/YYYY HH:mm';

/** يغلّف التطبيق: لغة التقويم وبداية الأسبوع (السبت بالعربية، الاثنين بالإنجليزية) */
export const AppDatesProvider = ({ children }: { children: ReactNode }) => {
  const { i18n } = useTranslation();
  const ar = i18n.language === 'ar';
  return (
    <DatesProvider settings={{ locale: ar ? 'ar-latn' : 'en-gb', firstDayOfWeek: ar ? 6 : 1 }}>
      {children}
    </DatesProvider>
  );
};

/** نص مكتوب يدوياً بصيغة يوم/شهر/سنة (أو YYYY-MM-DD) إلى قيمة التاريخ */
export const parseDateText = (text: string): string | null => {
  const v = text.trim();
  for (const f of [DATE_FORMAT, 'D/M/YYYY', 'YYYY-MM-DD']) {
    const d = dayjs(v, f, true);
    if (d.isValid()) return d.format('YYYY-MM-DD');
  }
  return null;
};

type Common = {
  label: string;
  description?: string;
  required?: boolean;
  error?: ReactNode;
};

/**
 * خانة تاريخ بتقويم وكتابة يدوية. القيمة كما يرسلها الخادم ويستقبلها: YYYY-MM-DD أو null.
 * Date field shown as DD/MM/YYYY; the value stays an ISO date string.
 */
export const DateField = ({
  value,
  onChange,
  min,
  max,
  clearable = true,
  defaultDate,
  ...rest
}: Common & {
  /** الشهر الذي يفتح عليه التقويم حين لا قيمة (مثل تاريخ الميلاد: قبل 18 سنة) */
  defaultDate?: string;
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  min?: string;
  max?: string;
  clearable?: boolean;
}) => {
  const { t } = useTranslation();
  return (
    <DateInput
      {...rest}
      clearButtonProps={{ 'aria-label': t('actions.clearValue') }}
      value={value || null}
      onChange={(v) => onChange(v ? dayjs(v).format('YYYY-MM-DD') : null)}
      valueFormat={DATE_FORMAT}
      dateParser={(text) => parseDateText(text)}
      placeholder={DATE_FORMAT.toLowerCase()}
      defaultDate={defaultDate}
      minDate={min || undefined}
      maxDate={max || undefined}
      clearable={clearable && !rest.required}
      classNames={{ input: 'ltr-value' }}
    />
  );
};

/** قيمة datetime-local (YYYY-MM-DDTHH:mm) إلى قيمة Mantine والعكس */
const toPicker = (v: string): string | null =>
  v ? dayjs(v, 'YYYY-MM-DDTHH:mm').format('YYYY-MM-DD HH:mm:ss') : null;
const fromPicker = (v: string | null): string => (v ? dayjs(v).format('YYYY-MM-DDTHH:mm') : '');

/**
 * تاريخ ووقت بالتوقيت المحلي. القيمة بصيغة datetime-local كما كانت الخانة الأصلية (YYYY-MM-DDTHH:mm)
 * أو '' فارغة، فلا يتغير شيء في تحويلها إلى ISO عند الإرسال.
 */
export const DateTimeField = ({
  value,
  onChange,
  clearable = true,
  ...rest
}: Common & {
  value: string;
  onChange: (value: string) => void;
  clearable?: boolean;
}) => {
  const { t } = useTranslation();
  return (
    <DateTimePicker
      {...rest}
      clearButtonProps={{ 'aria-label': t('actions.clearValue') }}
      value={toPicker(value)}
      onChange={(v) => onChange(fromPicker(v))}
      valueFormat={DATE_TIME_FORMAT}
      placeholder={DATE_TIME_FORMAT.toLowerCase()}
      clearable={clearable && !rest.required}
      classNames={{ input: 'ltr-value' }}
    />
  );
};
