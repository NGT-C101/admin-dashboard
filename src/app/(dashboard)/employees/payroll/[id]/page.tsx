import Link from "next/link";
import { notFound } from "next/navigation";
import { Calculator, CheckCircle2, FileDown, Printer, RotateCcw, Search, Trash2, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { arNormalize } from "@/lib/ar-search";
import { db } from "@/lib/db";
import { formatDateTime, formatSAR } from "@/lib/format";
import { formatIban } from "@/lib/hr";
import { PAYROLL_STATUS_LABELS, PAYROLL_STATUS_STYLES } from "@/lib/payroll";
import { minutesText, monthLabel } from "@/lib/time";
import { daysText } from "@/lib/clients";
import { deleteRun, recalcRun, setRunStatus, updateSlip } from "../../payroll-actions";

const n = (v: unknown) => Number(String(v ?? 0));

// تغيّر كبير في الصافي عن الشهر السابق يستحق المراجعة قبل الاعتماد
const BIG_CHANGE = 0.1;

export default async function RunPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string; changed?: string }> }) {
  await requireSection("employees", "MANAGE");
  const { id } = await params;
  const sp = await searchParams;
  const run = await db.payrollRun.findUnique({
    where: { id },
    include: {
      approvedBy: { select: { name: true } },
      slips: { include: { employee: { select: { id: true, fullName: true, number: true, jobTitle: true } } }, orderBy: { employee: { fullName: "asc" } } },
    },
  });
  if (!run) notFound();
  // المسير السابق للمقارنة
  const prev = await db.payrollRun.findFirst({
    where: { month: { lt: run.month } }, orderBy: { month: "desc" },
    select: { id: true, month: true, slips: { select: { employeeId: true, net: true, employee: { select: { id: true, fullName: true } } } } },
  });
  const prevNet = new Map(prev?.slips.map((x) => [x.employeeId, n(x.net)]) ?? []);
  const change = (s: { employeeId: string; net: unknown }) => {
    if (!prev) return null;
    const before = prevNet.get(s.employeeId);
    if (before == null) return { kind: "new" as const, diff: n(s.net), pct: null, big: true };
    const diff = n(s.net) - before;
    const pct = before ? diff / before : null;
    return { kind: "diff" as const, diff, pct, big: Math.abs(diff) >= 0.01 && (pct == null || Math.abs(pct) >= BIG_CHANGE) };
  };
  const left = prev ? prev.slips.filter((x) => !run.slips.some((s) => s.employeeId === x.employeeId)) : [];
  const flagged = run.slips.filter((s) => change(s)?.big).length;
  const q = (sp.q ?? "").trim();
  const onlyChanged = sp.changed === "1";
  const shown = run.slips.filter((s) => (!q || arNormalize(s.employee.fullName).includes(arNormalize(q))) && (!onlyChanged || change(s)?.big));
  const draft = run.status === "DRAFT";
  const sum = (k: "gross" | "totalDeductions" | "net" | "gosiDeduction") => run.slips.reduce((a, s) => a + n(s[k]), 0);
  const missingIban = run.slips.filter((s) => !s.iban).length;
  const prevTotal = prev ? prev.slips.reduce((a, x) => a + n(x.net), 0) : null;

  const Btn = ({ to, label, icon: I, primary }: { to: string; label: string; icon: typeof Wallet; primary?: boolean }) => (
    <form action={setRunStatus}><input type="hidden" name="id" value={run.id} /><input type="hidden" name="status" value={to} />
      <button className={primary ? "btn-success" : "btn-secondary"}><I size={16} /> {label}</button></form>
  );

  return (
    <div className="space-y-6">
      <PageHeader title={`مسير رواتب ${monthLabel(run.month)}`} crumbs={[{ label: "مسير الرواتب", href: "/employees/payroll" }, { label: monthLabel(run.month) }]}
        actions={<Badge className={PAYROLL_STATUS_STYLES[run.status]}>{PAYROLL_STATUS_LABELS[run.status]}</Badge>} />

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        {[["عدد الموظفين", run.slips.length], ["إجمالي المستحقات", formatSAR(sum("gross"))], ["إجمالي الاستقطاعات", formatSAR(sum("totalDeductions"))], ["صافي الرواتب", formatSAR(sum("net"))]].map(([l, v], i) => (
          <div key={l as string} className={`card p-4 ${i === 3 ? "ring-2 ring-brand-600/30" : ""}`}>
            <div className={`text-xl font-bold ${i === 3 ? "text-brand-800" : ""}`}>{v}</div><div className="text-sm text-neutral-500">{l}</div>
            {i === 3 && prev && prevTotal != null && (
              <div className={`mt-1 text-xs ${sum("net") - prevTotal > 0 ? "text-amber-700" : "text-emerald-700"}`}>
                {sum("net") - prevTotal >= 0 ? "▲" : "▼"} {formatSAR(Math.abs(sum("net") - prevTotal))} عن {monthLabel(prev.month)}{prevTotal ? ` (${Math.round(((sum("net") - prevTotal) / prevTotal) * 1000) / 10}%)` : ""}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="card p-4 flex flex-wrap items-center gap-2">
        {draft && <form action={recalcRun}><input type="hidden" name="id" value={run.id} /><button className="btn-secondary"><Calculator size={16} /> إعادة الحساب</button></form>}
        {draft && <Btn to="APPROVED" label="اعتماد المسير" icon={CheckCircle2} primary />}
        {run.status === "APPROVED" && <Btn to="PAID" label="تأكيد صرف الرواتب" icon={Wallet} primary />}
        {run.status === "APPROVED" && <Btn to="DRAFT" label="إعادة إلى مسودة" icon={RotateCcw} />}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href={`/api/export/payroll?run=${run.id}`} className="btn-secondary"><FileDown size={16} /> ملف التحويل البنكي (Excel)</a>
        {draft && <form action={deleteRun} className="mr-auto"><input type="hidden" name="id" value={run.id} /><button className="text-sm text-rose-600 flex items-center gap-1"><Trash2 size={15} /> حذف المسودة</button></form>}
        {run.approvedAt && <span className="mr-auto text-xs text-neutral-500">اعتمده {run.approvedBy?.name} · {formatDateTime(run.approvedAt)}{run.paidAt && ` · صُرف ${formatDateTime(run.paidAt)}`}</span>}
      </div>
      {missingIban > 0 && <p className="text-sm text-amber-800 bg-amber-50 rounded-lg p-3">⚠️ {missingIban} موظف بدون رقم آيبان — لن تكتمل بياناتهم في ملف التحويل البنكي.</p>}
      {draft && <p className="text-xs text-neutral-500">💡 بعد تعديل سجل الحضور أو رواتب الموظفين أو اعتماد سلفة جديدة اضغط «إعادة الحساب». تبقى المبالغ اليدوية (الإضافي، المكافآت، الخصومات الأخرى) كما هي، وتُخصم أقساط السلف تلقائياً وتُسجَّل كمسددة عند اعتماد المسير.</p>}

      {prev && (flagged > 0 || left.length > 0) && (
        <section className="card space-y-1 p-4 text-sm">
          <h2 className="font-semibold">مقارنة بمسير {monthLabel(prev.month)}</h2>
          {flagged > 0 && <p className="text-amber-800">⚠️ {flagged} موظف تغيّر صافيه {Math.round(BIG_CHANGE * 100)}% أو أكثر أو انضم حديثاً — راجعهم قبل الاعتماد. <Link href="?changed=1" className="link">عرضهم فقط</Link></p>}
          {left.length > 0 && <p className="text-neutral-600">لم يعودوا في المسير: {left.map((x) => x.employee.fullName).join("، ")}</p>}
        </section>
      )}

      <form className="flex flex-wrap items-center gap-2" action={`/employees/payroll/${run.id}`}>
        <div className="relative"><Search size={15} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-neutral-400" aria-hidden="true" />
          <input name="q" defaultValue={q} placeholder="ابحث باسم الموظف" aria-label="ابحث باسم الموظف" className="input w-56 ps-8" /></div>
        {prev && <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="changed" value="1" defaultChecked={onlyChanged} /> المتغيّر فقط</label>}
        <button className="btn-secondary">عرض</button>
        {(q || onlyChanged) && <Link href={`/employees/payroll/${run.id}`} className="text-sm link">إلغاء التصفية</Link>}
        {(q || onlyChanged) && <span className="text-xs text-neutral-500">{shown.length} من {run.slips.length}</span>}
      </form>

      <div className="space-y-3">
        {shown.map((s) => (
          <div key={s.id} className="card p-4">
            <div className="flex flex-wrap items-start gap-4">
              <div className="min-w-48">
                <Link href={`/employees/profiles/${s.employee.id}`} className="font-semibold hover:underline">{s.employee.fullName}</Link>
                <div className="text-xs text-neutral-500">EMP-{String(s.employee.number).padStart(4, "0")} · {s.employee.jobTitle}</div>
                {s.paidDays < 30 && <div className="text-xs text-amber-700 mt-1">مستحق عن {daysText(s.paidDays)} من 30</div>}
              </div>
              <dl className="flex-1 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
                {[["الأساسي", s.basic], ["السكن", s.housing], ["النقل", s.transport], ["بدلات أخرى", s.otherAllowances]].map(([l, v]) => (
                  <div key={l as string}><dt className="text-neutral-500">{l as string}</dt><dd className="font-medium">{formatSAR(v as never)}</dd></div>
                ))}
                <div><dt className="text-neutral-500">الغياب ({s.absenceDays ? daysText(s.absenceDays) : "لا يوجد"})</dt><dd className="font-medium text-rose-700">{n(s.absenceDeduction) ? `− ${formatSAR(s.absenceDeduction)}` : "—"}</dd></div>
                <div><dt className="text-neutral-500">التأخير ({minutesText(s.lateMinutes)})</dt><dd className="font-medium text-rose-700">{n(s.lateDeduction) ? `− ${formatSAR(s.lateDeduction)}` : "—"}</dd></div>
                <div><dt className="text-neutral-500">التأمينات</dt><dd className="font-medium text-rose-700">{n(s.gosiDeduction) ? `− ${formatSAR(s.gosiDeduction)}` : "—"}</dd></div>
                {n(s.advanceDeduction) > 0 && <div><dt className="text-neutral-500">قسط سلفة</dt><dd className="font-medium text-rose-700">− {formatSAR(s.advanceDeduction)}</dd></div>}
                {n(s.penaltyDeduction) > 0 && <div><dt className="text-neutral-500">جزاءات</dt><dd className="font-medium text-rose-700">− {formatSAR(s.penaltyDeduction)}</dd></div>}
              </dl>
              <div className="text-left min-w-32">
                <div className="text-xs text-neutral-500">الصافي</div>
                <div className="text-xl font-bold text-brand-800">{formatSAR(s.net)}</div>
                {(() => {
                  const c = change(s);
                  if (!c) return null;
                  if (c.kind === "new") return <div className="text-[11px] font-semibold text-sky-700">جديد في المسير</div>;
                  if (Math.abs(c.diff) < 0.01) return <div className="text-[11px] text-neutral-400">بلا تغيير</div>;
                  const I = c.diff > 0 ? TrendingUp : TrendingDown;
                  return <div className={`flex items-center gap-1 text-[11px] ${c.big ? "font-bold text-amber-700" : "text-neutral-500"}`}><I size={12} aria-hidden="true" /> {c.diff > 0 ? "+" : "−"}{formatSAR(Math.abs(c.diff))}{c.pct != null && ` (${Math.round(c.pct * 1000) / 10}%)`}</div>;
                })()}
                <Link href={`/employees/payroll/slip/${s.id}`} className="text-xs link inline-flex items-center gap-1"><Printer size={12} /> القسيمة</Link>
              </div>
            </div>
            {draft ? (
              <ActionForm action={updateSlip} submitLabel="حفظ" resetOnSuccess={false} className="mt-3 flex flex-wrap items-end gap-2 border-t border-neutral-100 pt-3">
                <input type="hidden" name="id" value={s.id} />
                <label className="text-xs space-y-1"><span className="block text-neutral-500">عمل إضافي</span><input name="overtime" inputMode="decimal" dir="ltr" defaultValue={n(s.overtime) || ""} className="input !py-1 w-28" /></label>
                <label className="text-xs space-y-1"><span className="block text-neutral-500">مكافأة</span><input name="bonus" inputMode="decimal" dir="ltr" defaultValue={n(s.bonus) || ""} className="input !py-1 w-28" /></label>
                {n(s.incentive) > 0 && <span className="text-xs text-emerald-700 self-center">حوافز معتمدة: {formatSAR(s.incentive)} (<Link href={`/employees/incentives?month=${run.month}`} className="link">الحوافز</Link>)</span>}
                <label className="text-xs space-y-1"><span className="block text-neutral-500">خصم آخر</span><input name="otherDeduction" inputMode="decimal" dir="ltr" defaultValue={n(s.otherDeduction) || ""} className="input !py-1 w-28" /></label>
                <label className="text-xs space-y-1"><span className="block text-neutral-500">سبب الخصم</span><input name="otherDeductionNote" defaultValue={s.otherDeductionNote ?? ""} placeholder="مثال: جزاء أو تلفيات" className="input !py-1 w-40" /></label>
                <label className="text-xs space-y-1 flex-1 min-w-40"><span className="block text-neutral-500">ملاحظة على القسيمة</span><input name="note" defaultValue={s.note ?? ""} className="input !py-1" /></label>
              </ActionForm>
            ) : (n(s.overtime) || n(s.bonus) || n(s.incentive) || n(s.otherDeduction)) ? (
              <div className="mt-3 border-t border-neutral-100 pt-3 text-xs text-neutral-600 flex flex-wrap gap-4">
                {n(s.overtime) > 0 && <span>إضافي: {formatSAR(s.overtime)}</span>}{n(s.bonus) > 0 && <span>مكافأة: {formatSAR(s.bonus)}</span>}{n(s.incentive) > 0 && <span>حوافز: {formatSAR(s.incentive)}</span>}
                {n(s.otherDeduction) > 0 && <span className="text-rose-700">خصم: {formatSAR(s.otherDeduction)}{s.otherDeductionNote && ` (${s.otherDeductionNote})`}</span>}
              </div>
            ) : null}
            {s.iban && <div className="mt-2 text-[11px] text-neutral-400" dir="ltr">{s.bankName ? `${s.bankName} · ` : ""}{formatIban(s.iban)}</div>}
          </div>
        ))}
        {run.slips.length === 0 && <div className="card p-10 text-center text-neutral-500">لا يوجد موظفون مستحقون لهذا الشهر</div>}
        {run.slips.length > 0 && shown.length === 0 && <div className="card p-8 text-center text-neutral-500">لا توجد نتائج مطابقة</div>}
      </div>
    </div>
  );
}
