#!/usr/bin/env bash
# المهام المجدولة على السيرفر (يُستدعى من install.sh و update.sh، وتكراره آمن):
#   نسخة احتياطية يومية الساعة 3 الفجر + اختبار استرجاع أسبوعي يوم الجمعة الساعة 4 الفجر
set -euo pipefail
cd "$(dirname "$0")/.."
B="0 3 * * * cd $(pwd) && bash scripts/backup.sh >> /var/log/admin-backup.log 2>&1"
R="0 4 * * 5 cd $(pwd) && bash scripts/restore-check.sh >> /var/log/admin-backup.log 2>&1"
( { crontab -l 2>/dev/null || true; } | { grep -v -e 'scripts/backup.sh' -e 'scripts/restore-check.sh' || true; }; echo "$B"; echo "$R" ) | crontab -
