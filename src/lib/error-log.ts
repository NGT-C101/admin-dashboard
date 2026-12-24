// سجل الأخطاء ومراقبة صحة السيرفر:
// - recordError: يحفظ الخطأ مجمّعاً حسب البصمة (رسالة + مسار) بعد تنظيفه من البيانات الشخصية
// - runErrorAlerts: ينبّه المدراء بالأخطاء الجديدة (مرة كل ساعة على الأكثر)
// - runHealthWatch: ينبّه المدراء لو المساحة أو الذاكرة قرّبت تخلص أو قاعدة البيانات لا ترد (مرة يومياً لكل مشكلة)
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import { baseDb } from "./db";
import { perfPath } from "./perf-path";

const HOUR = 3600_000;

// تنظيف النص قبل الحفظ: الإيميلات والأرقام الطويلة (جوال، هوية، مبالغ) والتوكنات تُستبدل
export function scrub(s: string, max: number) {
  return s
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/\b(?:Bearer|token|key|secret|password)[=:\s]+\S+/gi, "[secret]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[token]")
    .replace(/\d[\d\s,.-]{5,}\d/g, "[num]")
    .slice(0, max);
}

// المسار المحفوظ: بدون أرقام السجلات وبدون أي معاملات في الرابط
export const errorPath = (p: string) => perfPath(p || "/");

type In = { source: "server" | "client"; message: string; path: string; stack?: string | null; digest?: string | null; userId?: string | null };

// حماية من سيل الأخطاء: حد أقصى 60 تسجيلاً في الدقيقة لكل السيرفر
let windowStart = 0, inWindow = 0;

export async function recordError(e: In) {
  const now = Date.now();
  if (now - windowStart > 60_000) { windowStart = now; inWindow = 0; }
  if (++inWindow > 60) return;
  const message = scrub(e.message || "خطأ غير معروف", 400);
  const path = errorPath(e.path);
  // البصمة بدون الأرقام حتى تتجمع نفس المشكلة مهما اختلفت القيم
  const hash = createHash("sha256").update(`${e.source}|${path}|${message.replace(/\d+/g, "#")}`).digest("hex").slice(0, 40);
  const stack = e.stack ? scrub(e.stack, 2500) : null;
  try {
    await baseDb.errorGroup.upsert({
      where: { hash },
      create: { hash, source: e.source, message, path, stack, digest: e.digest ?? null, lastUserId: e.userId ?? null },
      // لو كانت محلولة ورجعت: تفتح من جديد
      update: { count: { increment: 1 }, lastAt: new Date(), lastUserId: e.userId ?? undefined, digest: e.digest ?? undefined, stack: stack ?? undefined, resolvedAt: null },
    });
    // تنظيف المجموعات المحلولة أو القديمة (أكثر من 60 يوماً بلا تكرار)
    if (Math.random() < 0.02) await baseDb.errorGroup.deleteMany({ where: { lastAt: { lt: new Date(now - 60 * 24 * HOUR) } } });
  } catch (err) {
    console.error("recordError failed", err);
  }
}

async function onceKey(key: string) {
  try { await baseDb.appMeta.create({ data: { key, value: new Date().toISOString() } }); return true; } catch { return false; }
}
async function admins() {
  return (await baseDb.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } })).map((a) => a.id);
}

// أخطاء جديدة أو رجعت بعد الحل منذ آخر تنبيه — النص عام (عدد فقط) بلا تفاصيل
export async function runErrorAlerts(now = new Date()) {
  const meta = await baseDb.appMeta.findUnique({ where: { key: "error-alert-last" } });
  const last = meta ? new Date(meta.value) : new Date(now.getTime() - HOUR);
  if (now.getTime() - last.getTime() < HOUR) return 0;
  const fresh = await baseDb.errorGroup.count({ where: { resolvedAt: null, lastAt: { gt: last }, OR: [{ firstAt: { gt: last } }, { count: { gte: 5 } }] } });
  await baseDb.appMeta.upsert({ where: { key: "error-alert-last" }, update: { value: now.toISOString() }, create: { key: "error-alert-last", value: now.toISOString() } });
  if (!fresh) return 0;
  const { notify } = await import("./notifications");
  await notify({ to: await admins(), actorId: null, kind: "SECURITY", href: "/settings/errors", title: `أخطاء في المنصة تحتاج مراجعة (${fresh})`, body: "ظهرت أخطاء جديدة عند بعض المستخدمين — افتح «سجل الأخطاء» للتفاصيل." });
  return fresh;
}

export type HealthIssue = { key: string; text: string };

export async function healthIssues(): Promise<HealthIssue[]> {
  const out: HealthIssue[] = [];
  try {
    const s = await fs.statfs(process.env.UPLOAD_DIR ?? process.cwd());
    const pct = Math.round(((s.blocks - s.bavail) / s.blocks) * 100);
    if (pct >= 85) out.push({ key: "disk", text: `مساحة التخزين ممتلئة ${pct}% — احذف الملفات القديمة أو كبّر المساحة` });
  } catch { /* */ }
  const memPct = Math.round((1 - os.freemem() / os.totalmem()) * 100);
  if (memPct >= 92) out.push({ key: "mem", text: `الذاكرة مستخدمة ${memPct}% — المنصة قد تبطئ أو تتوقف` });
  try {
    const t0 = Date.now();
    await baseDb.$queryRaw`select 1`;
    if (Date.now() - t0 > 2000) out.push({ key: "db-slow", text: "قاعدة البيانات بطيئة في الرد" });
  } catch { out.push({ key: "db", text: "قاعدة البيانات لا ترد" }); }
  return out;
}

export async function runHealthWatch(now = new Date()) {
  const issues = await healthIssues();
  const day = new Date(now.getTime() + 3 * HOUR).toISOString().slice(0, 10);
  const fresh: HealthIssue[] = [];
  for (const i of issues) if (await onceKey(`health-alert:${i.key}:${day}`)) fresh.push(i);
  if (!fresh.length) return 0;
  const { notify } = await import("./notifications");
  await notify({ to: await admins(), actorId: null, kind: "SECURITY", href: "/settings/health", title: "تنبيه: السيرفر يحتاج انتباهك", body: fresh.map((i) => i.text).join("\n") });
  return fresh.length;
}
