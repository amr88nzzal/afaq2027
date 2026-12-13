#!/usr/bin/env bash
# استعادة تجريبية: يفك آخر نسخة (أو الملف المعطى) إلى قاعدة مؤقتة ويتحقق من سلامتها ثم يحذفها.
# نجاحه هو الدليل الوحيد على أن النسخة صالحة؛ تشغّله خدمة backup أسبوعياً.
#
# الاستعمال: restore-verify.sh [مسار db-*.dump.enc]
# المتغيرات: PG* (حساب بصلاحية CREATEDB)، BACKUP_DIR، BACKUP_PASSPHRASE_FILE،
#            EXPECT_MIN_MIGRATION (اختياري: ترحيل يجب أن يكون مطبَّقاً)
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/backups}"
: "${BACKUP_PASSPHRASE_FILE:?حدّد BACKUP_PASSPHRASE_FILE}"
src="${1:-$(ls -1 "$BACKUP_DIR"/db-*.dump.enc 2>/dev/null | sort -r | head -n 1)}"
[ -n "$src" ] && [ -f "$src" ] || { echo "FAIL: لا نسخة للاستعادة" >&2; exit 2; }

ts="$(basename "$src" | sed -E 's/^db-(.*)\.dump\.enc$/\1/')"
manifest="$(dirname "$src")/manifest-$ts.sha256"
if [ -f "$manifest" ]; then
  ( cd "$(dirname "$src")" && sha256sum --check --quiet "$(basename "$manifest")" ) \
    || { echo "FAIL: بصمة النسخة لا تطابق (تلف أو عبث)" >&2; exit 3; }
  echo "بصمة SHA-256 سليمة"
else
  echo "تنبيه: لا ملف بصمة لهذه النسخة" >&2
fi

scratch="restore_verify_$(date -u +%s)_$$"
work="$(mktemp -d)"
cleanup() { psql -d postgres -qAtc "drop database if exists \"$scratch\" with (force)" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT

dec() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$BACKUP_PASSPHRASE_FILE"; }
dec <"$src" >"$work/db.dump" || { echo "FAIL: فك التشفير (عبارة خاطئة أو ملف تالف)" >&2; exit 4; }

files_src="$(dirname "$src")/files-$ts.tgz.enc"
if [ -f "$files_src" ]; then
  dec <"$files_src" | tar -tzf - >/dev/null || { echo "FAIL: أرشيف المستندات تالف" >&2; exit 5; }
  echo "أرشيف المستندات سليم"
fi

psql -d postgres -qAtc "create database \"$scratch\"" >/dev/null
pg_restore --dbname="$scratch" --no-owner --exit-on-error "$work/db.dump" \
  || { echo "FAIL: pg_restore" >&2; exit 5; }

q() { psql -d "$scratch" -qAtc "$1"; }
tables="$(q "select count(*) from information_schema.tables where table_schema = 'public'")"
migs="$(q "select count(*) from pgmigrations")"
last="$(q "select name from pgmigrations order by id desc limit 1")"
staff="$(q "select count(*) from users where kind = 'staff'")"
students="$(q "select count(*) from users where kind = 'student'")"
apps="$(q "select count(*) from applications")"
echo "الجداول: $tables · الترحيلات: $migs (آخرها $last)"
echo "الموظفون: $staff · الطلاب: $students · الطلبات: $apps"
[ "$tables" -ge 20 ] || { echo "FAIL: عدد الجداول غير معقول" >&2; exit 6; }
[ "$staff" -ge 1 ] || { echo "FAIL: لا موظفين في النسخة (لا مدير يدخل بعد الاستعادة)" >&2; exit 7; }
# سياسات RLS والصلاحيات جزء من النسخة: بدونها يتوقف التطبيق أو ينكشف العزل
rls="$(q "select count(*) from pg_class where relname in ('users','applications','documents') and relrowsecurity")"
[ "$rls" = "3" ] || { echo "FAIL: RLS غير مفعّل على الجداول الحساسة" >&2; exit 8; }
grants="$(q "select count(*) from information_schema.role_table_grants where grantee = 'afaq_app'")"
[ "$grants" -gt 0 ] || { echo "FAIL: لا صلاحيات لدور afaq_app في النسخة" >&2; exit 8; }
orphans="$(q "select count(*) from applications a where not exists (select 1 from users u where u.id = a.student_id)")"
[ "$orphans" = "0" ] || { echo "FAIL: طلبات بلا طالب ($orphans)" >&2; exit 8; }
if [ -n "${EXPECT_MIN_MIGRATION:-}" ]; then
  [ "$(q "select count(*) from pgmigrations where name = '$EXPECT_MIN_MIGRATION'")" = "1" ] \
    || { echo "FAIL: الترحيل $EXPECT_MIN_MIGRATION غير موجود في النسخة" >&2; exit 9; }
fi
echo "PASS: الاستعادة التجريبية ناجحة ($ts)"
