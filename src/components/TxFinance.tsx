// بطاقات المعاملة: سداد الرسوم الحكومية والربحية، والمعاملة الأم والفرعيات
import Link from "next/link";
import type { GovPayer, Prisma } from "@prisma/client";
import { GitBranch, Paperclip, Receipt, Trash2 } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import DateField from "@/components/ui/DateField";
import FilePicker from "@/components/ui/FilePicker";
import StageBadge from "@/components/ui/StageBadge";
import { addPayment, createChildren, deletePayment, linkParent, toggleReimbursed } from "@/app/(dashboard)/requests/finance-actions";
import { formatDate, formatSAR, txNumber } from "@/lib/format";
import { GOV_PAYER_LABELS, txProfit } from "@/lib/tx-finance";
import { dateKey, riyadhToday } from "@/lib/time";

type Payment = {
  id: string; amount: Prisma.Decimal; sadadNo: string | null; paidAt: Date; payer: GovPayer; reimbursedAt: Date | null; note: string | null;
  createdBy: { name: string }; receipts: { id: string; fileName: string }[];
};

export function PaymentsCard({ txId, payments, govFees, fee, externals, canEdit, canManage }: {
  txId: string; payments: Payment[]; govFees: Prisma.Decimal | null; fee: Prisma.Decimal | null;
  externals: { cost: Prisma.Decimal | null; status: string }[]; canEdit: boolean; canManage: boolean;
}) {
  if (!canEdit && !payments.length) return null;
  const p = txProfit({ fee, externals, payments });
  const expected = Number(govFees ?? 0);
  return (
    <div className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><Receipt size={16} /> الرسوم الحكومية والربحية</h2>
      {(payments.length > 0 || expected > 0) && (
        <p className="mt-1 text-xs text-neutral-500">
          المسدَّد {formatSAR(p.paid)}{expected > 0 && ` من ${formatSAR(expected)} المقدَّرة`}
          {p.unreimbursed > 0 && <span className="block font-semibold text-amber-700">دفعها المكتب ولم تُسترد من العميل: {formatSAR(p.unreimbursed)}</span>}
        </p>
      )}
      <ul className="mt-2 space-y-2">
        {payments.map((x) => (
          <li key={x.id} className="rounded-lg border border-neutral-100 p-2.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <b className="tabular-nums">{formatSAR(x.amount)}</b>
              <span className="text-[11px] text-neutral-500">{formatDate(x.paidAt)}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
              <Badge className={x.payer === "OFFICE" ? "bg-amber-50 text-amber-700 ring-amber-200" : "bg-sky-50 text-sky-700 ring-sky-200"}>{GOV_PAYER_LABELS[x.payer]}</Badge>
              {x.payer === "OFFICE" && (x.reimbursedAt
                ? <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">استُردت {formatDate(x.reimbursedAt)}</Badge>
                : <Badge className="bg-rose-50 text-rose-700 ring-rose-200">لم تُسترد</Badge>)}
              {x.sadadNo && <span className="text-neutral-500" dir="ltr">#{x.sadadNo}</span>}
            </div>
            {x.note && <p className="mt-1 text-xs text-neutral-600">{x.note}</p>}
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
              {x.receipts.map((r) => <a key={r.id} href={`/api/files/${r.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-brand-700 hover:underline"><Paperclip size={12} /> الإيصال</a>)}
              {canEdit && x.payer === "OFFICE" && (
                <form action={toggleReimbursed}><input type="hidden" name="id" value={x.id} /><button className="text-brand-700 hover:underline">{x.reimbursedAt ? "إلغاء الاسترداد" : "تم الاسترداد من العميل"}</button></form>
              )}
              {canManage && (
                <form action={deletePayment}><input type="hidden" name="id" value={x.id} /><button className="text-neutral-400 hover:text-rose-600" aria-label="حذف السداد"><Trash2 size={13} /></button></form>
              )}
            </div>
          </li>
        ))}
      </ul>
      {canEdit && (
        <details className="mt-2 border-t border-neutral-100 pt-2">
          <summary className="cursor-pointer select-none text-sm font-medium">تسجيل سداد رسوم</summary>
          <ActionForm action={addPayment} submitLabel="حفظ السداد" className="mt-2 space-y-2">
            <input type="hidden" name="id" value={txId} />
            <div className="grid grid-cols-2 gap-2">
              <input name="amount" inputMode="decimal" dir="ltr" required placeholder="المبلغ" className="input" aria-label="المبلغ" />
              <input name="sadadNo" dir="ltr" maxLength={60} placeholder="رقم السداد" className="input" aria-label="رقم السداد" />
            </div>
            <DateField name="paidAt" defaultValue={dateKey(riyadhToday())} ariaLabel="تاريخ السداد" />
            <select name="payer" defaultValue="OFFICE" className="input" aria-label="من دفع">
              {Object.entries(GOV_PAYER_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <input name="note" maxLength={500} placeholder="ملاحظة (اختياري)" className="input" aria-label="ملاحظة" />
            <FilePicker name="receipt" accept="application/pdf,image/jpeg,image/png,image/webp" />
          </ActionForm>
        </details>
      )}
      {canEdit && (p.fee > 0 || p.external > 0) && (
        <dl className="mt-3 space-y-1 border-t border-neutral-100 pt-3 text-xs">
          <div className="flex justify-between"><dt className="text-neutral-500">أتعاب المكتب</dt><dd className="tabular-nums">{formatSAR(p.fee)}</dd></div>
          {p.external > 0 && <div className="flex justify-between"><dt className="text-neutral-500">تكلفة الإسناد الخارجي</dt><dd className="tabular-nums">− {formatSAR(p.external)}</dd></div>}
          {p.unreimbursed > 0 && <div className="flex justify-between"><dt className="text-neutral-500">رسوم لم تُسترد</dt><dd className="tabular-nums">− {formatSAR(p.unreimbursed)}</dd></div>}
          <div className="flex justify-between text-sm font-semibold"><dt>صافي الربح <span className="text-[11px] font-normal text-neutral-500">(قبل وقت الفريق)</span></dt><dd className={`tabular-nums ${p.profit < 0 ? "text-rose-600" : "text-emerald-700"}`}>{formatSAR(p.profit)}</dd></div>
        </dl>
      )}
    </div>
  );
}

type Child = { id: string; number: number; title: string; stage: { name: string; kind: "OPEN" | "DONE" | "CANCELLED"; color: string | null }; assignee: { name: string } | null; dueDate: Date | null };
type Svc = { id: string; name: string; govEntity: { name: string } | null };

export function ChildrenCard({ txId, parent, subs: children, services, canEdit }: {
  txId: string; parent: { id: string; number: number; title: string } | null; subs: Child[]; services: Svc[]; canEdit: boolean;
}) {
  if (!parent && !children.length && !canEdit) return null;
  const done = children.filter((c) => c.stage.kind !== "OPEN").length;
  const groups = Object.entries(Object.groupBy(services, (s) => s.govEntity?.name ?? "خدمات عامة"));
  return (
    <div className="card p-4">
      <h2 className="flex items-center justify-between gap-2 font-semibold">
        <span className="flex items-center gap-2"><GitBranch size={16} /> {parent ? "المعاملة الأم" : "المعاملات الفرعية"}</span>
        {children.length > 0 && <span className="text-xs font-normal text-neutral-500 tabular-nums" dir="ltr">{done}/{children.length}</span>}
      </h2>
      {parent && (
        <p className="mt-2 text-sm">فرعية من <Link href={`/requests/all/${parent.id}`} className="link" dir="ltr">{txNumber(parent.number)}</Link> — {parent.title}</p>
      )}
      {children.length > 0 && (
        <>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-neutral-200"><div className="h-full bg-emerald-500" style={{ width: `${(done / children.length) * 100}%` }} /></div>
          <ul className="mt-2 space-y-2">
            {children.map((c) => (
              <li key={c.id} className="text-sm">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Link href={`/requests/all/${c.id}`} className="link" dir="ltr">{txNumber(c.number)}</Link>
                  <span className="min-w-0 break-words">{c.title}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-500">
                  <StageBadge name={c.stage.name} kind={c.stage.kind} color={c.stage.color} />
                  {c.assignee?.name ?? "بدون مسؤول"}{c.dueDate && ` — ${formatDate(c.dueDate)}`}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {canEdit && !parent && (
        <details className="mt-2 border-t border-neutral-100 pt-2">
          <summary className="cursor-pointer select-none text-sm font-medium">إضافة معاملات فرعية</summary>
          <ActionForm action={createChildren} submitLabel="إنشاء الفرعيات" className="mt-2 space-y-2">
            <input type="hidden" name="id" value={txId} />
            <p className="text-xs text-neutral-500">اختر الخدمات: تُنشأ معاملة لكل خدمة لنفس الشركة، بمسؤول ومدة وخطوات تلقائية.</p>
            <div className="max-h-60 space-y-2 overflow-y-auto rounded-lg border border-neutral-100 p-2">
              {groups.map(([g, list]) => (
                <fieldset key={g}>
                  <legend className="text-xs font-semibold text-neutral-500">{g}</legend>
                  {list!.map((s) => (
                    <label key={s.id} className="flex items-center gap-2 py-0.5 text-sm">
                      <input type="checkbox" name="serviceIds" value={s.id} className="size-4 accent-brand-600" /> {s.name}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
          </ActionForm>
        </details>
      )}
      {canEdit && !children.length && (
        <details className="mt-2 border-t border-neutral-100 pt-2">
          <summary className="cursor-pointer select-none text-sm font-medium">{parent ? "تغيير أو فك الارتباط" : "ربطها بمعاملة أم"}</summary>
          <ActionForm action={linkParent} submitLabel="حفظ" tone="success" resetOnSuccess={false} className="mt-2 space-y-2">
            <input type="hidden" name="id" value={txId} />
            <input name="parent" dir="ltr" defaultValue={parent ? txNumber(parent.number) : ""} placeholder="NGT2026-00012" className="input" aria-label="رقم المعاملة الأم" />
            <p className="text-xs text-neutral-500">اترك الحقل فارغاً لفك الارتباط.</p>
          </ActionForm>
        </details>
      )}
    </div>
  );
}
