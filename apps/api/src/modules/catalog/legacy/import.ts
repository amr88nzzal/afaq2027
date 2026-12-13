import type { Db } from '../../../db/index.js';
import { withActor } from '../../../db/context.js';
import { CURRENCY_OF, LEGACY_UNIVERSITIES, type LegacyUniversity } from './data.js';

export type LegacyImportResult = {
  universitiesAdded: number;
  universitiesSkipped: number;
  programsAdded: number;
  programsSkipped: number;
};

/**
 * يضيف جامعات الموقع القديم وتخصصاته. آمن للتكرار: ما يوجد بالمعرّف نفسه (slug) لا يُلمس،
 * فلا يُكتب فوق تعديلات الموظفين. الافتراضي مسودات تُراجع وتُنشر من لوحة الإدارة؛
 * publish ينشر الجامعات وتخصصات قاعدة الموقع القديم، أما «التخصصات الأبرز» المقدَّرة فتبقى مسودات.
 */
export const importLegacyCatalog = async (
  db: Db,
  opts: { publish?: boolean; data?: LegacyUniversity[] } = {},
): Promise<LegacyImportResult> => {
  const publish = opts.publish ?? false;
  const result: LegacyImportResult = {
    universitiesAdded: 0,
    universitiesSkipped: 0,
    programsAdded: 0,
    programsSkipped: 0,
  };
  await withActor(db, { kind: 'system' }, async ({ trx }) => {
    for (const u of opts.data ?? LEGACY_UNIVERSITIES) {
      const inserted = await trx
        .insertInto('universities')
        .values({
          countryCode: u.countryCode,
          slug: u.slug,
          nameAr: u.nameAr,
          nameEn: u.nameEn,
          cityAr: u.cityAr,
          cityEn: u.cityEn,
          website: u.website,
          descriptionAr: u.descriptionAr,
          descriptionEn: u.descriptionEn,
          worldRanking: u.worldRanking,
          isPublished: publish,
          isFeatured: u.isFeatured,
        })
        .onConflict((oc) => oc.column('slug').doNothing())
        .returning('id')
        .executeTakeFirst();
      if (inserted) result.universitiesAdded += 1;
      else result.universitiesSkipped += 1;
      // التخصصات تُضاف أيضاً لجامعة أنشأها الموظفون بالمعرّف نفسه
      const { id: universityId } = await trx
        .selectFrom('universities')
        .select('id')
        .where('slug', '=', u.slug)
        .executeTakeFirstOrThrow();
      for (const p of u.programs) {
        const added = await trx
          .insertInto('programs')
          .values({
            universityId,
            slug: p.slug,
            nameAr: p.nameAr,
            nameEn: p.nameEn,
            level: p.level,
            field: p.field,
            durationMonths: p.durationMonths ?? null,
            intakes: u.intakes,
            tuitionFee: p.tuitionFee ?? null,
            currency: p.tuitionFee === undefined ? null : CURRENCY_OF[u.countryCode],
            isPublished: publish && p.source === 'db',
          })
          .onConflict((oc) => oc.columns(['universityId', 'slug']).doNothing())
          .returning('id')
          .executeTakeFirst();
        if (added) result.programsAdded += 1;
        else result.programsSkipped += 1;
      }
    }
  });
  return result;
};
