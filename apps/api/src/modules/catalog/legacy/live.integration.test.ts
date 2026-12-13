import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../../db/index.js';
import { startTestPg, type TestPg } from '../../../test/pg.js';
import { importLegacyCatalog } from './import.js';
import {
  importLiveCatalog,
  LEGACY_EXPORT_SQL,
  mapField,
  mapLevel,
  parseDurationMonths,
  parseTuition,
  type LiveExport,
} from './live.js';

let pgEnv: TestPg;
let owner: Db;

beforeAll(async () => {
  pgEnv = await startTestPg();
  owner = createDb(pgEnv.ownerUrl, 2);
});
afterAll(async () => {
  await owner?.destroy();
  await pgEnv?.stop();
});

describe('تحويل قيم الموقع القديم', () => {
  it('المدة والرسوم والمرحلة والمجال', () => {
    expect(parseDurationMonths('3 سنوات')).toBe(36);
    expect(parseDurationMonths('سنة واحدة')).toBe(12);
    expect(parseDurationMonths('سنتان')).toBe(24);
    expect(parseDurationMonths('18 months')).toBe(18);
    expect(parseDurationMonths('٤ سنوات')).toBe(48);
    expect(parseDurationMonths('')).toBeNull();
    expect(parseTuition('£26,500')).toBe(26500);
    expect(parseTuition('A$44,000 - A$50,000')).toBe(44000);
    expect(parseTuition('مجاني')).toBeNull();
    expect(mapLevel('master')).toBe('master');
    expect(mapLevel('masters')).toBe('master');
    expect(mapLevel(null)).toBe('bachelor');
    expect(mapField('medicine')).toBe('medicine');
    expect(mapField('pharmacy')).toBe('health');
    expect(mapField('dance')).toBe('other');
  });

  it('ملف التصدير في tools يطابق الاستعلام في الكود', async () => {
    const file = await readFile(
      fileURLToPath(new URL('../../../../../../tools/legacy/export-catalog.sql', import.meta.url)),
      'utf8',
    );
    expect(file).toContain(LEGACY_EXPORT_SQL);
  });

  it('الاستعلام يعمل على مخطط الموقع القديم', async () => {
    // مخطط مصغّر من server/db/reset_and_init.sql في مستودع Afaq
    await owner.transaction().execute(async (trx) => {
      const { sql } = await import('kysely');
      await sql`create schema legacy`.execute(trx);
      await sql`set local search_path = legacy`.execute(trx);
      await sql`create table countries (id serial primary key, code varchar(10))`.execute(trx);
      await sql`create table universities (id serial primary key, country_id int, name_ar text,
        name_en text, city_ar text, city_en text, details_ar text, details_en text, ranking int,
        featured boolean, website_url text)`.execute(trx);
      await sql`create table majors (id serial primary key, university_id int, name_ar text,
        name_en text, category text, degree_level text, duration text, annual_tuition text)`.execute(
        trx,
      );
      await sql`insert into countries (code) values ('uk')`.execute(trx);
      await sql`insert into universities (country_id, name_ar, name_en) values (1, 'أ', 'A')`.execute(
        trx,
      );
      const out = await sql<{ json: LiveExport }>`${sql.raw(LEGACY_EXPORT_SQL)} as json`.execute(
        trx,
      );
      // CamelCasePlugin يحوّل المفاتيح هنا فقط؛ psql على الخادم يعطي country_code
      expect(out.rows[0]!.json.universities[0]).toMatchObject({ countryCode: 'uk', nameEn: 'A' });
      expect(out.rows[0]!.json.majors).toEqual([]);
      await sql`drop schema legacy cascade`.execute(trx);
    });
  });
});

describe('أمر import-legacy-live', () => {
  it('يضيف الجديد مسودات ويتخطى الموجود والدول غير المدعومة، وآمن للتكرار', async () => {
    await importLegacyCatalog(owner);
    const data: LiveExport = {
      universities: [
        {
          id: 1,
          country_code: 'uk',
          name_ar: 'جامعة مانشستر',
          name_en: 'University of Manchester',
          city_ar: 'مانشستر',
          city_en: 'Manchester',
          details_ar: 'نص قديم',
          details_en: 'old',
          ranking: 28,
          featured: true,
          website_url: 'https://www.manchester.ac.uk',
        },
        {
          id: 7,
          country_code: 'new_zealand',
          name_ar: 'جامعة فيكتوريا في ويلينغتون',
          name_en: 'Victoria University of Wellington',
          city_ar: 'ويلينغتون',
          city_en: 'Wellington',
          details_ar: 'جامعة في العاصمة',
          details_en: 'University in the capital',
          ranking: 0,
          featured: false,
          website_url: 'javascript:alert(1)',
        },
        {
          id: 8,
          country_code: 'canada',
          name_ar: 'جامعة تورونتو',
          name_en: 'University of Toronto',
          city_ar: null,
          city_en: null,
          details_ar: null,
          details_en: null,
          ranking: 21,
          featured: false,
          website_url: null,
        },
      ],
      majors: [
        {
          id: 1,
          university_id: 1,
          name_ar: 'علوم الحاسب والذكاء الاصطناعي',
          name_en: 'Computer Science & AI',
          category: 'computing',
          degree_level: 'bachelor',
          duration: '3 سنوات',
          annual_tuition: '£26,500',
        },
        {
          id: 20,
          university_id: 1,
          name_ar: 'ماجستير الهندسة الكيميائية',
          name_en: 'Chemical Engineering MSc',
          category: 'engineering',
          degree_level: 'master',
          duration: 'سنة واحدة',
          annual_tuition: '£31,000',
        },
        {
          id: 21,
          university_id: 7,
          name_ar: 'العلاقات الدولية',
          name_en: 'International Relations',
          category: 'social sciences',
          degree_level: 'bachelor',
          duration: '3 سنوات',
          annual_tuition: 'NZ$36,000',
        },
      ],
    };

    const r = await importLiveCatalog(owner, data);
    expect(r).toMatchObject({
      universitiesAdded: 1,
      universitiesSkipped: 1,
      programsAdded: 2,
      programsSkipped: 1,
    });
    expect(r.notes).toHaveLength(1);
    expect(r.notes[0]).toContain('Toronto');

    const vuw = await owner
      .selectFrom('universities')
      .selectAll()
      .where('slug', '=', 'victoria-university-of-wellington')
      .executeTakeFirstOrThrow();
    expect(vuw).toMatchObject({
      countryCode: 'NZ',
      website: null,
      worldRanking: null,
      isPublished: false,
    });
    const ir = await owner
      .selectFrom('programs')
      .selectAll()
      .where('universityId', '=', vuw.id)
      .executeTakeFirstOrThrow();
    expect(ir).toMatchObject({
      field: 'social_sciences',
      durationMonths: 36,
      tuitionFee: 36000,
      currency: 'NZD',
      isPublished: false,
    });
    const manchester = await owner
      .selectFrom('universities')
      .select(['descriptionEn'])
      .where('slug', '=', 'university-of-manchester')
      .executeTakeFirstOrThrow();
    expect(manchester.descriptionEn).not.toBe('old');

    const again = await importLiveCatalog(owner, data);
    expect(again.universitiesAdded + again.programsAdded).toBe(0);
  });
});
