#!/usr/bin/env bash
# النسخ الاحتياطي خارج السيرفر: تشفير (AES-256) ثم رفع لتخزين S3 (Cloudflare R2 أو AWS S3 أو Backblaze B2 أو Wasabi…)
#   bash scripts/backup-offsite.sh list                 ← النسخ الموجودة خارج السيرفر
#   bash scripts/backup-offsite.sh get db-2026-12-16-0300.sql.gz   ← تنزيل وفك تشفير نسخة إلى /root/backups
#   (push يستدعيه backup.sh تلقائياً)
# الإعدادات في .env فقط (لا تُكتب في المستودع أبداً):
#   BACKUP_S3_ENDPOINT  BACKUP_S3_BUCKET  BACKUP_S3_ACCESS_KEY  BACKUP_S3_SECRET_KEY  [BACKUP_S3_REGION]
#   BACKUP_PASSPHRASE   ← كلمة سر التشفير: احتفظ بنسخة منها خارج السيرفر، بدونها لا يمكن فتح النسخ
set -euo pipefail
cd "$(dirname "$0")/.."
source .env
: "${BACKUP_S3_BUCKET:?BACKUP_S3_BUCKET غير مضبوط في .env}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE غير مضبوط في .env}"
DIR=/root/backups
KEEP_DAYS=${BACKUP_OFFSITE_DAYS:-30}

export RCLONE_CONFIG_OFF_TYPE=s3
export RCLONE_CONFIG_OFF_PROVIDER=${BACKUP_S3_PROVIDER:-Other}
export RCLONE_CONFIG_OFF_ENDPOINT=${BACKUP_S3_ENDPOINT:-}
export RCLONE_CONFIG_OFF_REGION=${BACKUP_S3_REGION:-auto}
export RCLONE_CONFIG_OFF_ACCESS_KEY_ID=${BACKUP_S3_ACCESS_KEY:-}
export RCLONE_CONFIG_OFF_SECRET_ACCESS_KEY=${BACKUP_S3_SECRET_KEY:-}
export RCLONE_CONFIG_OFF_NO_CHECK_BUCKET=true
export BACKUP_PASSPHRASE
# rclone من صورة Docker الرسمية (لا يُثبَّت شيء على السيرفر). المفاتيح تمرّ كمتغيرات بيئة لا في سطر الأمر
rc() {
  docker run --rm -v "$DIR:/data" \
    -e RCLONE_CONFIG_OFF_TYPE -e RCLONE_CONFIG_OFF_PROVIDER -e RCLONE_CONFIG_OFF_ENDPOINT -e RCLONE_CONFIG_OFF_REGION \
    -e RCLONE_CONFIG_OFF_ACCESS_KEY_ID -e RCLONE_CONFIG_OFF_SECRET_ACCESS_KEY -e RCLONE_CONFIG_OFF_NO_CHECK_BUCKET \
    rclone/rclone:1.68 "$@"
}
REMOTE="off:$BACKUP_S3_BUCKET/ngt-backups"

case "${1:-}" in
  push)
    shift
    for f in "$@"; do
      openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -in "$f" -out "$f.enc"
      rc copyto "/data/$(basename "$f").enc" "$REMOTE/$(basename "$f").enc" --s3-no-check-bucket
      rm -f "$f.enc"
    done
    rc delete "$REMOTE" --min-age "${KEEP_DAYS}d" || true
    ;;
  list)
    rc lsl "$REMOTE" | sort -k2,3
    ;;
  get)
    NAME=${2:?اكتب اسم النسخة، مثال: db-2026-12-16-0300.sql.gz}
    rc copyto "$REMOTE/$NAME.enc" "/data/$NAME.enc"
    openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$DIR/$NAME.enc" -out "$DIR/$NAME"
    rm -f "$DIR/$NAME.enc"
    echo "✅ $DIR/$NAME — للاسترجاع: bash scripts/restore.sh $DIR/$NAME"
    ;;
  *) echo "الاستخدام: bash scripts/backup-offsite.sh list | get <اسم النسخة>"; exit 1 ;;
esac
