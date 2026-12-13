/**
 * أوامر تشغيلية تعمل بحساب مالك القاعدة (MIGRATE_DATABASE_URL):
 *   node dist/cli.js post-migrate            يفعّل دور afaq_app بكلمة APP_DB_PASSWORD
 *   node dist/cli.js create-admin <email> <full name>
 *       ينشئ مدير نظام بكلمة مرور مؤقتة تُطبع مرة واحدة ويجب تغييرها عند أول دخول
 *   node dist/cli.js import-legacy-catalog [--publish]
 *       يضيف جامعات الموقع القديم وتخصصاته (مسودات افتراضياً)، ولا يلمس الموجود بالمعرّف نفسه
 *   node dist/cli.js seed-site-content [--publish] [--images <dir>]
 *       يملأ فقرات الرئيسية والوجهات والصفحات والمقالين وأوصاف الجامعات (مسودات افتراضياً)،
 *       ويرفع الصور من المجلد إن أُعطي؛ لا يكتب فوق ما عدّله الموظفون
 *   node dist/cli.js import-legacy-live <export.json> [--publish]
 *       يضيف جامعات وتخصصات قاعدة الموقع القديم الحي (ملف من tools/legacy/export-catalog.sql)
 *   node dist/cli.js fetch-commons-images <dir>
 *       ينزّل صور الجامعات والوجهات بترخيص مفتوح من Wikimedia Commons إلى المجلد مع credits.json
 */
import { sql } from 'kysely';
import { createDb } from './db/index.js';
import { withActor } from './db/context.js';
import { hashPassword } from './modules/identity/password.js';
import { generateTempPassword } from './modules/identity/tokens.js';
import { importLegacyCatalog } from './modules/catalog/legacy/import.js';
import { seedSiteContent } from './modules/content/seed/seed.js';
import { fetchCommonsImages } from './modules/content/seed/commons.js';
import { importLiveCatalog, readLiveExport } from './modules/catalog/legacy/live.js';

const fail = (msg: string): never => {
  console.error(msg);
  process.exit(1);
};

const ownerUrl = process.env['MIGRATE_DATABASE_URL'] ?? process.env['DATABASE_URL'];
if (!ownerUrl) fail('MIGRATE_DATABASE_URL is required');

const [command, ...args] = process.argv.slice(2);
const db = createDb(ownerUrl!, 1);

try {
  if (command === 'post-migrate') {
    const password = process.env['APP_DB_PASSWORD'];
    if (!password || password.length < 16) fail('APP_DB_PASSWORD (16+ chars) is required');
    // كلمة المرور حرفية آمنة (sql.lit يهرّب العلامات)؛ ALTER ROLE لا يقبل معاملات
    await sql`alter role afaq_app with login password ${sql.lit(password!)}`.execute(db);
    console.log('afaq_app role ready');
  } else if (command === 'create-admin') {
    const [email, ...nameParts] = args;
    const fullName = nameParts.join(' ').trim();
    if (!email || !/^[^@\s]+@[^@\s]+$/.test(email) || !fullName) {
      fail('usage: create-admin <email> <full name>');
    }
    const temp = generateTempPassword();
    await withActor(db, { kind: 'system' }, async ({ trx }) => {
      const user = await trx
        .insertInto('users')
        .values({
          kind: 'staff',
          email: email!.toLowerCase(),
          fullName,
          phone: null,
          passwordHash: await hashPassword(temp),
          mustChangePassword: true,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const role = await trx
        .selectFrom('roles')
        .select('id')
        .where('key', '=', 'admin')
        .where('isSystem', '=', true)
        .executeTakeFirstOrThrow();
      await trx.insertInto('userRoles').values({ userId: user.id, roleId: role.id }).execute();
    });
    console.log(`admin created: ${email}\ntemporary password (shown once): ${temp}`);
  } else if (command === 'import-legacy-catalog') {
    const r = await importLegacyCatalog(db, { publish: args.includes('--publish') });
    console.log(
      `universities: ${r.universitiesAdded} added, ${r.universitiesSkipped} already present\n` +
        `programs: ${r.programsAdded} added, ${r.programsSkipped} already present`,
    );
  } else if (command === 'seed-site-content') {
    const i = args.indexOf('--images');
    const imagesDir = i >= 0 ? args[i + 1] : undefined;
    if (i >= 0 && !imagesDir) fail('usage: seed-site-content [--publish] [--images <dir>]');
    const r = await seedSiteContent(db, { publish: args.includes('--publish'), imagesDir });
    console.log(
      `blocks: ${r.blocksFilled} filled, ${r.blocksSkipped} already written\n` +
        `pages/articles: ${r.postsAdded} added, ${r.postsSkipped} already present\n` +
        `universities: ${r.universitiesUpdated} updated, ${r.universitiesSkipped} unchanged\n` +
        `settings: ${r.settingsFilled} fields filled\n` +
        `images: ${r.imagesAttached} attached${r.creditsPage ? ', credits page updated' : ''}` +
        r.imagesSkipped.map((s) => `\n  skipped ${s}`).join(''),
    );
  } else if (command === 'import-legacy-live') {
    const file = args.find((a) => !a.startsWith('--'));
    if (!file) fail('usage: import-legacy-live <export.json> [--publish]');
    const r = await importLiveCatalog(db, await readLiveExport(file!), {
      publish: args.includes('--publish'),
    });
    console.log(
      `universities: ${r.universitiesAdded} added, ${r.universitiesSkipped} already present\n` +
        `programs: ${r.programsAdded} added, ${r.programsSkipped} already present` +
        r.notes.map((n) => `\n  ${n}`).join(''),
    );
  } else if (command === 'fetch-commons-images') {
    const [dir] = args;
    if (!dir) fail('usage: fetch-commons-images <dir>');
    const r = await fetchCommonsImages(dir!, { log: (m) => console.log(m) });
    console.log(`downloaded: ${r.downloaded.length}, missing: ${r.missing.join(', ') || 'none'}`);
  } else {
    fail(
      'commands: post-migrate | create-admin <email> <full name> | import-legacy-catalog [--publish]' +
        ' | import-legacy-live <export.json> [--publish]' +
        ' | seed-site-content [--publish] [--images <dir>] | fetch-commons-images <dir>',
    );
  }
} finally {
  await db.destroy();
}
