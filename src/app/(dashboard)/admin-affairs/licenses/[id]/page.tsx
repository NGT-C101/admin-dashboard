// صفحة البند: الحالة والتكلفة والمسؤول، التجديد (مع تسجيل المصروف)، نسخ الرخصة، سجل التجديدات، الإلغاء والتعديل
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import OrgItemFields from "@/components/org-items/OrgItemFields";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR } from "@/lib/format";
import { ORG_STATE_LABELS, ORG_STATE_STYLES, ORG_TYPE_LABELS, annualCost, cycleLabel, monthlyCost, nextExpiry, orgDaysTo, orgItemNumber, orgState, seatsState } from "@/lib/org-items";
import { dateKey, riyadhToday } from "@/lib/time";
import { deleteOrgDoc, deleteOrgItem, renewOrgItem, setOrgItemStatus, updateOrgItem, uploadOrgDoc } from "../actions";

export default async function OrgItemPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const i = await db.orgItem.findUnique({
    where: { id },
    include: {
      owner: { select: { name: true } },
      documents: { orderBy: { createdAt: "desc" }, select: { id: true, fileName: true, createdAt: true } },
      renewals: { orderBy: { createdAt: "desc" }, include: { createdBy: { select: { name: true } }, expense: { select: { id: true, number: true } } } },
    },
  });
  if (!i) notFound();
  const view = can(user, "admin-affairs", "VIEW");
  if (!view && i.ownerId !== user.id) redirect("/");
  const edit = can(user, "admin-affairs", "EDIT");
  const manage = can(user, "admin-affairs", "MANAGE");
  const actor = edit || i.ownerId === user.id;
  const accounts = can(user, "accounts", "EDIT");
  const today = riyadhToday();
  const st = orgState(i, today);
  const cost = i.cost === null ? null : Number(i.cost);
  const seats = seatsState(i.seats, i.seatsUsed);
  const suggest = nextExpiry(i.expiryDate, i.everyMonths, today);
  const users = edit ? await db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [];

  return (
    <div className="space-y-6">
      <PageHeader title={i.title} subtitle={`${ORG_TYPE_LABELS[i.type]}${i.provider ? ` · ${i.provider}` : ""}`}
        crumbs={[{ label: "الشؤون الإدارية" }, ...(view ? [{ label: "التراخيص والاشتراكات", href: "/admin-affairs/licenses" }] : []), { label: orgItemNumber(i.number) }]}
        actions={i.website ? <a href={i.website} target="_blank" rel="noopener noreferrer" className="btn-secondary">فتح البوابة</a> : undefined} />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs text-neutral-500">الحالة</p>
          <p className="mt-1"><span className={`rounded-full px-2.5 py-0.5 text-sm ${ORG_STATE_STYLES[st]}`}>{ORG_STATE_LABELS[st]}</span></p>
          <p className="mt-1 text-xs text-neutral-600">{i.expiryDate ? `ينتهي ${formatDate(i.expiryDate)}${st !== "cancelled" ? ` (${orgDaysTo(i.expiryDate, today) >= 0 ? `بعد ${orgDaysTo(i.expiryDate, today)} يوماً` : `منذ ${-orgDaysTo(i.expiryDate, today)} يوماً`})` : ""}` : "لم يُسجَّل تاريخ الانتهاء"}</p>
          {i.cancelReason && <p className="mt-1 text-xs text-neutral-500">سبب الإلغاء: {i.cancelReason}</p>}
        </div>
        <div className="card p-4">
          <p className="text-xs text-neutral-500">الدورة والتكلفة</p>
          <p className="mt-1 font-semibold">{cycleLabel(i.everyMonths)}{cost !== null ? ` · ${formatSAR(cost)}` : ""}</p>
          {i.everyMonths && cost !== null && <p className="text-xs text-neutral-600">شهرياً {formatSAR(monthlyCost({ cost, everyMonths: i.everyMonths }))} · سنوياً {formatSAR(annualCost({ cost, everyMonths: i.everyMonths }))}</p>}
          {i.autoRenew && <p className="mt-1 text-xs text-navy-700">يتجدد تلقائياً — تأكد من صلاحية وسيلة الدفع</p>}
        </div>
        <div className="card p-4">
          <p className="text-xs text-neutral-500">المسؤول عن المتابعة</p>
          <p className="mt-1 font-semibold">{i.owner?.name ?? "الشؤون الإدارية"}</p>
          <p className="text-xs text-neutral-600">التذكير قبل {i.remindDays} يوماً</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-neutral-500">المرجع</p>
          <p className="mt-1 font-semibold" dir="ltr">{i.reference ?? "—"}</p>
          {i.seats ? <p className={`text-xs ${seats === "over" ? "text-red-700" : seats === "idle" ? "text-amber-700" : "text-neutral-600"}`}>المستخدمون: {i.seatsUsed ?? "؟"} من {i.seats}{seats === "idle" ? " — يمكن تقليل الاشتراك" : seats === "over" ? " — تجاوز المشترك به" : ""}</p> : null}
        </div>
      </div>
      {i.notes && <p className="card whitespace-pre-line p-4 text-sm text-neutral-700">{i.notes}</p>}

      {actor && i.status === "ACTIVE" && (
        <section className="card p-5">
          <h2 className="mb-3 text-base font-bold">تسجيل التجديد</h2>
          <ActionForm action={renewOrgItem} submitLabel="حفظ التجديد" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input type="hidden" name="id" value={i.id} />
            <Field label="تاريخ الانتهاء الجديد"><DateField name="newExpiry" required defaultValue={suggest ? dateKey(suggest) : undefined} /></Field>
            <Field label="تكلفة التجديد (ر.س)"><input name="cost" inputMode="decimal" defaultValue={cost !== null ? String(cost) : ""} className="input" /></Field>
            <Field label="ملاحظة"><input name="notes" maxLength={300} placeholder="رقم الإيصال أو السداد" className="input" /></Field>
            {accounts && (
              <div className="space-y-1">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="asExpense" /> تسجيله مصروفاً اليوم</label>
                <select name="method" aria-label="طريقة الدفع" defaultValue="BANK_TRANSFER" className="input">
                  <option value="BANK_TRANSFER">تحويل بنكي</option><option value="CARD">بطاقة</option><option value="CASH">نقداً</option><option value="OTHER">أخرى</option>
                </select>
              </div>
            )}
          </ActionForm>
          {!accounts && <p className="mt-2 text-xs text-neutral-500">تسجيل التكلفة مصروفاً تقوم به الحسابات.</p>}
        </section>
      )}

      <section className="card p-0">
        <h2 className="p-4 text-base font-bold">نسخ الرخصة والمستندات</h2>
        <ul className="divide-y divide-neutral-100">
          {i.documents.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-4 py-2 text-sm">
              <a href={`/api/files/${d.id}`} target="_blank" className="link min-w-0 flex-1 truncate">{d.fileName}</a>
              <span className="text-xs text-neutral-500">{formatDate(d.createdAt)}</span>
              {edit && <form action={deleteOrgDoc}><input type="hidden" name="docId" value={d.id} /><button className="text-xs text-red-700 hover:underline">حذف</button></form>}
            </li>
          ))}
          {i.documents.length === 0 && <li className="p-4 text-center text-sm text-neutral-500">لم تُرفع نسخة بعد.</li>}
        </ul>
        {actor && (
          <div className="border-t border-neutral-100 p-4">
            <ActionForm action={uploadOrgDoc} submitLabel="رفع" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="id" value={i.id} />
              <FilePicker name="file" accept="application/pdf,image/jpeg,image/png,image/webp" label="اختر الملف (PDF أو صورة)" />
            </ActionForm>
          </div>
        )}
      </section>

      <section className="card p-0">
        <h2 className="p-4 text-base font-bold">سجل التجديدات</h2>
        <ul className="divide-y divide-neutral-100">
          {i.renewals.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="w-24 text-xs text-neutral-500">{formatDate(r.createdAt)}</span>
              <span className="min-w-0 flex-1">{r.prevExpiry ? `${formatDate(r.prevExpiry)} ← ` : ""}<b>{formatDate(r.newExpiry)}</b><span className="block text-xs text-neutral-500">{r.createdBy.name}{r.notes ? ` · ${r.notes}` : ""}</span></span>
              {r.cost !== null && <span className="tabular-nums font-semibold">{formatSAR(Number(r.cost))}</span>}
              {r.expense && (accounts || can(user, "accounts", "VIEW")
                ? <Link href={`/accounts/expenses/${r.expense.id}`} prefetch={false} className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-800">مسجّل مصروفاً</Link>
                : <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-800">مسجّل مصروفاً</span>)}
            </li>
          ))}
          {i.renewals.length === 0 && <li className="p-4 text-center text-sm text-neutral-500">لا توجد تجديدات مسجلة.</li>}
        </ul>
      </section>

      {edit && (
        <div className="space-y-3">
          <Collapsible label="تعديل البيانات">
            <ActionForm action={updateOrgItem} submitLabel="حفظ" resetOnSuccess={false}><OrgItemFields i={i} users={users} /></ActionForm>
          </Collapsible>
          {i.status === "ACTIVE" ? (
            <Collapsible label="إلغاء البند (لن يُجدَّد)">
              <ActionForm action={setOrgItemStatus} submitLabel="إلغاء البند" className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="id" value={i.id} /><input type="hidden" name="op" value="cancel" />
                <Field label="السبب"><input name="reason" required maxLength={300} placeholder="استُغني عنه / استُبدل بغيره" className="input" /></Field>
              </ActionForm>
            </Collapsible>
          ) : (
            <ActionForm action={setOrgItemStatus} submitLabel="إعادة التفعيل" resetOnSuccess={false}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="op" value="activate" /></ActionForm>
          )}
          {manage && !i.renewals.some((r) => r.expenseId) && (
            <form action={deleteOrgItem}><input type="hidden" name="id" value={i.id} /><button className="text-sm text-red-700 hover:underline">حذف البند نهائياً</button></form>
          )}
        </div>
      )}
    </div>
  );
}
