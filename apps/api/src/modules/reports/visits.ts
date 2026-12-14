import { sql } from 'kysely';
import { parsePublicPath, type MetricRow, type ReportQuery, type VisitsReport } from '@afaq/shared';
import type { Ctx } from '../../db/context.js';
import { loadSettings } from '../content/site.js';
import { num, type UmamiClient, type UmamiPoint } from './umami.js';

const dayMs = 86_400_000;

const rows = (points: UmamiPoint[] | undefined, limit = 10): MetricRow[] =>
  (points ?? [])
    .filter((p) => p && typeof p.x === 'string' && p.x !== '')
    .slice(0, limit)
    .map((p) => ({ key: p.x.slice(0, 300), count: num(p.y) }));

/** حدود الفترة بالمللي ثانية: من بداية يوم from إلى نهاية يوم to بالمنطقة tz (كما في باقي التقارير) */
const bounds = async (ctx: Ctx, q: ReportQuery) => {
  const r = await sql<{ lo: string; hi: string }>`
    select extract(epoch from ((${q.from}::date)::timestamp at time zone ${q.tz})) * 1000 as lo,
           extract(epoch from ((${q.to}::date + 1)::timestamp at time zone ${q.tz})) * 1000 - 1 as hi
  `.execute(ctx.trx);
  const { lo, hi } = r.rows[0]!;
  return { startAt: Math.round(Number(lo)), endAt: Math.round(Number(hi)) };
};

/** أسماء التخصصات لمسارات صفحاتها (/universities/u/programs/p و/en/...) تحت RLS */
const programNames = async (ctx: Ctx, metrics: MetricRow[]) => {
  const parsed = metrics.map((m) => {
    const p = parsePublicPath(m.key);
    return p?.route.name === 'program' ? p.route : null;
  });
  const pairs = parsed.filter((p): p is NonNullable<typeof p> => !!p);
  const names = pairs.length
    ? await ctx.trx
        .selectFrom('programs as p')
        .innerJoin('universities as u', 'u.id', 'p.universityId')
        .select([
          'u.slug as uni',
          'p.slug',
          'p.nameAr',
          'p.nameEn',
          'u.nameAr as uAr',
          'u.nameEn as uEn',
        ])
        .where((eb) =>
          eb.or(
            pairs.map((x) => eb.and([eb('u.slug', '=', x.university), eb('p.slug', '=', x.slug)])),
          ),
        )
        .execute()
    : [];
  const byKey = new Map(names.map((n) => [`${n.uni}/${n.slug}`, n]));
  // المسار العربي والإنجليزي للتخصص نفسه يُجمعان في صف واحد
  const merged = new Map<string, VisitsProgram>();
  metrics.forEach((m, i) => {
    const route = parsed[i];
    if (!route) return;
    const key = `${route.university}/${route.slug}`;
    const n = byKey.get(key);
    const prev = merged.get(key);
    if (prev) prev.count += m.count;
    else
      merged.set(key, {
        key: `/universities/${route.university}/programs/${route.slug}`,
        count: m.count,
        nameAr: n?.nameAr ?? null,
        nameEn: n?.nameEn ?? null,
        universityAr: n?.uAr ?? null,
        universityEn: n?.uEn ?? null,
      });
  });
  return [...merged.values()].sort((a, b) => b.count - a.count).slice(0, 10);
};
type VisitsProgram = Extract<VisitsReport, { configured: true }>['programs'][number];

/**
 * يبني قسم الزيارات من Umami للفترة نفسها التي تعرضها التقارير. القياس المطفأ أو غير المضبوط
 * يرد configured=false (لا خطأ)، وتعذّر Umami يرد 502 برمز واضح.
 */
export const buildVisitsReport = async (
  ctx: Ctx,
  q: ReportQuery,
  client: UmamiClient | null,
): Promise<VisitsReport> => {
  const settings = (await loadSettings(ctx)).analytics;
  const websiteId = settings.umamiWebsiteId;
  if (!settings.enabled || !websiteId) return { configured: false, reason: 'disabled' };
  if (!client) return { configured: false, reason: 'no_api_key' };

  const { startAt, endAt } = await bounds(ctx, q);
  const days = Math.round((endAt + 1 - startAt) / dayMs);
  const unit = days > 92 ? 'month' : 'day';
  const range = { startAt: String(startAt), endAt: String(endAt) };
  const prevRange = { startAt: String(startAt - days * dayMs), endAt: String(startAt - 1) };
  const metric = (type: string, limit: number, extra: Record<string, string> = {}) =>
    client.metrics(websiteId, { ...range, type, limit: String(limit), ...extra });

  const [
    stats,
    prev,
    series,
    pages,
    programPaths,
    referrers,
    utmSources,
    utmCampaigns,
    countries,
    devices,
    events,
  ] = await Promise.all([
    client.stats(websiteId, range),
    client.stats(websiteId, prevRange),
    client.pageviews(websiteId, { ...range, unit, timezone: q.tz }),
    metric('path', 10),
    metric('path', 50, { search: '/programs/' }),
    metric('referrer', 10),
    metric('utmSource', 10),
    metric('utmCampaign', 10),
    metric('country', 10),
    metric('device', 6),
    metric('event', 20),
  ]);

  const visits = num(stats['visits']);
  const totals = {
    visitors: num(stats['visitors']),
    visits,
    pageviews: num(stats['pageviews']),
  };
  const sessions = new Map((series.sessions ?? []).map((p) => [p.x, num(p.y)]));
  const cut = unit === 'month' ? 7 : 10;

  return {
    configured: true,
    range: { from: q.from, to: q.to, tz: q.tz },
    totals: {
      ...totals,
      bounceRate: visits > 0 ? Math.round((num(stats['bounces']) / visits) * 1000) / 10 : null,
      avgVisitSeconds: visits > 0 ? Math.round(num(stats['totaltime']) / visits) : null,
      previous: {
        visitors: num(prev['visitors']),
        visits: num(prev['visits']),
        pageviews: num(prev['pageviews']),
      },
    },
    series: (series.pageviews ?? []).map((p) => ({
      date: String(p.x).slice(0, cut),
      pageviews: num(p.y),
      visitors: sessions.get(p.x) ?? 0,
    })),
    pages: rows(pages),
    programs: await programNames(ctx, rows(programPaths, 50)),
    referrers: rows(referrers),
    utmSources: rows(utmSources),
    utmCampaigns: rows(utmCampaigns),
    countries: rows(countries),
    devices: rows(devices, 6),
    events: rows(events, 20),
  };
};
