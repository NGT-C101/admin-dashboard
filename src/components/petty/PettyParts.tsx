// أجزاء العهدة النقدية المشتركة بين صفحات الحسابات وصفحة الأمين
import Link from "next/link";
import { AlertTriangle, FileText } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import LockedChip from "@/components/ui/LockedChip";
import CostCenterField, { type CenterOption } from "@/components/CostCenterField";
import { EXPENSE_CATEGORIES } from "@/lib/expenses";
import { formatDate, formatSAR } from "@/lib/format";
import { SPEND_STATUS_LABELS, SPEND_STATUS_STYLES, pettyNumber, sar, type fundBalances } from "@/lib/petty";
import { dateKey, riyadhToday } from "@/lib/time";
import { deletePettySpend, reviewPettySpend, submitPettySpend, unapprovePettySpend } from "@/app/(dashboard)/accounts/petty-actions";
import type { PettySpendStatus } from "@prisma/client";

type Bal = ReturnType<typeof fundBalances>;

/** شريط النقدية المتبقية من السقف */
export function CashBar({ b }: { b: Bal }) {
  const pct = Math.min(100, b.pct);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-neutral-600">النقدية لدى الأمين</span>
        <span className={`nx-num font-bold ${b.low ? "text-rose-700" : "text-navy-900"}`}>{formatSAR(sar(b.cash))}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-neutral-100" role="img" aria-label={`${pct}% من السقف`}>
        <div className={`h-full rounded-full ${b.low ? "bg-rose-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-neutral-500">
        <span className="nx-num">{pct}% من السقف</span>
        <span>السقف <span className="nx-num">{formatSAR(sar(b.limit))}</span></span>
      </div>
      {b.low && <p className="mt-1 flex items-center gap-1 text-xs text-rose-700"><AlertTriangle size={12} aria-hidden="true" /> النقدية أقل من 20% من السقف — يلزم التعويض</p>}
    </div>
  );
}

export type SpendRowData = {
  id: string; number: number; date: Date; amount: unknown; vatAmount: unknown; category: string; description: string; payee: string | null;
  status: PettySpendStatus; rejectReason: string | null; createdById: string; createdBy?: { name: string } | null;
  receipts: { id: string; fileName: string }[]; expense?: { id: string; date: Date } | null; fund?: { id: string; name: string } | null;
};

/** صف مصروف من العهدة، مع أزرار المراجعة لمن له صلاحيتها */
export function SpendRow({ s, userId, review, manage, lock }: { s: SpendRowData; userId: string; review?: boolean; manage?: boolean; lock?: Date | null }) {
  const locked = !!(lock && s.expense && s.expense.date <= lock);
  return (
    <li className="space-y-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="nx-num text-xs font-bold text-navy-700">{pettyNumber(s.number)}</span>
        <Badge className={SPEND_STATUS_STYLES[s.status]}>{SPEND_STATUS_LABELS[s.status]}</Badge>
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-navy-900">{s.description}</span>
        <span className="nx-num font-bold text-navy-900">{formatSAR(Number(s.amount))}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
        <span className="nx-num">{formatDate(s.date)}</span>
        <span>{s.category}</span>
        {s.payee && <span>{s.payee}</span>}
        {Number(s.vatAmount) > 0 && <span>ضريبة <span className="nx-num">{formatSAR(Number(s.vatAmount))}</span></span>}
        {s.fund && <Link prefetch={false} href={`/accounts/petty-cash/${s.fund.id}`} className="text-navy-700 hover:underline">{s.fund.name}</Link>}
        {s.createdBy && <span>سجّله {s.createdBy.name}</span>}
        {s.receipts.map((r) => (
          <a key={r.id} href={`/api/files/${r.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-navy-700 hover:underline"><FileText size={12} aria-hidden="true" /> الإيصال</a>
        ))}
        {s.expense && manage && <Link prefetch={false} href={`/accounts/expenses/${s.expense.id}`} className="text-navy-700 hover:underline">المصروف المسجّل</Link>}
        {s.expense && s.expense.date.getTime() !== s.date.getTime() && <span>قُيّد في <span className="nx-num">{formatDate(s.expense.date)}</span></span>}
      </div>
      {s.status === "REJECTED" && s.rejectReason && <p className="rounded-lg bg-rose-50 px-2 py-1 text-xs text-rose-800">سبب الرفض: {s.rejectReason}</p>}
      <div className="flex flex-wrap items-start gap-2">
        {review && s.status === "PENDING" && (
          <ActionForm action={reviewPettySpend} submitLabel="حفظ القرار" className="flex flex-wrap items-end gap-2" resetOnSuccess={false}>
            <input type="hidden" name="id" value={s.id} />
            <select name="decision" className="input !w-auto !py-1.5" aria-label="القرار" defaultValue="approve">
              <option value="approve">اعتماد وتسجيله مصروفاً</option>
              <option value="reject">رفض</option>
            </select>
            <input name="reason" className="input !w-56 !py-1.5" placeholder="سبب الرفض (عند الرفض)" aria-label="سبب الرفض" />
          </ActionForm>
        )}
        {s.status !== "APPROVED" && (s.createdById === userId || manage) && (
          <ConfirmForm action={deletePettySpend} fields={{ id: s.id }} confirm="حذف هذا المصروف وإيصاله؟" label="حذف" />
        )}
        {manage && s.status === "APPROVED" && (locked ? <LockedChip /> : (
          <ConfirmForm action={unapprovePettySpend} fields={{ id: s.id }} confirm="التراجع عن الاعتماد؟ يُحذف المصروف المسجّل ويعود هذا المصروف بانتظار الاعتماد." label="تراجع عن الاعتماد" className="btn-secondary !py-1.5" />
        ))}
      </div>
    </li>
  );
}

/** نموذج تسجيل مصروف من العهدة بإيصاله */
export function SpendForm({ fundId, cashLabel, centers = [] }: { fundId: string; cashLabel: string; centers?: CenterOption[] }) {
  return (
    <ActionForm action={submitPettySpend} submitLabel="تسجيل المصروف وإرساله للاعتماد">
      <input type="hidden" name="fundId" value={fundId} />
      <p className="mb-3 text-sm text-neutral-600">المتاح في العهدة الآن: <b className="nx-num text-navy-900">{cashLabel}</b>. الإيصال إلزامي، ويُعتمد المصروف من الحسابات.</p>
      <FieldGrid>
        <Field label="تاريخ المصروف *"><DateField name="date" defaultValue={dateKey(riyadhToday())} required /></Field>
        <Field label="الفئة *">
          <input name="category" list="petty-categories" required className="input" placeholder="اختر أو اكتب" />
          <datalist id="petty-categories">{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field label="الوصف *" wide><input name="description" required className="input" placeholder="مثال: رسوم طباعة ومواقف لمراجعة جهة حكومية" /></Field>
        <Field label="المستفيد (المحل أو الجهة)"><input name="payee" className="input" /></Field>
        <Field label="المبلغ شامل الضريبة (ر.س) *"><input name="amount" required inputMode="decimal" dir="ltr" className="input" /></Field>
        <Field label="منها ضريبة القيمة المضافة (ر.س)"><input name="vatAmount" inputMode="decimal" dir="ltr" className="input" placeholder="فقط إن كانت فاتورة ضريبية" /></Field>
        <Field label="الرقم الضريبي للمورد"><input name="supplierVat" inputMode="numeric" dir="ltr" className="input" /></Field>
        <CostCenterField centers={centers} />
        <Field label="صورة الإيصال أو الفاتورة *" wide><FilePicker name="receipt" accept="application/pdf,image/*" label="إرفاق الإيصال" /></Field>
      </FieldGrid>
    </ActionForm>
  );
}

export type StatementLine = { date: Date; label: string; in: number; out: number; pending?: boolean; createdAt: Date };
/** كشف حركة العهدة بالرصيد التراكمي للنقدية (الأحدث أولاً) */
export function Statement({ lines }: { lines: StatementLine[] }) {
  const asc = [...lines].sort((a, b) => a.date.getTime() - b.date.getTime() || a.createdAt.getTime() - b.createdAt.getTime());
  let run = 0;
  const rows = asc.map((l) => { run += l.in - l.out; return { ...l, bal: run }; }).reverse().slice(0, 60);
  if (!rows.length) return <p className="p-4 text-sm text-neutral-500">لا توجد حركات بعد.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-neutral-50 text-xs text-neutral-500">
          <tr><th className="p-2 text-start">التاريخ</th><th className="p-2 text-start">البيان</th><th className="p-2 text-start">وارد</th><th className="p-2 text-start">منصرف</th><th className="p-2 text-start">الرصيد</th></tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {rows.map((r, i) => (
            <tr key={i} className={r.pending ? "text-neutral-500" : ""}>
              <td className="nx-num p-2 whitespace-nowrap">{formatDate(r.date)}</td>
              <td className="p-2">{r.label}{r.pending && <span className="ms-1 text-[11px] text-amber-700">(بانتظار الاعتماد)</span>}</td>
              <td className="nx-num p-2 text-emerald-700">{r.in ? formatSAR(sar(r.in)) : ""}</td>
              <td className="nx-num p-2 text-rose-700">{r.out ? formatSAR(sar(r.out)) : ""}</td>
              <td className="nx-num p-2 font-medium text-navy-900">{formatSAR(sar(r.bal))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const cents = (v: unknown) => Math.round(Number(v ?? 0) * 100);
/** يبني سطور الكشف من الحركات والمصروفات (المرفوض لا يدخل) */
export function statementLines(
  moves: { kind: string; amount: unknown; date: Date; reference: string | null; createdAt: Date }[],
  spends: { number: number; description: string; amount: unknown; date: Date; status: PettySpendStatus; createdAt: Date }[],
): StatementLine[] {
  return [
    ...moves.map((m) => ({ date: m.date, createdAt: m.createdAt, label: m.kind === "FUND" ? `تغذية العهدة${m.reference ? ` (${m.reference})` : ""}` : "إعادة نقدية للحسابات", in: m.kind === "FUND" ? cents(m.amount) : 0, out: m.kind === "RETURN" ? cents(m.amount) : 0 })),
    ...spends.filter((s) => s.status !== "REJECTED").map((s) => ({ date: s.date, createdAt: s.createdAt, label: `${pettyNumber(s.number)} — ${s.description}`, in: 0, out: cents(s.amount), pending: s.status === "PENDING" })),
  ];
}
