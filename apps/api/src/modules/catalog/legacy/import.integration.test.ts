import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../../db/index.js';
import { startTestPg, type TestPg } from '../../../test/pg.js';
import { LEGACY_UNIVERSITIES } from './data.js';
import { importLegacyCatalog } from './import.js';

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

const programCount = LEGACY_UNIVERSITIES.reduce((n, u) => n + u.programs.length, 0);

describe('استيراد كتالوج الموقع القديم', () => {
  it('يضيف مسودات، والتكرار لا يضيف ولا يكتب فوق تعديل الموظف', async () => {
    // جامعة أنشأها الموظف قبل الاستيراد بالمعرّف نفسه: تبقى كما هي وتُضاف تخصصاتها
    await owner
      .insertInto('universities')
      .values({
        countryCode: 'GB',
        slug: 'university-of-manchester',
        nameAr: 'مانشستر (معدّلة)',
        nameEn: 'Manchester (edited)',
        isPublished: true,
      })
      .execute();
    const first = await importLegacyCatalog(owner);
    expect(first).toEqual({
      universitiesAdded: LEGACY_UNIVERSITIES.length - 1,
      universitiesSkipped: 1,
      programsAdded: programCount,
      programsSkipped: 0,
    });
    const again = await importLegacyCatalog(owner);
    expect(again.universitiesAdded + again.programsAdded).toBe(0);

    const manchester = await owner
      .selectFrom('universities')
      .selectAll()
      .where('slug', '=', 'university-of-manchester')
      .executeTakeFirstOrThrow();
    expect(manchester.nameEn).toBe('Manchester (edited)');
    const published = await owner
      .selectFrom('universities')
      .select('slug')
      .where('isPublished', '=', true)
      .execute();
    expect(published.map((d) => d.slug)).toEqual(['university-of-manchester']);

    const cs = await owner
      .selectFrom('programs')
      .selectAll()
      .where('universityId', '=', manchester.id)
      .where('slug', '=', 'computer-science-and-ai')
      .executeTakeFirstOrThrow();
    expect(cs).toMatchObject({
      tuitionFee: 26500,
      currency: 'GBP',
      durationMonths: 36,
      intakes: [9, 1],
      isPublished: false,
    });
  });

  it('النشر: الجامعات وتخصصات القاعدة القديمة، والتخصصات المقدَّرة تبقى مسودات', async () => {
    await owner.deleteFrom('programs').execute();
    await owner.deleteFrom('universities').execute();
    await importLegacyCatalog(owner, { publish: true });
    const rows = await owner
      .selectFrom('programs')
      .select(['slug', 'isPublished', 'tuitionFee'])
      .execute();
    expect(rows.filter((r) => r.isPublished).every((r) => r.tuitionFee !== null)).toBe(true);
    expect(rows.find((r) => r.slug === 'mba')?.isPublished).toBe(false);
    const unpublished = await owner
      .selectFrom('universities')
      .select('id')
      .where('isPublished', '=', false)
      .execute();
    expect(unpublished).toEqual([]);
  });
});
