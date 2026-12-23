#!/usr/bin/env node
// فحص بصري تلقائي: يصوّر صفحات ثابتة ويقارنها بصور مرجعية بكسل ببكسل، ليكتشف أي تغيّر شكلي غير مقصود قبل الرفع.
//
// للقراءة فقط (عدا تسجيل الدخول) ويُشغَّل على نسخة محلية ببيانات تجريبية، والخادم يعمل على المنفذ 3000.
// الصور المرجعية والفروق تُحفظ في مجلدات مستثناة من git (.visual-baseline و .visual-diff).
//
//   node scripts/visual-check.mjs --update   ← حفظ الصور الحالية كمرجع (بعد مراجعتها بالعين)
//   node scripts/visual-check.mjs            ← مقارنة بالمرجع، ويفشل إن تغيّر أكثر من الحد
// متغيرات اختيارية: VISUAL_BASE_URL، SMOKE_EMAIL، SMOKE_PASSWORD، VISUAL_THRESHOLD (نسبة البكسلات المسموح بتغيّرها، الافتراضي 0.5)

import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { PNG } = require("pngjs");

const BASE = (process.env.VISUAL_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const EMAIL = process.env.SMOKE_EMAIL ?? "admin@company.com";
const PASSWORD = process.env.SMOKE_PASSWORD ?? "admin123";
const LIMIT = Number(process.env.VISUAL_THRESHOLD ?? 0.5);
const UPDATE = process.argv.includes("--update");
const BASE_DIR = join(process.cwd(), ".visual-baseline");
const DIFF_DIR = join(process.cwd(), ".visual-diff");

// صفحات قليلة التغيّر في البيانات (الرسوم والجداول المتغيّرة تُخفى بالقناع)
const PAGES = [
  ["login", "/login", false],
  ["design", "/design", true],
  ["home", "/", true],
  ["requests", "/requests/all", true],
  ["clients", "/clients/directory", true],
  ["account", "/account", true],
];
const VIEWPORTS = [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]];
// عناصر تتغيّر كل مرة (الوقت، العدادات الحية، الصور الشخصية) تُغطّى قبل المقارنة
const MASK = ["time", ".hdr-date", "[data-live]", ".fx-count", ".nx-clock", "img[src*='/photos/']", ".pt-hero", "#home-blocks"];

const freeze = `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}`;

function diff(a, b) {
  if (a.width !== b.width || a.height !== b.height) return { pct: 100, img: null };
  const out = new PNG({ width: a.width, height: a.height });
  let bad = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const d = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
    const hit = d > 48; // تجاهل فروق التنعيم البسيطة
    if (hit) bad++;
    const g = (a.data[i] + a.data[i + 1] + a.data[i + 2]) / 3;
    out.data[i] = hit ? 255 : g * 0.35 + 160; out.data[i + 1] = hit ? 0 : g * 0.35 + 160; out.data[i + 2] = hit ? 64 : g * 0.35 + 160; out.data[i + 3] = 255;
  }
  return { pct: (bad / (a.width * a.height)) * 100, img: out };
}

const browser = await chromium.launch();
mkdirSync(BASE_DIR, { recursive: true });
mkdirSync(DIFF_DIR, { recursive: true });
let failed = 0;
for (const [vname, viewport] of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: "ar-SA", timezoneId: "Asia/Riyadh", reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/login");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.press('input[name="password"]', "Enter");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000, waitUntil: "commit" });
  for (const [name, path, auth] of PAGES) {
    const p = auth ? page : await (await browser.newContext({ viewport, deviceScaleFactor: 1, locale: "ar-SA", reducedMotion: "reduce" })).newPage();
    await p.goto(BASE + path, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await p.addStyleTag({ content: freeze });
    await p.waitForTimeout(400);
    const shot = await p.screenshot({ fullPage: false, mask: MASK.map((s) => p.locator(s)), maskColor: "#888888" });
    if (!auth) await p.context().close();
    const file = `${name}-${vname}.png`;
    const ref = join(BASE_DIR, file);
    if (UPDATE || !existsSync(ref)) { writeFileSync(ref, shot); console.log(`📸 ${file} — حُفظ كمرجع`); continue; }
    const r = diff(PNG.sync.read(readFileSync(ref)), PNG.sync.read(shot));
    const ok = r.pct <= LIMIT;
    if (!ok) { failed++; writeFileSync(join(DIFF_DIR, file), shot); if (r.img) writeFileSync(join(DIFF_DIR, `${name}-${vname}.diff.png`), PNG.sync.write(r.img)); }
    console.log(`${ok ? "✓" : "✗"} ${file} — تغيّر ${r.pct.toFixed(2)}%`);
  }
  await ctx.close();
}
await browser.close();
if (UPDATE) console.log("\nتم حفظ الصور المرجعية في .visual-baseline");
else if (failed) { console.log(`\n✗ ${failed} صفحة تغيّر شكلها أكثر من ${LIMIT}% — راجع الصور في .visual-diff (الأحمر = مناطق التغيير)`); process.exit(1); }
else console.log("\n✓ لا تغييرات بصرية غير متوقعة");
