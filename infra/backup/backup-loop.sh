#!/usr/bin/env bash
# مشغّل النسخ الاحتياطي: نسخة يومية عند BACKUP_HOUR_UTC، واستعادة تجريبية أسبوعية (VERIFY_WEEKDAY، 7 = الأحد).
# يكتب $BACKUP_DIR/status.json (يقرؤه الـ API ليظهر في /health/ready ويطلق التنبيه عند الفشل أو التأخر).
#   الأوامر اليدوية: docker compose ... exec backup /opt/backup/run.sh backup|verify
set -uo pipefail
BACKUP_DIR="${BACKUP_DIR:-/backups}"
HOUR="$((10#${BACKUP_HOUR_UTC:-02}))"
VDAY="${VERIFY_WEEKDAY:-7}"
STATUS="$BACKUP_DIR/status.json"
SCRIPTS="${BACKUP_SCRIPTS:-/opt/backup}"
mkdir -p "$BACKUP_DIR"
chmod 755 "$BACKUP_DIR"

now_iso() { date -u +%FT%TZ; }

# record <backup|verify> <ok|fail> <message>
record() {
  local cur='{}'
  [ -s "$STATUS" ] && cur="$(cat "$STATUS")"
  echo "$cur" | jq --arg k "$1" --arg r "$2" --arg at "$(now_iso)" --arg m "$3" \
    '.[$k] = {result:$r, at:$at, message:$m}
     | if $k == "backup" and $r == "ok" then .lastSuccessAt = $at else . end
     | if $k == "verify" and $r == "ok" then .lastVerifiedAt = $at else . end' \
    >"$STATUS.tmp" && chmod 644 "$STATUS.tmp" && mv "$STATUS.tmp" "$STATUS"
}

run() { # run <backup|verify>
  local out script="$SCRIPTS/backup.sh"
  [ "$1" = verify ] && script="$SCRIPTS/restore-verify.sh"
  if out="$("$script" 2>&1)"; then
    record "$1" ok "$(echo "$out" | tail -1)"; echo "$out"; return 0
  fi
  record "$1" fail "$(echo "$out" | tail -1)"; echo "$out" >&2; return 1
}

if [ "${1:-}" = "once" ]; then shift; run "${1:-backup}"; exit $?; fi

echo "مشغّل النسخ يعمل: يومياً $(printf '%02d' "$HOUR"):00 UTC، والتحقق أسبوعياً (اليوم $VDAY)."
while true; do
  today="$(date -u +%F)"
  if [ "$((10#$(date -u +%H)))" -ge "$HOUR" ] && [ "$(cat "$BACKUP_DIR/.last-run" 2>/dev/null)" != "$today" ]; then
    echo "$today" >"$BACKUP_DIR/.last-run"
    if run backup && [ "$(date -u +%u)" = "$VDAY" ]; then run verify || true; fi
  fi
  sleep 60
done
