# حاوية النسخ الاحتياطي: pg_dump/psql بنفس إصدار القاعدة + openssl + rclone (وجهة خارجية اختيارية)
ARG POSTGRES_IMAGE=postgres:18
FROM ${POSTGRES_IMAGE}
RUN apt-get update \
 && apt-get install -y --no-install-recommends rclone openssl ca-certificates jq curl \
 && rm -rf /var/lib/apt/lists/*
COPY infra/backup/backup.sh infra/backup/restore.sh infra/backup/restore-verify.sh infra/backup/backup-loop.sh infra/backup/run.sh /opt/backup/
RUN chmod +x /opt/backup/*.sh
ENTRYPOINT ["/opt/backup/backup-loop.sh"]
