import { readFile } from 'node:fs/promises';
import {
  PROGRAM_LEVELS,
  STUDY_FIELDS,
  slugify,
  type ProgramLevel,
  type StudyField,
} from '@afaq/shared';
import type { Db } from '../../../db/index.js';
import { withActor } from '../../../db/context.js';
import { CURRENCY_OF } from './data.js';

/**
 * استيراد جامعات وتخصصات قاعدة الموقع القديم الحي (afaq.amrodev.com) دفعة واحدة، من ملف
 * JSON تصدّره LEGACY_EXPORT_SQL على حاوية afaq_postgres. يكمل import-legacy-catalog بما
 * أضافه الموظفون في الموقع القديم بعد آخر نسخة في المستودع. مسودات افتراضياً، ولا يلمس
 * جامعة أو تخصصاً موجوداً بالمعرّف نفسه.
 */
export const LEGACY_EXPORT_SQL = `select json_build_object(
  'universities', (select coalesce(json_agg(row_to_json(x)), '[]'::json) from (
    select u.id, c.code as country_code, u.name_ar, u.name_en, u.city_ar, u.city_en,
           u.details_ar, u.details_en, u.ranking, u.featured, u.website_url
    from universities u left join countries c on c.id = u.country_id order by u.id) x),
  'majors', (select coalesce(json_agg(row_to_json(m)), '[]'::json) from (
    select id, university_id, name_ar, name_en, category, degree_level, duration, annual_tuition
    from majors order by id) m))`;

type LiveUniversity = {
  id: number;
  country_code: string | null;
  name_ar: string;
  name_en: string;
  city_ar: string | null;
  city_en: string | null;
  details_ar: string | null;
  details_en: string | null;
  ranking: number | null;
  featured: boolean | null;
  website_url: string | null;
};

type LiveMajor = {
  id: number;
  university_id: number;
  name_ar: string;
  name_en: string;
  category: string | null;
  degree_level: string | null;
  duration: string | null;
  annual_tuition: string | null;
};

export type LiveExport = { universities: LiveUniversity[]; majors: LiveMajor[] };

export type LiveImportResult = {
  universitiesAdded: number;
  universitiesSkipped: number;
  programsAdded: number;
  programsSkipped: number;
  /** ما تعذّر استيراده وسببه (دولة غير مدعومة مثلاً) */
  notes: string[];
};

/** رموز الدول في الموقع القديم */
const COUNTRY: Record<string, 'GB' | 'AU' | 'NZ'> = {
  uk: 'GB',
  gb: 'GB',
  united_kingdom: 'GB',
  australia: 'AU',
  au: 'AU',
  new_zealand: 'NZ',
  newzealand: 'NZ',
  nz: 'NZ',
};

const FIELD_ALIASES: Record<string, StudyField> = {
  it: 'computing',
  technology: 'computing',
  'computer science': 'computing',
  pharmacy: 'health',
  nursing: 'health',
  'social sciences': 'social_sciences',
  design: 'arts',
  media: 'arts',
};

export const mapField = (category: string | null): StudyField => {
  const c = (category ?? '').trim().toLowerCase();
  if ((STUDY_FIELDS as readonly string[]).includes(c)) return c as StudyField;
  return FIELD_ALIASES[c] ?? 'other';
};

export const mapLevel = (level: string | null): ProgramLevel => {
  const l = (level ?? '').trim().toLowerCase();
  if ((PROGRAM_LEVELS as readonly string[]).includes(l)) return l as ProgramLevel;
  if (l === 'masters' || l === 'postgraduate') return 'master';
  if (l === 'doctorate') return 'phd';
  return 'bachelor';
};

const ARABIC_DIGITS = /[٠-٩]/g;

/** «3 سنوات» ← 36، «سنة واحدة» ← 12، «سنتان» ← 24، «18 months» ← 18 */
export const parseDurationMonths = (raw: string | null): number | null => {
  if (!raw) return null;
  const s = raw.replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660)).toLowerCase();
  if (/سنتان|سنتين/.test(s)) return 24;
  const n = Number(/(\d+(?:\.\d+)?)/.exec(s)?.[1] ?? (/سنة|year/.test(s) ? 1 : NaN));
  if (!Number.isFinite(n) || n <= 0) return null;
  const months = /شهر|أشهر|month/.test(s) ? n : n * 12;
  return months >= 1 && months <= 120 ? Math.round(months) : null;
};

/** «£26,500» ← 26500، «A$44,000» ← 44000؛ النطاق «30,000 - 40,000» يأخذ الحد الأدنى */
export const parseTuition = (raw: string | null): number | null => {
  if (!raw) return null;
  const m = /(\d[\d,.]*)/.exec(raw.replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660)));
  if (!m) return null;
  const n = Math.round(Number(m[1]!.replace(/,/g, '')));
  return Number.isFinite(n) && n > 0 && n <= 1_000_000 ? n : null;
};

const clip = (v: string | null, max: number) => (v ? v.trim().slice(0, max) || null : null);

export const readLiveExport = async (path: string): Promise<LiveExport> => {
  const data = JSON.parse(await readFile(path, 'utf8')) as Partial<LiveExport>;
  if (!Array.isArray(data.universities) || !Array.isArray(data.majors)) {
    throw new Error('invalid export: expected { universities: [], majors: [] }');
  }
  return { universities: data.universities, majors: data.majors };
};

export const importLiveCatalog = async (
  db: Db,
  data: LiveExport,
  opts: { publish?: boolean } = {},
): Promise<LiveImportResult> => {
  const publish = opts.publish ?? false;
  const r: LiveImportResult = {
    universitiesAdded: 0,
    universitiesSkipped: 0,
    programsAdded: 0,
    programsSkipped: 0,
    notes: [],
  };
  await withActor(db, { kind: 'system' }, async ({ trx }) => {
    for (const u of data.universities) {
      const country = COUNTRY[(u.country_code ?? '').trim().toLowerCase()];
      const slug = slugify(u.name_en ?? '');
      if (!country || !slug) {
        r.notes.push(
          `skipped university "${u.name_en}": country "${u.country_code}" not supported`,
        );
        continue;
      }
      const website = u.website_url && /^https?:\/\//i.test(u.website_url) ? u.website_url : null;
      const ranking = u.ranking && u.ranking >= 1 && u.ranking <= 5000 ? u.ranking : null;
      const added = await trx
        .insertInto('universities')
        .values({
          countryCode: country,
          slug,
          nameAr: u.name_ar.trim().slice(0, 200),
          nameEn: u.name_en.trim().slice(0, 200),
          cityAr: clip(u.city_ar, 100),
          cityEn: clip(u.city_en, 100),
          website: website?.slice(0, 500) ?? null,
          descriptionAr: clip(u.details_ar, 5000),
          descriptionEn: clip(u.details_en, 5000),
          worldRanking: ranking,
          isFeatured: Boolean(u.featured),
          isPublished: publish,
        })
        .onConflict((oc) => oc.column('slug').doNothing())
        .returning('id')
        .executeTakeFirst();
      if (added) r.universitiesAdded += 1;
      else r.universitiesSkipped += 1;
      const { id: universityId } = await trx
        .selectFrom('universities')
        .select('id')
        .where('slug', '=', slug)
        .executeTakeFirstOrThrow();

      for (const m of data.majors.filter((x) => x.university_id === u.id)) {
        const pslug = slugify(m.name_en ?? '');
        if (!pslug) {
          r.notes.push(`skipped program "${m.name_ar}" (no English name)`);
          continue;
        }
        const fee = parseTuition(m.annual_tuition);
        const ok = await trx
          .insertInto('programs')
          .values({
            universityId,
            slug: pslug,
            nameAr: m.name_ar.trim().slice(0, 200),
            nameEn: m.name_en.trim().slice(0, 200),
            level: mapLevel(m.degree_level),
            field: mapField(m.category),
            durationMonths: parseDurationMonths(m.duration),
            tuitionFee: fee,
            currency: fee === null ? null : CURRENCY_OF[country],
            isPublished: publish,
          })
          .onConflict((oc) => oc.columns(['universityId', 'slug']).doNothing())
          .returning('id')
          .executeTakeFirst();
        if (ok) r.programsAdded += 1;
        else r.programsSkipped += 1;
      }
    }
  });
  return r;
};
