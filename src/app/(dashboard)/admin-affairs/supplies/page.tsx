// مخزون المستلزمات: طلبات الصرف، الأصناف وأرصدتها، ما بلغ حد الطلب (وطلب شراء بضغطة)، والاستهلاك هذا الشهر حسب الإدارة
import Link from "next/link";
import { AlertTriangle, Inbox, Package, PackageMinus } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import { Field } from "@/components/ui/Field";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { DEPARTMENT_LABELS } from "@/lib/nav";
import { formatDate } from "@/lib/format";
import { MOVE_LABELS, SUPPLY_CAT_LABELS, isLow, suggestQty, supplyRequestNumber } from "@/lib/office";
import { purchaseNumber } from "@/lib/purchases";
import { riyadhToday } from "@/lib/time";
import { issueSupplyRequest, moveStock, rejectSupplyRequest, restockPurchase, saveSupplyItem, toggleSupplyItem } from "./actions";

export const metadata = { title: "المستلزمات" };

type It = { id: string; name: string; unit: string; category: string; minStock: number; reorderQty: number | null; location: string | null };
function ItemFields({ i }: { i?: It }) {
  return (
    <>
      {i && <input type="hidden" name="id" value={i.id} />}
      <Field label="الصنف"><input name="name" required maxLength={80} defaultValue={i?.name} placeholder="ورق تصوير A4" className="input" /></Field>
      <Field label="التصنيف"><select name="category" defaultValue={i?.category ?? "STATIONERY"} className="input">{Object.entries(SUPPLY_CAT_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="الوحدة"><input name="unit" maxLength={20} defaultValue={i?.unit ?? "حبة"} placeholder="رزمة، علبة، كرتون" className="input" /></Field>
      {!i && <Field label="الرصيد الافتتاحي"><input name="stock" type="number" min={0} defaultValue={0} className="input" /></Field>}
      <Field label="حد إعادة الطلب"><input name="minStock" type="number" min={0} defaultValue={i?.minStock ?? 0} className="input" /></Field>
      <Field label="كمية الشراء المقترحة"><input name="reorderQty" type="number" min={0} defaultValue={i?.reorderQty ?? ""} className="input" /></Field>
      <Field label="مكان التخزين"><input name="location" maxLength={60} defaultValue={i?.location ?? ""} className="input" /></Field>
    </>
  );
}

export default async function SuppliesAdminPage() {
  const user = await requireSection("admin-affairs");
  const edit = can(user, "admin-affairs", "EDIT");
  const today = riyadhToday();
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1) - 3 * 3600000);
  const [items, pending, recent, monthOut, openPurchases] = await Promise.all([
    db.supplyItem.findMany({ orderBy: [{ active: "desc" }, { category: "asc" }, { name: "asc" }] }),
    db.supplyRequest.findMany({ where: { status: "PENDING" }, include: { requester: { select: { name: true } }, lines: { include: { item: { select: { name: true, unit: true, stock: true } } } } }, orderBy: { createdAt: "asc" } }),
    db.supplyMove.findMany({ orderBy: { createdAt: "desc" }, take: 15, include: { item: { select: { name: true } }, createdBy: { select: { name: true } } } }),
    db.supplyMove.findMany({ where: { kind: "OUT", createdAt: { gte: monthStart } }, select: { qty: true, itemId: true, request: { select: { requester: { select: { department: true, employee: { select: { orgDepartment: true } } } } } } } }),
    db.purchaseItem.findMany({ where: { supplyItemId: { not: null }, purchase: { status: { in: ["PENDING_MANAGER", "PENDING_APPROVAL", "APPROVED"] } } }, select: { supplyItemId: true, purchase: { select: { id: true, number: true } } } }),
  ]);
  const low = items.filter((i) => i.active && isLow(i));
  const onOrder = new Map(openPurchases.map((p) => [p.supplyItemId!, p.purchase]));
  const issuedMonth = monthOut.reduce((s, m) => s - m.qty, 0);
  const byDept = new Map<string, number>();
  const byItem = new Map<string, number>();
  for (const m of monthOut) {
    const r = m.request?.requester;
    const k = r?.employee?.orgDepartment ?? (r?.department ? DEPARTMENT_LABELS[r.department] ?? r.department : "غير محدد");
    byDept.set(k, (byDept.get(k) ?? 0) - m.qty);
    byItem.set(m.itemId, (byItem.get(m.itemId) ?? 0) - m.qty);
  }
  const name = new Map(items.map((i) => [i.id, i.name]));

  return (
    <div className="space-y-6">
      <PageHeader title="المستلزمات" subtitle="مخزون القرطاسية والطباعة والضيافة والنظافة — الطلبات تأتي من «طلب مستلزمات» في خدماتي"
        crumbs={[{ label: "الشؤون الإدارية" }, { label: "المستلزمات" }]}
        actions={<Link href="/me/supplies" prefetch={false} className="btn-secondary">صفحة الطلب</Link>} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi label="الأصناف" value={items.filter((i) => i.active).length} icon={Package} />
        <Kpi label="بلغت حد الطلب" value={low.length} tone={low.length ? "text-gold-300" : "text-white"} icon={AlertTriangle} />
        <Kpi label="طلبات بانتظار الصرف" value={pending.length} tone={pending.length ? "text-gold-300" : "text-white"} icon={Inbox} />
        <Kpi label="المصروف هذا الشهر" value={issuedMonth} hint="مجموع الوحدات" icon={PackageMinus} />
      </div>

      {pending.length > 0 && (
        <section className="card p-0">
          <h2 className="p-4 text-base font-bold">طلبات بانتظار الصرف</h2>
          <ul className="divide-y divide-neutral-100">
            {pending.map((r) => (
              <li key={r.id} className="space-y-2 px-4 py-3 text-sm">
                <p><b dir="ltr">{supplyRequestNumber(r.number)}</b> · {r.requester.name} · <span className="text-xs text-neutral-500">{formatDate(r.createdAt)}</span>{r.note && <span className="block text-xs text-neutral-600">{r.note}</span>}</p>
                {edit ? (
                  <div className="flex flex-wrap items-start gap-4">
                    <ActionForm action={issueSupplyRequest} submitLabel="صرف" resetOnSuccess={false} className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={r.id} />
                      {r.lines.map((l) => (
                        <label key={l.id} className="text-xs">
                          <span className="block">{l.item.name} — طُلب {l.qty} <span className={l.item.stock < l.qty ? "text-rose-700" : "text-neutral-500"}>(الرصيد {l.item.stock})</span></span>
                          <input name={`i_${l.itemId}`} type="number" min={0} max={l.qty} defaultValue={Math.min(l.qty, Math.max(l.item.stock, 0))} aria-label={`الكمية المصروفة من ${l.item.name}`} className="input !w-24 !py-1" />
                        </label>
                      ))}
                    </ActionForm>
                    <Collapsible label="رفض">
                      <ActionForm action={rejectSupplyRequest} submitLabel="رفض" className="flex items-end gap-2"><input type="hidden" name="id" value={r.id} /><input name="reason" required maxLength={300} placeholder="السبب" aria-label="سبب الرفض" className="input" /></ActionForm>
                    </Collapsible>
                  </div>
                ) : <p className="text-xs">{r.lines.map((l) => `${l.item.name} ×${l.qty}`).join("، ")}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {low.length > 0 && (
        <section className="card p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold">أصناف بلغت حد إعادة الطلب</h2>
            {edit && low.some((i) => !onOrder.has(i.id)) && <ActionForm action={restockPurchase} submitLabel="إنشاء طلب شراء للناقص" resetOnSuccess={false}><span /></ActionForm>}
          </div>
          <ul className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {low.map((i) => {
              const po = onOrder.get(i.id);
              return (
                <li key={i.id} className="rounded-lg bg-amber-50 px-3 py-2 ring-1 ring-amber-200">
                  <b>{i.name}</b> <span className="text-xs">الرصيد {i.stock} / الحد {i.minStock} · يُقترح {suggestQty(i)} {i.unit}</span>
                  {po && <Link href={`/admin-affairs/procurement/${po.id}`} prefetch={false} className="block text-xs link">عليه طلب شراء {purchaseNumber(po.number)}</Link>}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-neutral-500">عند تسجيل استلام طلب الشراء تُضاف الكميات للمخزون تلقائياً.</p>
        </section>
      )}

      <section className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>الصنف</th><th>التصنيف</th><th>الرصيد</th><th>حد الطلب</th><th /></tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className={i.active ? "" : "opacity-50"}>
                <td><b>{i.name}</b><span className="block text-xs text-neutral-500">{i.unit}{i.location ? ` · ${i.location}` : ""}</span></td>
                <td className="text-sm">{SUPPLY_CAT_LABELS[i.category]}</td>
                <td className={`tabular-nums font-semibold ${isLow(i) ? "text-amber-700" : ""}`}>{i.stock}</td>
                <td className="tabular-nums text-sm">{i.minStock || "—"}</td>
                <td>
                  {edit && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Collapsible label="إضافة / جرد">
                        <ActionForm action={moveStock} submitLabel="حفظ" className="flex flex-wrap items-end gap-2">
                          <input type="hidden" name="id" value={i.id} />
                          <select name="mode" aria-label="نوع الحركة" className="input !w-36"><option value="add">إضافة كمية</option><option value="count">الرصيد بعد الجرد</option></select>
                          <input name="qty" type="number" min={0} required aria-label="الكمية" className="input !w-24" />
                          <input name="note" maxLength={200} placeholder="ملاحظة" aria-label="ملاحظة" className="input !w-40" />
                        </ActionForm>
                      </Collapsible>
                      <Collapsible label="تعديل"><ActionForm action={saveSupplyItem} submitLabel="حفظ" resetOnSuccess={false} className="grid gap-2 sm:grid-cols-2"><ItemFields i={i} /></ActionForm></Collapsible>
                      <form action={toggleSupplyItem}><input type="hidden" name="id" value={i.id} /><button className="text-xs link">{i.active ? "إيقاف" : "تفعيل"}</button></form>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-neutral-500">لا توجد أصناف — أضف أول صنف.</td></tr>}
          </tbody>
        </table>
        {edit && <div className="border-t border-neutral-100 p-4"><Collapsible label="إضافة صنف"><ActionForm action={saveSupplyItem} submitLabel="إضافة" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><ItemFields /></ActionForm></Collapsible></div>}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-5">
          <h2 className="mb-2 text-base font-bold">الاستهلاك هذا الشهر حسب الإدارة</h2>
          <ul className="divide-y divide-neutral-100 text-sm">{[...byDept.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k} className="flex justify-between py-1.5"><span>{k}</span><b className="tabular-nums">{v}</b></li>)}</ul>
          {byDept.size === 0 && <p className="text-sm text-neutral-500">لا صرف هذا الشهر.</p>}
        </section>
        <section className="card p-5">
          <h2 className="mb-2 text-base font-bold">الأكثر صرفاً هذا الشهر</h2>
          <ul className="divide-y divide-neutral-100 text-sm">{[...byItem.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => <li key={k} className="flex justify-between py-1.5"><span>{name.get(k)}</span><b className="tabular-nums">{v}</b></li>)}</ul>
          {byItem.size === 0 && <p className="text-sm text-neutral-500">لا صرف هذا الشهر.</p>}
        </section>
        <section className="card p-5">
          <h2 className="mb-2 text-base font-bold">آخر الحركات</h2>
          <ul className="divide-y divide-neutral-100 text-xs">{recent.map((m) => <li key={m.id} className="flex justify-between gap-2 py-1.5"><span>{MOVE_LABELS[m.kind]} · {m.item.name}<span className="block text-neutral-500">{m.createdBy.name}{m.note ? ` · ${m.note}` : ""}</span></span><b className={`tabular-nums ${m.qty < 0 ? "text-rose-700" : "text-emerald-700"}`} dir="ltr">{m.qty > 0 ? "+" : ""}{m.qty} → {m.balance}</b></li>)}</ul>
          {recent.length === 0 && <p className="text-sm text-neutral-500">لا حركات بعد.</p>}
        </section>
      </div>
    </div>
  );
}
