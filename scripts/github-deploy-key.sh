#!/usr/bin/env bash
# تجهيز السيرفر قبل جعل مستودع GitHub خاصاً: مفتاح نشر «للقراءة فقط» خاص بهذا المستودع
#   1) bash scripts/github-deploy-key.sh          ← ينشئ المفتاح ويطبع الجزء العام لإضافته في GitHub
#   2) أضفه في GitHub: Settings ← Deploy keys ← Add deploy key (بدون تفعيل Allow write access)
#   3) bash scripts/github-deploy-key.sh --switch ← يحوّل السيرفر لاستخدام المفتاح ويتأكد أنه يعمل
#   4) بعدها فقط اجعل المستودع خاصاً من GitHub: Settings ← General ← Danger Zone ← Change visibility
set -euo pipefail
cd "$(dirname "$0")/.."
KEY=/root/.ssh/ngt_deploy
REPO=$(git remote get-url origin | sed -E 's#^(https://github.com/|git@[^:]+:)##; s#\.git$##')
mkdir -p /root/.ssh && chmod 700 /root/.ssh
if [ ! -f "$KEY" ]; then
  ssh-keygen -t ed25519 -N "" -C "ngt-server-deploy" -f "$KEY" >/dev/null
fi
if ! grep -q "Host github-ngt" /root/.ssh/config 2>/dev/null; then
  printf '\nHost github-ngt\n  HostName github.com\n  User git\n  IdentityFile %s\n  IdentitiesOnly yes\n' "$KEY" >> /root/.ssh/config
  chmod 600 /root/.ssh/config
fi
ssh-keyscan -t ed25519 github.com 2>/dev/null >> /root/.ssh/known_hosts && sort -u -o /root/.ssh/known_hosts /root/.ssh/known_hosts

if [ "${1:-}" = "--switch" ]; then
  if git ls-remote "git@github-ngt:$REPO.git" HEAD >/dev/null 2>&1; then
    git remote set-url origin "git@github-ngt:$REPO.git"
    echo "✅ السيرفر يسحب التحديثات الآن بمفتاح النشر. يمكنك جعل المستودع خاصاً."
  else
    echo "❌ المفتاح لم يُقبل بعد — تأكد أنك أضفته في Deploy keys للمستودع $REPO"; exit 1
  fi
else
  echo "انسخ السطر التالي وأضفه في GitHub ← $REPO ← Settings ← Deploy keys ← Add deploy key"
  echo "(اسمه: NGT server — واترك Allow write access غير مفعّل)"
  echo
  cat "$KEY.pub"
  echo
  echo "بعد الإضافة شغّل:  bash scripts/github-deploy-key.sh --switch"
fi
