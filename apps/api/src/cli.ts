/**
 * أوامر تشغيلية تعمل بحساب مالك القاعدة (MIGRATE_DATABASE_URL):
 *   node dist/cli.js post-migrate            يفعّل دور afaq_app بكلمة APP_DB_PASSWORD
 *   node dist/cli.js create-admin <email> <full name>
 *       ينشئ مدير نظام بكلمة مرور مؤقتة تُطبع مرة واحدة ويجب تغييرها عند أول دخول
 *   node dist/cli.js import-legacy-catalog [--publish]
 *       يضيف جامعات الموقع القديم وتخصصاته (مسودات افتراضياً)، ولا يلمس الموجود بالمعرّف نفسه
 */
import { sql } from 'kysely';
import { createDb } from './db/index.js';
import { withActor } from './db/context.js';
import { hashPassword } from './modules/identity/password.js';
import { generateTempPassword } from './modules/identity/tokens.js';
import { importLegacyCatalog } from './modules/catalog/legacy/import.js';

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
  } else {
    fail(
      'commands: post-migrate | create-admin <email> <full name> | import-legacy-catalog [--publish]',
    );
  }
} finally {
  await db.destroy();
}
