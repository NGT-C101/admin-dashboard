#!/usr/bin/env bash
# تحديث المنصة لآخر نسخة على GitHub:   bash scripts/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/backup.sh || echo "⚠️ النسخة المحلية اتعملت لكن الرفع خارج السيرفر فشل — راجع صفحة النسخ الاحتياطي"   # نسخة احتياطية قبل أي تحديث
git pull
bash scripts/cron-setup.sh      # المهام المجدولة (النسخ اليومي + اختبار الاسترجاع الأسبوعي)
# ذاكرة تبديل (swap) 4 جيجا لو مش موجودة: بناء المنصة يحتاج ذاكرة أكثر من المتاحة أحياناً
if [ "$(awk '/SwapTotal/ {print $2}' /proc/meminfo)" -lt 1000000 ] && [ ! -f /swapfile ]; then
  if [ "$(df --output=avail -k / | tail -1)" -gt 10000000 ]; then
    echo "🧠 إضافة ذاكرة تبديل 4 جيجا لعملية البناء…"
    (fallocate -l 4G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=4096) && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile \
      && (grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab) || echo "⚠️ تعذّر إنشاء ذاكرة التبديل — نكمل بدونها"
  fi
fi
free -h | awk 'NR==2 {print "🧠 الذاكرة: " $2 " — التبديل: " (getline > 0 ? $2 : "0")}' || true
docker compose up -d --build
docker image prune -f >/dev/null
# بقايا البناء تتراكم مع كل تحديث (وصلت 55 ثم 38 جيجا): نمسحها كلها بعد كل تحديث — لا تلمس البيانات ولا قاعدة البيانات
docker builder prune -af >/dev/null || true
echo "✅ تم التحديث"
df -h / | awk 'NR==2 {print "💾 مساحة القرص: مستخدم " $3 " من " $2 " (" $5 ")، والمتاح " $4}'
