import { useQuery } from '@tanstack/react-query';
import {
  isValidTimeZone,
  shiftDays,
  type ReportDashboard,
  type ReportExport,
  type VisitsReport,
} from '@afaq/shared';
import { api, downloadFile } from '../../api/client';

/** منطقة المتصفح الزمنية (تُرسل للخادم ليحسب حدود الأيام والأشهر محلياً) */
export const browserTimeZone = (): string => {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return tz && isValidTimeZone(tz) ? tz : 'UTC';
};

/** تاريخ اليوم المحلي بصيغة YYYY-MM-DD */
export const localToday = (): string => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export const REPORT_PRESETS = ['30', '90', 'year', 'custom'] as const;
export type ReportPreset = (typeof REPORT_PRESETS)[number];

export type ReportRange = { from: string; to: string };

export const presetRange = (preset: Exclude<ReportPreset, 'custom'>, today = localToday()) =>
  preset === 'year'
    ? { from: `${today.slice(0, 4)}-01-01`, to: today }
    : { from: shiftDays(today, -(Number(preset) - 1)), to: today };

const params = (range: ReportRange, extra: Record<string, string> = {}) =>
  new URLSearchParams({ ...range, tz: browserTimeZone(), ...extra }).toString();

export const useDashboard = (range: ReportRange, enabled = true) =>
  useQuery({
    queryKey: ['admin', 'reports', range.from, range.to],
    queryFn: () => api.get<ReportDashboard>(`/api/v1/admin/reports/dashboard?${params(range)}`),
    enabled: enabled && range.from <= range.to,
  });

export const downloadReport = (report: ReportExport, range: ReportRange, lang: string) =>
  downloadFile(
    `/api/v1/admin/reports/export/${report}?${params(range, { lang: lang === 'en' ? 'en' : 'ar' })}`,
    `afaq-${report}-${range.from}_${range.to}.csv`,
  );

/** أرقام لاتينية في اللغتين (تطابق الجداول والملفات المصدّرة) */
export const fmt = (v: number | null | undefined): string =>
  v === null || v === undefined ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: 1 });

/** الزيارات من Umami للفترة نفسها (الخادم يسأل Umami بمفتاحه) */
export const useVisits = (range: ReportRange, enabled = true) =>
  useQuery({
    queryKey: ['admin', 'reports', 'visits', range.from, range.to],
    queryFn: () => api.get<VisitsReport>(`/api/v1/admin/reports/visits?${params(range)}`),
    enabled: enabled && range.from <= range.to,
    retry: false,
  });
