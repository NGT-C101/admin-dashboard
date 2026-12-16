#!/usr/bin/env bash
# اختبار استرجاع أسبوعي: يسترجع آخر نسخة في قاعدة مؤقتة منفصلة ويقارن أعداد السجلات بالقاعدة الحالية ثم يحذفها
# لا يلمس البيانات الحقيقية. النتيجة تظهر في صفحة «النسخ الاحتياطي» بالإعدادات
set -euo pipefail
cd "$(dirname "$0")/.."
source .env
DIR=/root/backups
OPS=uploads/.ops
mkdir -p "$OPS"
LAST=$(ls -1t "$DIR"/db-*.sql.gz 2>/dev/null | head -n 1 || true)
PSQL="docker compose exec -T db psql -v ON_ERROR_STOP=1 -q -At -U $POSTGRES_USER"
write() { printf '{"at":"%s","ok":%s,"file":"%s","tables":%s,"detail":"%s"}\n' "$(date -u +%FT%TZ)" "$1" "$(basename "${LAST:-}")" "${2:-0}" "$3" > "$OPS/restore-check.json"; }
if [ -z "$LAST" ]; then write false 0 "لا توجد نسخة احتياطية على السيرفر"; echo "❌ لا توجد نسخة"; exit 1; fi

$PSQL -d postgres -c "DROP DATABASE IF EXISTS restore_check WITH (FORCE);" -c "CREATE DATABASE restore_check;"
trap '$PSQL -d postgres -c "DROP DATABASE IF EXISTS restore_check WITH (FORCE);" >/dev/null 2>&1 || true' EXIT
if ! gunzip -c "$LAST" | $PSQL -d restore_check >/dev/null 2>"$OPS/restore-check.err"; then
  write false 0 "فشل تحميل النسخة: $(tail -n 1 "$OPS/restore-check.err" | tr -d '"\\' | cut -c1-150)"; echo "❌ فشل الاسترجاع"; exit 1
fi
TABLES=$($PSQL -d restore_check -c "select count(*) from information_schema.tables where table_schema='public'")
DETAIL=""; OK=true
for t in User Client Transaction Invoice Employee Document; do
  B=$($PSQL -d restore_check -c "select count(*) from \"$t\"" 2>/dev/null || echo "؟")
  L=$($PSQL -d admin_dashboard -c "select count(*) from \"$t\"" 2>/dev/null || echo "؟")
  DETAIL="$DETAIL$t: $B/$L، "
  # النسخة أقدم من القاعدة الحالية بساعات: المهم ألا تكون فارغة أو ناقصة بشكل كبير
  if [ "$B" = "؟" ] || { [ "$L" -gt 0 ] && [ "$B" -eq 0 ]; }; then OK=false; fi
done
rm -f "$OPS/restore-check.err"
write "$OK" "$TABLES" "${DETAIL%، }"
echo "$([ "$OK" = true ] && echo ✅ || echo ❌) اختبار الاسترجاع: $TABLES جدول — ${DETAIL%، }"
