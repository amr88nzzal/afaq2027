#!/usr/bin/env bash
# تشغيل يدوي يحدّث status.json كالمجدول: run.sh backup | run.sh verify
exec /opt/backup/backup-loop.sh once "${1:-backup}"
