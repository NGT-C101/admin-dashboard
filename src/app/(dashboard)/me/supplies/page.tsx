// طلب مستلزمات مكتبية (لكل الموظفين): الأصناف المتاحة حسب التصنيف، وطلباتي وحالتها
import ActionForm from "@/components/ui/ActionForm";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { SR_LABELS, SR_STYLES, SUPPLY_CAT_LABELS, supplyRequestNumber } from "@/lib/office";
import { cancelSupplyRequest, requestSupplies } from "../../admin-affairs/supplies/actions";

export const metadata = { title: "طلب مستلزمات" };

export default async function MySuppliesPage() {
  const user = await requireUser();
  const [items, mine] = await Promise.all([
    db.supplyItem.findMany({ where: { active: true }, orderBy: [{ category: "asc" }, { name: "asc" }] }),
    db.supplyRequest.findMany({ where: { requesterId: user.id }, include: { lines: { include: { item: { select: { name: true, unit: true } } } } }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  const cats = [...new Set(items.map((i) => i.category))];
  return (
    <div className="space-y-6">
      <PageHeader title="طلب مستلزمات" subtitle="حدد الكميات ثم أرسل الطلب — تصرفه الشؤون الإدارية ويصلك إشعار" crumbs={[{ label: "خدماتي", href: "/me" }, { label: "طلب مستلزمات" }]} />
      {items.length > 0 ? (
        <section className="card p-5">
          <ActionForm action={requestSupplies} submitLabel="إرسال الطلب" className="space-y-5">
            {cats.map((c) => (
              <div key={c}>
                <h2 className="mb-2 text-sm font-bold text-navy-900">{SUPPLY_CAT_LABELS[c]}</h2>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {items.filter((i) => i.category === c).map((i) => (
                    <label key={i.id} className="flex items-center justify-between gap-2 rounded-lg bg-neutral-50 px-3 py-2 text-sm ring-1 ring-neutral-200">
                      <span>{i.name}<span className={`block text-[11px] ${i.stock > 0 ? "text-emerald-700" : "text-rose-700"}`}>{i.stock > 0 ? "متوفر" : "غير متوفر حالياً"} · {i.unit}</span></span>
                      <input name={`q_${i.id}`} type="number" min={0} max={500} placeholder="0" aria-label={`كمية ${i.name}`} className="input !w-20 !py-1 text-center" />
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <Field label="ملاحظة (اختياري)"><input name="note" maxLength={300} className="input" /></Field>
          </ActionForm>
        </section>
      ) : <p className="card p-6 text-center text-sm text-neutral-500">لم تُضف أصناف بعد.</p>}

      <section className="card p-0">
        <h2 className="p-4 text-base font-bold">طلباتي</h2>
        <ul className="divide-y divide-neutral-100">
          {mine.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="w-28 text-xs text-neutral-500"><span dir="ltr">{supplyRequestNumber(r.number)}</span><span className="block">{formatDate(r.createdAt)}</span></span>
              <span className="min-w-0 flex-1 text-xs">{r.lines.map((l) => `${l.item.name} ×${l.qty}${l.issued !== null && l.issued !== l.qty ? ` (صُرف ${l.issued})` : ""}`).join("، ")}{r.rejectReason && <span className="block text-rose-700">{r.rejectReason}</span>}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] ${SR_STYLES[r.status]}`}>{r.status === "ISSUED" && r.lines.some((l) => (l.issued ?? 0) < l.qty) ? "صُرف جزئياً" : SR_LABELS[r.status]}</span>
              {r.status === "PENDING" && <form action={cancelSupplyRequest}><input type="hidden" name="id" value={r.id} /><button className="text-xs text-red-700 hover:underline">إلغاء</button></form>}
            </li>
          ))}
          {mine.length === 0 && <li className="p-6 text-center text-sm text-neutral-500">لا توجد طلبات.</li>}
        </ul>
      </section>
    </div>
  );
}
