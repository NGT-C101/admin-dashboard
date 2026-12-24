// حالة المنصة: السيرفر والذاكرة والمساحة وقاعدة البيانات وآخر نسخة احتياطية وآخر تحديث، والأمان والتصدير وسرعة الصفحات
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Link from "next/link";
import { headers } from "next/headers";
import { Activity, CheckCircle2, FileSearch, Cpu, Database, DatabaseBackup, Download, Gauge, HardDrive, KeyRound, Lock, RefreshCw, Server, TriangleAlert } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { requireAdmin } from "@/lib/auth";
import { backupProblems, backupStatus, restoreCheck } from "@/lib/backup-status";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { DAY_MS } from "@/lib/time";
import { lastFileCheck } from "@/lib/ease-sweeps";
import { fileKindLabel, findMissingFiles } from "@/lib/file-check";

export const metadata = { title: "حالة المنصة" };
export const dynamic = "force-dynamic";

const GB = 1024 ** 3;
const size = (n: number) => (n >= GB ? `${(n / GB).toFixed(1)} جيجابايت` : `${Math.max(1, Math.round(n / 1024 ** 2))} ميجابايت`);
const dur = (sec: number) => {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `${d} يوم و${h} ساعة` : h ? `${h} ساعة و${m} دقيقة` : `${m} دقيقة`;
};
const secs = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} ث` : `${ms} م.ث`);
type Tone = "ok" | "warn" | "bad";
const tone = (pct: number, warn: number, bad: number): Tone => (pct >= bad ? "bad" : pct >= warn ? "warn" : "ok");
const speedTone = (ms: number): Tone => (ms >= 3000 ? "bad" : ms >= 1500 ? "warn" : "ok");

async function disk() {
  try {
    const s = await fs.statfs(process.env.UPLOAD_DIR ?? process.cwd());
    const total = s.blocks * s.bsize, free = s.bavail * s.bsize;
    return { total, used: total - free, pct: Math.round(((total - free) / total) * 100) };
  } catch { return null; }
}
async function lastUpdate() {
  try { return (await fs.stat(path.join(process.cwd(), ".next", "BUILD_ID"))).mtime; } catch { return null; }
}
async function dbInfo() {
  const t0 = performance.now();
  try {
    const [{ size: s }] = await db.$queryRaw<{ size: bigint }[]>`select pg_database_size(current_database()) as size`;
    return { ok: true, ms: Math.round(performance.now() - t0), size: Number(s) };
  } catch { return { ok: false, ms: 0, size: 0 }; }
}

function Meter({ pct, t }: { pct: number; t: Tone }) {
  return (
    <div className="hl-meter" role="meter" aria-label={`نسبة الاستخدام ${pct}%`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} data-tone={t}>
      <span style={{ width: `${Math.min(100, Math.max(2, pct))}%` }} />
    </div>
  );
}
function Card({ icon: Icon, title, t, children }: { icon: React.ComponentType<{ size?: number; className?: string }>; title: string; t: Tone; children: React.ReactNode }) {
  return (
    <section className="hl-card card p-5 space-y-2" data-tone={t}>
      <h2 className="flex items-center gap-2 font-semibold"><Icon size={18} className="hl-ic" aria-hidden="true" /> {title}
        <span className="hl-dot ms-auto" role="img" aria-label={t === "ok" ? "سليم" : t === "warn" ? "انتبه" : "يحتاج تدخل"} title={t === "ok" ? "سليم" : t === "warn" ? "انتبه" : "يحتاج تدخل"} />
      </h2>
      <div className="space-y-1.5 text-sm">{children}</div>
    </section>
  );
}

export default async function HealthPage({ searchParams }: { searchParams: Promise<{ files?: string }> }) {
  await requireAdmin();
  const host = (await headers()).get("host") ?? "platform.example.com";
  const live = (await searchParams).files === "1";
  const [fileLast, fileLive] = await Promise.all([lastFileCheck(), live ? findMissingFiles() : null]);
  const now = Date.now();
  const day = new Date(now - DAY_MS), week = new Date(now - 7 * DAY_MS);
  const [d, built, dbi, b, r, failed, locked, exports, prints, perf, perfAll] = await Promise.all([
    disk(), lastUpdate(), dbInfo(), backupStatus(), restoreCheck(),
    db.auditLog.count({ where: { action: "LOGIN_FAILED", createdAt: { gte: day } } }),
    db.auditLog.count({ where: { action: "LOCKED", createdAt: { gte: day } } }),
    db.auditLog.count({ where: { action: "EXPORT", createdAt: { gte: week } } }),
    db.auditLog.count({ where: { action: "PRINT", createdAt: { gte: week } } }),
    db.$queryRaw<{ path: string; n: bigint; med: number; p90: number }[]>`
      select path, count(*) as n,
        percentile_cont(0.5) within group (order by ms) as med,
        percentile_cont(0.9) within group (order by ms) as p90
      from "PerfSample" where "createdAt" >= ${week}
      group by path having count(*) >= 2 order by med desc limit 12`,
    db.$queryRaw<{ n: bigint; med: number | null }[]>`select count(*) as n, percentile_cont(0.5) within group (order by ms) as med from "PerfSample" where "createdAt" >= ${week}`,
  ]);

  const memTotal = os.totalmem(), memUsed = memTotal - os.freemem();
  const memPct = Math.round((memUsed / memTotal) * 100);
  const load = os.loadavg()[0], cpus = os.cpus().length || 1;
  const loadPct = Math.round((load / cpus) * 100);
  const rss = process.memoryUsage().rss;
  const problems = backupProblems(b, r);
  const overall = perfAll[0] ?? { n: BigInt(0), med: null };
  const overallMed = overall.med == null ? null : Math.round(overall.med);

  const alerts: string[] = [];
  if (memPct >= 90) alerts.push("الذاكرة شبه ممتلئة — قد تبطئ المنصة. فكّر في ترقية ذاكرة السيرفر.");
  if (d && d.pct >= 85) alerts.push("مساحة التخزين أوشكت على الامتلاء — احذف النسخ القديمة أو كبّر المساحة.");
  if (!dbi.ok) alerts.push("تعذّر الاتصال بقاعدة البيانات.");
  if (problems.length) alerts.push(...problems);
  if (locked > 0) alerts.push(`قُفل ${locked === 1 ? "حساب واحد" : `${locked} حسابات`} مؤقتاً خلال آخر 24 ساعة بسبب محاولات دخول خاطئة.`);

  const backupTone: Tone = problems.length ? (b ? "warn" : "bad") : "ok";
  const builtAgo = built ? Math.floor((now - built.getTime()) / DAY_MS) : null;

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title="حالة المنصة" crumbs={[{ label: "الإعدادات" }, { label: "حالة المنصة" }]} />

      {alerts.length ? (
        <div role="alert" className="flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <TriangleAlert className="shrink-0" aria-hidden="true" />
          <ul className="list-disc space-y-1 ps-4 text-sm">{alerts.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      ) : (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">
          <CheckCircle2 className="shrink-0" aria-hidden="true" /> <span className="text-sm font-medium">كل شيء سليم: السيرفر وقاعدة البيانات والنسخ الاحتياطي يعملون بشكل طبيعي.</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card icon={Server} title="السيرفر" t={tone(loadPct, 80, 100)}>
          <div>يعمل منذ {dur(os.uptime())}</div>
          <div className="text-neutral-600">المنصة تعمل منذ {dur(process.uptime())}</div>
          <div className="text-neutral-600">الضغط على المعالج: {loadPct}% ({cpus} {cpus === 1 ? "نواة" : "أنوية"})</div>
          <Meter pct={loadPct} t={tone(loadPct, 80, 100)} />
        </Card>
        <Card icon={Cpu} title="الذاكرة" t={tone(memPct, 80, 90)}>
          <div>{size(memUsed)} مستخدمة من {size(memTotal)} ({memPct}%)</div>
          <Meter pct={memPct} t={tone(memPct, 80, 90)} />
          <div className="text-xs text-neutral-500">تستهلك المنصة نفسها {size(rss)}</div>
        </Card>
        <Card icon={HardDrive} title="مساحة التخزين" t={d ? tone(d.pct, 75, 85) : "warn"}>
          {d ? <>
            <div>{size(d.used)} مستخدمة من {size(d.total)} ({d.pct}%)</div>
            <Meter pct={d.pct} t={tone(d.pct, 75, 85)} />
            <div className="text-xs text-neutral-500">متبقٍ {size(d.total - d.used)}</div>
          </> : <div className="text-neutral-500">تعذّرت القراءة</div>}
        </Card>
        <Card icon={Database} title="قاعدة البيانات" t={!dbi.ok ? "bad" : dbi.ms > 300 ? "warn" : "ok"}>
          {dbi.ok ? <>
            <div>متصلة — زمن الاستجابة {dbi.ms} م.ث</div>
            <div className="text-neutral-600">الحجم: {size(dbi.size)}</div>
          </> : <div className="text-rose-700">غير متصلة</div>}
        </Card>
        <Card icon={DatabaseBackup} title="آخر نسخة احتياطية" t={backupTone}>
          {b ? <>
            <div>{formatDateTime(new Date(b.at))}</div>
            <div className="text-neutral-600">خارج السيرفر: {b.offsite === "ok" ? "رُفعت ✓" : b.offsite === "failed" ? "فشل الرفع" : "غير مفعّل بعد"}</div>
          </> : <div className="text-neutral-500">لا توجد نسخة بعد</div>}
          <Link href="/settings/backups" className="text-xs font-semibold text-brand-700 hover:underline">تفاصيل النسخ الاحتياطي</Link>
        </Card>
        <Card icon={RefreshCw} title="آخر تحديث للمنصة" t="ok">
          {built ? <>
            <div>{formatDateTime(built)}</div>
            <div className="text-neutral-600">{builtAgo === 0 ? "اليوم" : builtAgo === 1 ? "منذ يوم" : `منذ ${builtAgo} يوماً`}</div>
          </> : <div className="text-neutral-500">غير معروف</div>}
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card icon={KeyRound} title="الدخول (آخر 24 ساعة)" t={locked ? "bad" : failed >= 10 ? "warn" : "ok"}>
          <Link href="/settings/audit?action=LOGIN_FAILED" className="flex items-center justify-between hover:underline"><span>محاولات دخول فاشلة</span><b>{failed}</b></Link>
          <Link href="/settings/audit?action=LOCKED" className="flex items-center justify-between hover:underline"><span className="flex items-center gap-1"><Lock size={13} aria-hidden="true" /> حسابات قُفلت مؤقتاً</span><b>{locked}</b></Link>
          <p className="text-xs text-neutral-500">يصلك إشعار عند قفل أي حساب أو حظر جهاز بسبب محاولات خاطئة متكررة.</p>
        </Card>
        <Card icon={Download} title="التصدير والطباعة (آخر 7 أيام)" t="ok">
          <Link href="/settings/audit?action=EXPORT" className="flex items-center justify-between hover:underline"><span>ملفات Excel مُصدَّرة</span><b>{exports}</b></Link>
          <Link href="/settings/audit?action=PRINT" className="flex items-center justify-between hover:underline"><span>طباعة / حفظ PDF</span><b>{prints}</b></Link>
          <Link href="/settings/audit?action=exports" className="text-xs font-semibold text-brand-700 hover:underline">سجل التصدير الكامل: مَن ومتى وماذا</Link>
        </Card>
      </div>

      {/* فحص الملفات: سجلات في قاعدة البيانات ملفها غير موجود على السيرفر */}
      {/* مراقبة من خارج السيرفر: لو السيرفر نفسه وقف لا يقدر ينبّه — خدمة مجانية تطمّن عليه كل 5 دقائق */}
      <section id="uptime" className="card p-5 space-y-3 scroll-mt-24" aria-labelledby="uptime-h">
        <h2 id="uptime-h" className="flex items-center gap-2 font-semibold"><Activity size={18} className="text-navy-700" aria-hidden="true" /> تنبيه على جوالك لو المنصة وقفت</h2>
        <p className="text-sm text-neutral-700">المنصة تنبّهك بنفسها لو المساحة أو الذاكرة قرّبت تخلص أو ظهرت أخطاء. لكن لو السيرفر كله وقف، لن يستطيع تنبيهك — لذلك اربطه بخدمة مراقبة مجانية (مثل UptimeRobot) تفحصه كل 5 دقائق وترسل لجوالك فوراً:</p>
        <ol className="list-decimal space-y-1 ps-5 text-sm text-neutral-700">
          <li>أنشئ حساباً مجانياً في UptimeRobot ونزّل تطبيقه على جوالك.</li>
          <li>اضغط «New Monitor» واختر النوع <b>HTTP(s)</b>.</li>
          <li>ضع الرابط: <bdi dir="ltr" className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[12.5px]">{`https://${host}/api/health`}</bdi></li>
          <li>اختر الفحص كل 5 دقائق، وفعّل التنبيه على التطبيق.</li>
        </ol>
        <p className="text-xs text-neutral-500">هذا الرابط يرد فقط بـ «تعمل/لا تعمل» — بدون أي بيانات.</p>
      </section>

      <section id="files" className="card p-5 space-y-3 scroll-mt-24" aria-labelledby="files-h">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="files-h" className="flex items-center gap-2 font-semibold"><FileSearch size={18} className="text-navy-700" aria-hidden="true" /> فحص الملفات</h2>
          {(() => {
            const n = fileLive ? fileLive.missing.length : fileLast?.missing;
            return n == null ? null : <span className="hl-speed ms-auto" data-tone={n ? "bad" : "ok"}>{n ? `${n} ملف مفقود` : "كل الملفات موجودة"}</span>;
          })()}
        </div>
        <p className="text-xs text-neutral-500">يتأكد يومياً أن كل مستند وصورة مسجّلة في المنصة ملفها موجود فعلاً على السيرفر، ويُنبّه المدراء لو ظهر ملف مفقود.
          {fileLast && !fileLive && <> آخر فحص تلقائي: {formatDateTime(new Date(fileLast.at))} ({fileLast.checked.toLocaleString("en")} ملف).</>}</p>
        {fileLive ? (
          fileLive.missing.length === 0 ? <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700"><CheckCircle2 size={16} aria-hidden="true" /> فُحص {fileLive.checked.toLocaleString("en")} ملف — كلها موجودة.</p> : (
            <ul className="divide-y divide-neutral-100 text-sm">
              {fileLive.missing.slice(0, 100).map((m, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2 py-1.5">
                  <span className="rounded bg-rose-50 px-1.5 text-xs text-rose-700">{fileKindLabel(m.kind)}</span>
                  {m.href ? <Link href={m.href} prefetch={false} className="link" dir="auto">{m.label}</Link> : <span dir="auto">{m.label}</span>}
                </li>
              ))}
              {fileLive.missing.length > 100 && <li className="py-1.5 text-xs text-neutral-500">و{fileLive.missing.length - 100} أخرى…</li>}
            </ul>
          )
        ) : <Link href="/settings/health?files=1#files" prefetch={false} className="btn-secondary inline-flex !py-1.5 text-sm">افحص الآن واعرض القائمة</Link>}
        {fileLive && fileLive.missing.length > 0 && <p className="text-xs text-neutral-500">الحل: استرجع هذه الملفات من آخر نسخة احتياطية، أو اطلب من صاحب السجل رفعها من جديد.</p>}
      </section>

      <section className="card p-5 space-y-3" aria-labelledby="speed">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="speed" className="flex items-center gap-2 font-semibold"><Gauge size={18} className="text-navy-700" aria-hidden="true" /> سرعة الصفحات (آخر 7 أيام)</h2>
          {overallMed != null && <span className="hl-speed ms-auto" data-tone={speedTone(overallMed)}>المتوسط العام {secs(overallMed)} · {Number(overall.n).toLocaleString("en")} قياس</span>}
        </div>
        <p className="text-xs text-neutral-500">زمن فتح الصفحة كما قيسَ فعلاً في أجهزة الفريق. أقل من ثانية ونصف ممتاز، وأكثر من 3 ثوانٍ يحتاج تحسين.</p>
        {perf.length === 0 ? (
          <p className="py-6 text-center text-sm text-neutral-500">لا توجد قياسات كافية بعد — تظهر بعد استخدام المنصة.</p>
        ) : (
          <table className="w-full text-sm">
            <thead><tr className="text-right text-xs text-neutral-500"><th className="py-1.5 font-medium">الصفحة</th><th className="font-medium">المعتاد</th><th className="font-medium">الأبطأ (9 من 10 أسرع منه)</th><th className="font-medium">عدد القياسات</th></tr></thead>
            <tbody>
              {perf.map((p) => {
                const med = Math.round(p.med), p90 = Math.round(p.p90);
                return (
                  <tr key={p.path} className="border-t border-neutral-100">
                    <td className="py-1.5 font-mono text-xs" dir="ltr" style={{ textAlign: "right" }}>{p.path}</td>
                    <td><span className="hl-speed" data-tone={speedTone(med)}>{secs(med)}</span></td>
                    <td className="text-neutral-600">{secs(p90)}</td>
                    <td className="text-neutral-600">{Number(p.n)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <p className="flex items-center gap-1.5 text-xs text-neutral-500"><Activity size={13} aria-hidden="true" /> الأرقام لحظة فتح الصفحة — حدّث الصفحة لقراءة جديدة.</p>
    </div>
  );
}
