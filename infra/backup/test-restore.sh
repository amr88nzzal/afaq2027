#!/usr/bin/env bash
# اختبار ذهاب وإياب على مخطط آفاق الحقيقي: ترحيل ← بيانات ← نسخة ← تحقق ← إتلاف ← استعادة ← مطابقة،
# ثم التأكد أن دور التطبيق afaq_app يعمل بعد الاستعادة (الصلاحيات وRLS جزء من النسخة)، ورفض العبارة الخاطئة والعبث.
# يحتاج PostgreSQL محلياً بحساب superuser (PGHOST/PGUSER/PGPASSWORD) وopenssl وjq وتثبيت pnpm للمستودع.
# الاستعمال: PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres infra/backup/test-restore.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
tmp="$(mktemp -d)"
db="rt_$(date +%s)_$$"
app_pw="rt-app-password-0123456789"
export PGDATABASE="$db" BACKUP_DIR="$tmp/backups" FILES_DIR="$tmp/uploads" BACKUP_PASSPHRASE_FILE="$tmp/pass"
cleanup() { PGDATABASE=postgres psql -qAtc "drop database if exists \"$db\" with (force)" >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap cleanup EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }

mkdir -p "$FILES_DIR/ab"; echo "encrypted-doc-v1" >"$FILES_DIR/ab/doc1"
openssl rand -base64 24 >"$BACKUP_PASSPHRASE_FILE"
PGDATABASE=postgres psql -qAtc "create database \"$db\"" >/dev/null
owner_url="postgresql://${PGUSER}:${PGPASSWORD}@${PGHOST:-localhost}:${PGPORT:-5432}/$db"
( cd "$repo/apps/api" && DATABASE_URL="$owner_url" node_modules/.bin/node-pg-migrate \
    -m migrations --migration-file-language sql -d DATABASE_URL up >/dev/null )
psql -qAt -v ON_ERROR_STOP=1 -c "alter role afaq_app with login password '$app_pw'" >/dev/null
psql -qAt -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into users (kind, email, full_name, password_hash) values
  ('staff', 'admin@rt.test', 'مدير', 'x'), ('student', 'sara@rt.test', 'سارة', 'x');
insert into applications (student_id, program_name_ar, program_name_en, program_level, university_name_ar,
  university_name_en, country_code, intake_year, intake_month, status)
select id, 'إدارة', 'MBA', 'master', 'ليدز', 'Leeds', 'GB', 2027, 9, 'submitted' from users where kind = 'student';
SQL

"$here/backup.sh" >/dev/null 2>&1 || fail "النسخ"
[ "$(ls "$BACKUP_DIR"/db-*.dump.enc | wc -l)" = 1 ] || fail "لا نسخة"
[ "$(ls "$BACKUP_DIR"/files-*.tgz.enc | wc -l)" = 1 ] || fail "لا أرشيف مستندات"
# الملفات مشفّرة: لا نص صريح من القاعدة فيها
! grep -q "sara@rt.test" "$BACKUP_DIR"/db-*.dump.enc || fail "النسخة غير مشفّرة"

"$here/restore-verify.sh" | tail -1 | grep -q PASS || fail "الاستعادة التجريبية"

# إتلاف: حذف بيانات وإضافة جدول دخيل وتغيير مستند
psql -qAt -c "delete from applications; delete from users where kind = 'student'; create table junk(x int);" >/dev/null
echo "corrupted" >"$FILES_DIR/ab/doc1"; echo "stray" >"$FILES_DIR/stray"

if "$here/restore.sh" >/dev/null 2>&1; then fail "قبل الاستعادة بلا --yes"; fi
"$here/restore.sh" --yes latest >/dev/null 2>&1 || fail "الاستعادة"
[ "$(psql -qAtc "select count(*) from users where kind = 'student'")" = 1 ] || fail "الطالب لم يُستعد"
[ "$(psql -qAtc 'select count(*) from applications')" = 1 ] || fail "الطلب لم يُستعد"
[ "$(psql -qAtc "select to_regclass('junk') is null")" = t ] || fail "بقي جدول دخيل"
[ "$(cat "$FILES_DIR/ab/doc1")" = "encrypted-doc-v1" ] || fail "المستند لم يُستعد"
[ ! -e "$FILES_DIR/stray" ] || fail "بقي ملف دخيل"

# دور التطبيق بعد الاستعادة: يتصل، وRLS يعزل (طالب يرى طلبه فقط، والزائر لا يرى شيئاً)
app_q() { PGUSER=afaq_app PGPASSWORD="$app_pw" psql -qAt -v ON_ERROR_STOP=1; }
sid="$(psql -qAtc "select id from users where kind = 'student'")"
as_student="begin;
select set_config('app.kind', 'student', true), set_config('app.user_id', '$sid', true);
select count(*) from applications;
commit;"
[ "$(echo "$as_student" | app_q | tail -1)" = 1 ] || fail "afaq_app لا يقرأ بعد الاستعادة"
[ "$(echo "select count(*) from applications;" | app_q)" = 0 ] || fail "RLS لا يعزل بعد الاستعادة"

# عبارة خاطئة ونسخة عابثة
echo wrong >"$tmp/pass2"
if BACKUP_PASSPHRASE_FILE="$tmp/pass2" "$here/restore.sh" --yes latest >/dev/null 2>&1; then fail "عبارة خاطئة قُبلت"; fi
f="$(ls "$BACKUP_DIR"/db-*.dump.enc)"; printf 'x' >>"$f"
if "$here/restore.sh" --yes latest >/dev/null 2>&1; then fail "نسخة عابثة قُبلت"; fi
if "$here/restore-verify.sh" >/dev/null 2>&1; then fail "التحقق قبل نسخة عابثة"; fi

# المشغّل يكتب status.json الذي يقرؤه الـ API (والفشل يُسجَّل fail)
BACKUP_SCRIPTS="$here" "$here/backup-loop.sh" once verify >/dev/null 2>&1 && fail "تحقق نسخة عابثة نجح"
jq -e '.verify.result == "fail" and (.lastSuccessAt | not)' "$BACKUP_DIR/status.json" >/dev/null || fail "status.json للفشل"
rm -f "$BACKUP_DIR"/db-*.dump.enc "$BACKUP_DIR"/manifest-*.sha256 "$BACKUP_DIR"/files-*.tgz.enc
BACKUP_SCRIPTS="$here" "$here/backup-loop.sh" once backup >/dev/null 2>&1 || fail "المشغّل"
jq -e '.backup.result == "ok" and (.lastSuccessAt | length > 0)' "$BACKUP_DIR/status.json" >/dev/null || fail "status.json"
echo "OK: النسخ والاستعادة على مخطط آفاق (قاعدة + مستندات + صلاحيات وRLS + رفض الخطأ والعبث + status.json)"
