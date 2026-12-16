import { CheckCircle2, CloudUpload, DatabaseBackup, RotateCcw, TriangleAlert } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { requireAdmin } from "@/lib/auth";
import { backupProblems, backupStatus, restoreCheck } from "@/lib/backup-status";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "النسخ الاحتياطي" };

const TABLES: Record<string, string> = { User: "الحسابات", Client: "العملاء", Transaction: "المعاملات", Invoice: "الفواتير", Employee: "الموظفون", Document: "المستندات" };
const size = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} جيجابايت` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} ميجابايت` : `${Math.max(1, Math.round(n / 1024))} كيلوبايت`);

export default async function BackupsPage() {
  await requireAdmin();
  const [b, r] = await Promise.all([backupStatus(), restoreCheck()]);
  const problems = backupProblems(b, r);

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="النسخ الاحتياطي" crumbs={[{ label: "الإعدادات" }, { label: "النسخ الاحتياطي" }]} />

      {problems.length ? (
        <div role="alert" className="flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <TriangleAlert className="shrink-0" aria-hidden="true" />
          <ul className="list-disc space-y-1 ps-4 text-sm">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      ) : (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">
          <CheckCircle2 className="shrink-0" aria-hidden="true" /> <span className="text-sm font-medium">النسخ الاحتياطي سليم: نسخة يومية، ونسخة مشفّرة خارج السيرفر، واختبار استرجاع ناجح.</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <section className="card space-y-2 p-5" aria-labelledby="b-local">
          <h2 id="b-local" className="flex items-center gap-2 font-semibold"><DatabaseBackup size={18} className="text-navy-700" aria-hidden="true" /> النسخة اليومية</h2>
          {b ? (
            <div className="space-y-1 text-sm">
              <div>{formatDateTime(new Date(b.at))}</div>
              <div className="text-neutral-600">قاعدة البيانات: {size(b.db)}</div>
              <div className="text-neutral-600">المستندات: {size(b.files)}</div>
              <div className="text-xs text-neutral-500">يُحتفظ بآخر 14 نسخة على السيرفر</div>
            </div>
          ) : <p className="text-sm text-neutral-500">لا توجد بيانات بعد.</p>}
        </section>

        <section className="card space-y-2 p-5" aria-labelledby="b-off">
          <h2 id="b-off" className="flex items-center gap-2 font-semibold"><CloudUpload size={18} className="text-navy-700" aria-hidden="true" /> خارج السيرفر</h2>
          {!b ? <p className="text-sm text-neutral-500">لا توجد بيانات بعد.</p>
            : b.offsite === "ok" ? <p className="text-sm text-emerald-700">رُفعت نسخة مشفّرة مع نسخة {formatDateTime(new Date(b.at))}. يُحتفظ بها 30 يوماً.</p>
            : b.offsite === "failed" ? <p className="text-sm text-rose-700">فشل الرفع{b.offsiteError ? `: ${b.offsiteError}` : ""}</p>
            : <p className="text-sm text-amber-800">غير مفعّل. يحتاج إعداد تخزين خارجي في ملف الإعدادات على السيرفر.</p>}
        </section>

        <section className="card space-y-2 p-5" aria-labelledby="b-rc">
          <h2 id="b-rc" className="flex items-center gap-2 font-semibold"><RotateCcw size={18} className="text-navy-700" aria-hidden="true" /> اختبار الاسترجاع</h2>
          {r ? (
            <div className="space-y-1 text-sm">
              <div className={r.ok ? "text-emerald-700" : "text-rose-700"}>{r.ok ? "ناجح" : "فشل"} — {formatDateTime(new Date(r.at))}</div>
              <div className="text-neutral-600">{r.tables} جدولاً</div>
              <div className="text-xs text-neutral-500">أسبوعياً يوم الجمعة: تُسترجع آخر نسخة في قاعدة مؤقتة منفصلة وتُقارن ثم تُحذف.</div>
            </div>
          ) : <p className="text-sm text-neutral-500">لم يُجرَ بعد. يعمل تلقائياً كل جمعة.</p>}
        </section>
      </div>

      {r?.detail && (
        <section className="card p-5" aria-labelledby="b-det">
          <h2 id="b-det" className="mb-2 font-semibold">تفاصيل آخر اختبار</h2>
          <p className="text-xs text-neutral-500">عدد السجلات في النسخة / في القاعدة الحالية</p>
          <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-3">
            {r.detail.split("، ").map((d) => {
              const [t, n] = d.split(": ");
              return <li key={d} className="flex justify-between gap-2 rounded-lg bg-neutral-50 px-3 py-1.5"><span>{TABLES[t] ?? t}</span><span dir="ltr" className="tabular-nums">{n?.replace("/", " / ")}</span></li>;
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
