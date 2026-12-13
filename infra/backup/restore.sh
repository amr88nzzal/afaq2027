#!/usr/bin/env bash
# استعادة فعلية: يفك نسخة مشفّرة ويستبدل بها القاعدة (ثم ملفات التخزين إن وُجدت).
# ⚠️ يحذف بيانات القاعدة الحالية. أوقف api قبله (docker compose stop api)، ثم شغّل migrate بعده.
#
# الاستعمال: restore.sh --yes [الطابع الزمني 20261206T020000Z | latest]
# المتغيرات: PG* (حساب المالك)، BACKUP_DIR، BACKUP_PASSPHRASE_FILE، FILES_DIR (اختياري)
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/backups}"
FILES_DIR="${FILES_DIR:-/data/uploads}"
: "${BACKUP_PASSPHRASE_FILE:?حدّد BACKUP_PASSPHRASE_FILE}"
[ "${1:-}" = "--yes" ] || { echo "يلزم --yes للتأكيد: هذا الأمر يستبدل القاعدة الحالية" >&2; exit 2; }
shift
want="${1:-latest}"

if [ "$want" = "latest" ]; then
  src="$(ls -1 "$BACKUP_DIR"/db-*.dump.enc 2>/dev/null | sort -r | head -n 1)"
else
  src="$BACKUP_DIR/db-$want.dump.enc"
fi
[ -n "$src" ] && [ -f "$src" ] || { echo "FAIL: لا نسخة للاستعادة ($want)" >&2; exit 2; }
ts="$(basename "$src" | sed -E 's/^db-(.*)\.dump\.enc$/\1/')"

manifest="$BACKUP_DIR/manifest-$ts.sha256"
if [ -f "$manifest" ]; then
  ( cd "$BACKUP_DIR" && sha256sum --check --quiet "$(basename "$manifest")" ) \
    || { echo "FAIL: بصمة النسخة لا تطابق (تلف أو عبث)" >&2; exit 3; }
  echo "بصمة SHA-256 سليمة"
else
  echo "تنبيه: لا ملف بصمة لهذه النسخة" >&2
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
dec() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$BACKUP_PASSPHRASE_FILE"; }

dec <"$src" >"$work/db.dump" || { echo "FAIL: فك التشفير (عبارة خاطئة أو ملف تالف)" >&2; exit 4; }
pg_restore --list "$work/db.dump" >/dev/null || { echo "FAIL: ملف النسخة غير صالح" >&2; exit 5; }

files_src="$BACKUP_DIR/files-$ts.tgz.enc"
if [ -f "$files_src" ]; then
  dec <"$files_src" >"$work/files.tgz" || { echo "FAIL: فك تشفير الملفات" >&2; exit 4; }
  tar -tzf "$work/files.tgz" >/dev/null || { echo "FAIL: أرشيف الملفات تالف" >&2; exit 5; }
fi

echo "استعادة القاعدة من $ts …"
# تفريغ كل المخططات غير النظامية ليطابق الناتج النسخة تماماً (لا جداول دخيلة)، ثم الاستعادة
PGOPTIONS="-c client_min_messages=warning" psql -qAt -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
do $$
declare s text;
begin
  for s in select nspname from pg_namespace
           where nspname not like 'pg\_%' and nspname <> 'information_schema' loop
    execute format('drop schema %I cascade', s);
  end loop;
  create schema public;
end $$;
SQL
# دور التطبيق على مستوى الخادم: يُنشأ إن كانت الاستعادة على خادم جديد (كلمته يضبطها migrate لاحقاً)
psql -qAt -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'afaq_app') then
    create role afaq_app nologin;
  end if;
  execute format('grant connect on database %I to afaq_app', current_database());
end $$;
SQL
pg_restore --dbname="${PGDATABASE:?}" --no-owner --exit-on-error "$work/db.dump"

if [ -f "$work/files.tgz" ]; then
  echo "استعادة الملفات…"
  mkdir -p "$FILES_DIR"
  find "$FILES_DIR" -mindepth 1 -delete
  tar -C "$FILES_DIR" -xzf "$work/files.tgz"
fi
echo "اكتملت الاستعادة من $ts. شغّل migrate (يعيد كلمة دور afaq_app وصلاحياته) ثم ابدأ api."
