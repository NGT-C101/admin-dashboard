#!/usr/bin/env node
// اختبار دخان للمنصة: يفتح كل صفحات المنصة ويتأكد أنها تعمل قبل أي رفع.
//
// ويتأكد من قواعد DESIGN.md القابلة للفحص: الاتجاه ar/rtl، ولا خطوط من Google، ولا تمرير أفقي على الجوال.
// للقراءة فقط: لا يضغط أي زر ولا يرسل أي نموذج (عدا تسجيل الدخول)، فلا يغيّر أي بيانات.
// يُشغَّل على نسخة محلية (npm run build && npm start) مع قاعدة بيانات تجريبية.
//
// التشغيل (من جذر المشروع، والخادم يعمل على المنفذ 3000):
//   node scripts/smoke-test.mjs
// متغيرات اختيارية:
//   SMOKE_BASE_URL   عنوان المنصة (الافتراضي http://localhost:3000)
//   SMOKE_EMAIL      بريد حساب مدير النظام (الافتراضي حساب البذرة المحلية)
//   SMOKE_PASSWORD   كلمة مروره
//   SMOKE_ONLY       جزء من المسار لتشغيل صفحات معينة فقط، مثل: /accounts
//
// يحتاج مكتبة playwright ومتصفح Chromium (موجودان في بيئة التطوير السحابية).

import { createRequire } from "node:module";
import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  console.error("مكتبة playwright غير مثبّتة. ثبّتها أولاً: npm i -D playwright && npx playwright install chromium");
  process.exit(2);
}

const BASE = (process.env.SMOKE_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
// القيم الافتراضية هي حساب البذرة في prisma/seed.ts، ولا تُستخدم إلا على النسخة المحلية
const EMAIL = process.env.SMOKE_EMAIL ?? "admin@company.com";
const PASSWORD = process.env.SMOKE_PASSWORD ?? "admin123";
const ONLY = process.env.SMOKE_ONLY ?? "";
const APP_DIR = join(process.cwd(), "src", "app");

// الصفحات العامة ذات الرموز (روابط العملاء) لا تُفتح هنا: تحتاج رمزاً حقيقياً
const SKIP_PREFIXES = ["/request/", "/account/", "/portal/", "/survey/", "/track/", "/verify/", "/board/"];
// أنماط نص صفحة الخطأ في Next.js
const ERROR_TEXT = /Application error|Internal Server Error|Unhandled Runtime Error|This page could not be found/i;
// شاشة المكتب: ممنوع ظهور مبالغ
const MONEY_TEXT = /ر\.س|﷼|\bSAR\b|ريال/;

// ---------- 1) جمع مسارات الصفحات من مجلد app ----------
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (name === "page.tsx") out.push(p);
  }
  return out;
}
const routes = walk(APP_DIR).map((f) => {
  const segs = relative(APP_DIR, f).split(sep).slice(0, -1).filter((s) => !/^\(.*\)$/.test(s));
  return "/" + segs.join("/");
});
const staticRoutes = routes.filter((r) => !r.includes("[") && r !== "/login" && !SKIP_PREFIXES.some((s) => r.startsWith(s)));
// المسارات الديناميكية (مثل /clients/companies/[id]) تُختبر بأول رابط حقيقي يظهر لها في الصفحات
const dynamicRoutes = routes
  .filter((r) => r.includes("[") && !SKIP_PREFIXES.some((s) => r.startsWith(s)))
  .filter((r) => r.split("/").filter(Boolean).some((s) => !s.startsWith("["))) // تجاهل المسار العام [section]/[sub]
  .map((r) => ({ route: r, re: new RegExp("^" + r.replace(/\[[^\]]+\]/g, "[^/?#]+") + "/?$") }));
// رابط يطابق مساراً ديناميكياً وليس صفحة ثابتة (مثل /requests/all/new ليست معاملة)
const STATIC = new Set(routes.filter((r) => !r.includes("[")));
const pathOf = (h) => h.split("?")[0].replace(/\/$/, "") || "/";
const matches = (d, h) => d.re.test(pathOf(h)) && !STATIC.has(pathOf(h));

// ---------- 2) التشغيل ----------
const failures = [];
const warnings = [];
const fail = (where, msg) => failures.push(`${where} — ${msg}`);

const browser = await chromium.launch();
try {
  // أ) بدون تسجيل دخول: الصفحات الداخلية يجب أن تحوّل إلى صفحة الدخول
  {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    for (const path of ["/", "/accounts/invoices", "/employees/payroll"]) {
      await p.goto(BASE + path, { waitUntil: "domcontentloaded" });
      if (!new URL(p.url()).pathname.startsWith("/login")) fail(path, "تفتح بدون تسجيل دخول!");
    }
    await ctx.close();
  }

  // ب) تسجيل الدخول
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(BASE + "/login");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.press('input[name="password"]', "Enter");
  try {
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  } catch {
    console.error("تعذّر تسجيل الدخول. تأكد من SMOKE_EMAIL وSMOKE_PASSWORD وأن الخادم يعمل على " + BASE);
    process.exit(2);
  }

  let pageErrors = [];
  let consoleErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message.split("\n")[0]));
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().split("\n")[0]); });
  // DESIGN.md: الخطوط محفوظة داخل المنصة، لا تُحمَّل من Google
  const externalFonts = new Set();
  page.on("request", (r) => { if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) externalFonts.add(new URL(page.url()).pathname); });

  const seenLinks = new Set();
  let visited = 0;

  // صفحات تحتاج معاملات في الرابط (مثل ?employee=…): تُعاد بأول رابط حقيقي لها بدل اعتبارها معطّلة
  const needsParams = [];

  async function check(path, label = path, { retryWithParams = false } = {}) {
    pageErrors = [];
    consoleErrors = [];
    let res;
    try {
      res = await page.goto(BASE + path, { waitUntil: "networkidle", timeout: 45000 });
    } catch (e) {
      fail(label, "لم تكتمل خلال 45 ثانية (" + e.message.split("\n")[0] + ")");
      return;
    }
    visited++;
    const status = res?.status() ?? 0;
    if (status === 404 && retryWithParams) { needsParams.push(path); return; }
    if (status >= 400) fail(label, `رمز الاستجابة ${status}`);
    const body = await page.locator("body").innerText().catch(() => "");
    if (ERROR_TEXT.test(body)) fail(label, "تعرض صفحة خطأ: " + (body.match(ERROR_TEXT)?.[0] ?? ""));
    for (const e of pageErrors) fail(label, "خطأ JavaScript: " + e);
    for (const e of consoleErrors) warnings.push(`${label} — تنبيه في الكونسول: ${e}`);
    // DESIGN.md: الصفحة كلها عربية من اليمين لليسار
    const { lang, dir } = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir }));
    if (lang !== "ar" || dir !== "rtl") fail(label, `اتجاه الصفحة ${dir || "غير محدد"} ولغتها ${lang || "غير محددة"} (المطلوب ar / rtl)`);
    // جمع الروابط الداخلية لاختبار صفحات التفاصيل
    const hrefs = await page.$$eval("a[href^='/']", (as) => as.map((a) => a.getAttribute("href")));
    for (const h of hrefs) if (h) seenLinks.add(h.split("#")[0]);
    return body;
  }

  // ج) كل الصفحات الثابتة
  const list = staticRoutes.filter((r) => r.includes(ONLY)).sort();
  for (const r of list) {
    const body = await check(r, r, { retryWithParams: true });
    // شاشة المكتب: «/office-board» تحوّل إلى /board/<الرمز> إن كانت مفعّلة
    if (r === "/office-board" && new URL(page.url()).pathname.startsWith("/board/")) {
      if (body && MONEY_TEXT.test(body)) fail("شاشة المكتب", "تظهر عليها مبالغ مالية!");
    }
  }

  for (const r of needsParams) {
    const href = [...seenLinks].find((h) => h.startsWith(r + "?"));
    if (href) await check(href, `${href}  (${r})`);
    else fail(r, "رمز الاستجابة 404");
  }

  // د) صفحات التفاصيل: أول رابط حقيقي لكل مسار ديناميكي، وتتكرر الجولة لأن صفحة التفاصيل تكشف روابط صفحاتها الفرعية (طباعة، غلاف…)
  let pending = dynamicRoutes.filter((d) => !ONLY || d.route.includes(ONLY));
  for (let found = true; found && pending.length; ) {
    found = false;
    const next = [];
    for (const d of pending) {
      const href = [...seenLinks].find((h) => matches(d, h));
      if (href) { found = true; await check(href, `${href}  (${d.route})`); }
      else next.push(d);
    }
    pending = next;
  }
  // سجلات مخفية خلف تبويب أو فلتر (مثل ?tab=suppliers أو ?status=draft): نفتح روابط التبويبات والفلاتر
  // في أقرب صفحة ثابتة أعلى المسار، ثم نعيد البحث عن روابط التفاصيل
  if (pending.length) {
    const ancestor = (route) => {
      const segs = route.split("/");
      for (let i = segs.length - 1; i > 1; i--) { const a = segs.slice(0, i).join("/"); if (STATIC.has(a)) return a; }
      return null;
    };
    const parents = new Set(pending.map((d) => ancestor(d.route)).filter(Boolean));
    // مستويان: التبويب يكشف فلاتره (مثل ?tab=certs ثم ?tab=certs&f=all)
    const visitedVariants = new Set();
    for (let level = 0; level < 2; level++) {
      const variants = [...seenLinks].filter((h) => h.includes("?") && parents.has(pathOf(h)) && !visitedVariants.has(h));
      for (const h of variants) { visitedVariants.add(h); await check(h, h); }
    }
    for (let found = true; found && pending.length; ) {
      found = false;
      const next = [];
      for (const d of pending) {
        const href = [...seenLinks].find((h) => matches(d, h));
        if (href) { found = true; await check(href, `${href}  (${d.route})`); }
        else next.push(d);
      }
      pending = next;
    }
  }
  // صفحات فرعية تُفتح بزر لا برابط (طباعة، غلاف…): نجرّبها بنفس معرّف صفحة التفاصيل التي فُتحت
  const left = [];
  for (const d of pending) {
    const parent = dynamicRoutes.find((x) => x.route !== d.route && d.route.startsWith(x.route + "/"));
    const base = parent && [...seenLinks].find((h) => matches(parent, h));
    if (base) {
      // رابط مُخمَّن: 404 يعني أن السجل لا تنطبق عليه الصفحة (مثل طباعة فاتورة مسودة)، فيُعد غير مختبر لا معطّلاً
      const u = base.split("?")[0] + d.route.slice(parent.route.length);
      const before = needsParams.length;
      await check(u, `${u}  (${d.route})`, { retryWithParams: true });
      if (needsParams.length > before) { needsParams.pop(); left.push(d); }
    } else left.push(d);
  }
  const untested = left.map((d) => d.route);

  // هـ) الجوال: لا تمرير أفقي على عرض 390px في كل الصفحات الثابتة (DESIGN.md)
  await page.setViewportSize({ width: 390, height: 844 });
  for (const r of list) {
    if (needsParams.includes(r)) continue;
    try { await page.goto(BASE + r, { waitUntil: "networkidle", timeout: 45000 }); } catch { continue; }
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 2) fail(`${r} (جوال)`, `تمرير أفقي بمقدار ${over}px`);
  }
  for (const path of externalFonts) fail(path, "تحمّل خطوطاً من Google");

  // ---------- 3) النتيجة ----------
  console.log(`\nتم فتح ${visited} صفحة.`);
  if (untested.length) console.log(`صفحات تفاصيل لم يُعثر لها على رابط (لا توجد بيانات تجريبية لها): ${untested.length}\n  ` + untested.join("\n  "));
  if (warnings.length) console.log(`\nتنبيهات (لا تُفشل الاختبار): ${warnings.length}\n  ` + [...new Set(warnings)].slice(0, 30).join("\n  "));
  if (failures.length) {
    console.log(`\n✗ فشل ${failures.length}:\n  ` + failures.join("\n  "));
    process.exitCode = 1;
  } else {
    console.log("\n✓ كل الصفحات تعمل.");
  }
} finally {
  await browser.close();
}
