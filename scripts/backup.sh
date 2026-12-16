#!/usr/bin/env bash
# نسخة احتياطية من قاعدة البيانات + المستندات (بيحتفظ بآخر 14 نسخة على السيرفر)
# ولو إعدادات BACKUP_S3_* موجودة في .env: بيرفع نسخة مشفّرة خارج السيرفر (scripts/backup-offsite.sh)
set -euo pipefail
cd "$(dirname "$0")/.."
source .env
DIR=/root/backups
OPS=uploads/.ops # حالة النسخ تقرأها المنصة (صفحة «النسخ الاحتياطي» في الإعدادات)
mkdir -p "$DIR" uploads "$OPS"
STAMP=$(date +%F-%H%M)
docker compose exec -T db pg_dump -U "$POSTGRES_USER" admin_dashboard | gzip > "$DIR/db-$STAMP.sql.gz"
tar czf "$DIR/files-$STAMP.tar.gz" --exclude=uploads/.ops uploads
for kind in db files; do
  ls -1t "$DIR"/$kind-*.gz 2>/dev/null | tail -n +15 | xargs -r rm --
done
echo "✅ $DIR/db-$STAMP.sql.gz"
echo "✅ $DIR/files-$STAMP.tar.gz"

OFF=off; OFF_ERR=""
if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
  if OUT=$(bash scripts/backup-offsite.sh push "$DIR/db-$STAMP.sql.gz" "$DIR/files-$STAMP.tar.gz" 2>&1); then
    OFF=ok; echo "✅ نسخة مشفّرة خارج السيرفر"
  else
    OFF=failed; OFF_ERR=$(echo "$OUT" | tail -n 1 | tr -d '"\\' | cut -c1-200); echo "❌ فشل الرفع خارج السيرفر: $OFF_ERR"
  fi
fi
printf '{"at":"%s","db":%s,"files":%s,"stamp":"%s","offsite":"%s","offsiteError":"%s"}\n' \
  "$(date -u +%FT%TZ)" "$(stat -c %s "$DIR/db-$STAMP.sql.gz")" "$(stat -c %s "$DIR/files-$STAMP.tar.gz")" \
  "$STAMP" "$OFF" "$OFF_ERR" > "$OPS/backup-status.json"
[ "$OFF" != failed ]
