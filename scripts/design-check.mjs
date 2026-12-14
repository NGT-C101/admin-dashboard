#!/usr/bin/env node
// فحص الكود مقابل قواعد DESIGN.md (لا يحتاج تشغيل المنصة). يُشغَّل قبل أي رفع مع اختبار الدخان:
//   node scripts/design-check.mjs
// أخطاء تُفشل الفحص: حقل تاريخ من المتصفح بدل DateField / MonthField، وتحميل خطوط من Google، وأرقام عربية هندية في النص.
// تنبيه لا يُفشله: الإيموجي (موجود في رسائل وشاشة المكتب قبل هذه القاعدة).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|css)$/.test(n) ? [p] : [];
  });
}

const RULES = [
  { re: /type=["'](date|month|datetime-local)["']/, msg: "حقل تاريخ من المتصفح: استخدم DateField أو MonthField", fail: true },
  { re: /fonts\.(googleapis|gstatic)\.com/, msg: "تحميل خطوط من Google: الخطوط محفوظة داخل المنصة (@fontsource)", fail: true },
  { re: /\p{Extended_Pictographic}/u, msg: "إيموجي في الواجهة: الأيقونات من lucide-react", fail: false, strip: /[©®™↔→←↑↓⇄]/g },
  // تحويل ما يكتبه المستخدم بالأرقام العربية الهندية إلى لاتينية مسموح (السطر فيه النطاق [٠-٩] أو السلسلة ٠١٢…)
  { re: /[٠-٩]/, msg: "أرقام عربية هندية: الأرقام لاتينية (0-9)", fail: true, skip: /٠-٩|٠١٢٣/ },
];

const failures = [];
const warnings = new Map();
for (const file of walk(join(ROOT, "src"))) {
  const rel = relative(ROOT, file);
  readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    const code = line.trim();
    if (code.startsWith("//") || code.startsWith("*") || code.startsWith("{/*")) return; // التعليقات
    for (const r of RULES) {
      if (r.skip?.test(line) || !r.re.test(r.strip ? line.replace(r.strip, "") : line)) continue;
      if (r.fail) failures.push(`${rel}:${i + 1} — ${r.msg}`);
      else {
        const w = warnings.get(r.msg) ?? new Map();
        w.set(rel, (w.get(rel) ?? 0) + 1);
        warnings.set(r.msg, w);
      }
    }
  });
}

for (const [msg, files] of warnings) {
  const total = [...files.values()].reduce((a, b) => a + b, 0);
  const top = [...files].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([f, n]) => `${f} (${n})`);
  console.log(`تنبيه: ${msg} — ${total} سطراً في ${files.size} ملفاً. أكثرها:\n  ${top.join("\n  ")}`);
}
if (failures.length) {
  console.log(`\n✗ مخالفات لقواعد التصميم: ${failures.length}\n  ${failures.join("\n  ")}`);
  process.exitCode = 1;
} else {
  console.log("\n✓ لا مخالفات لقواعد التصميم.");
}
