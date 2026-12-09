import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { CLIENT_STATUS_LABELS } from "@/lib/clients";
import { db } from "@/lib/db";
import { transferClients } from "../transfer-actions";
import { CLIENTS_AR, countAr } from "@/lib/client-service-labels";

export const metadata = { title: "نقل العملاء بين الموظفين" };

export default async function TransferPage({ searchParams }: { searchParams: Promise<{ from?: string; done?: string }> }) {
  await requireSection("clients", "MANAGE");
  const sp = await searchParams;
  const [owners, users] = await Promise.all([
    db.user.findMany({ where: { managedClients: { some: { archivedAt: null } } }, select: { id: true, name: true, active: true, _count: { select: { managedClients: { where: { archivedAt: null } } } } }, orderBy: { name: "asc" } }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const from = owners.find((o) => o.id === sp.from);
  const clients = from ? await db.client.findMany({
    where: { accountManagerId: from.id, archivedAt: null }, orderBy: { name: "asc" },
    select: { id: true, name: true, status: true, city: true, _count: { select: { companies: true, deals: { where: { ownerId: from.id, stage: { notIn: ["WON", "LOST"] } } } } } },
  }) : [];

  return (
    <div className="space-y-6">
      <PageHeader title="نقل العملاء بين الموظفين" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "نقل العملاء" }]} />
      <p className="text-sm text-navy-100">عند إجازة موظف أو انتقاله أو لإعادة توزيع العملاء: اختر الموظف الحالي ثم العملاء والموظف المستلم. يمكن نقل الصفقات المفتوحة والمتابعات المعلّقة والشكاوى معهم، ويُشعَر المستلم بذلك.</p>
      {sp.done && <p className="rounded-lg bg-emerald-50 p-3 text-sm font-medium text-emerald-800">{sp.done.slice(0, 300)} ✅</p>}
      <form className="card flex flex-wrap items-end gap-2 p-5">
        <label className="min-w-0 flex-1 space-y-1 text-sm">
          <span className="font-semibold">الموظف الحالي (مدير الحساب)</span>
          <select name="from" defaultValue={from?.id ?? ""} className="input">
            <option value="">اختر الموظف</option>
            {owners.map((o) => <option key={o.id} value={o.id}>{o.name} ({countAr(o._count.managedClients, CLIENTS_AR)}){o.active ? "" : " — موقوف"}</option>)}
          </select>
        </label>
        <button className="btn-secondary">عرض عملائه</button>
      </form>

      {from && (
        <div className="card p-5">
          <ActionForm action={transferClients} submitLabel="نقل العملاء المختارين" confirm="تأكيد نقل العملاء المختارين؟">
            <input type="hidden" name="from" value={from.id} />
            <FieldGrid>
              <Field label="الموظف المستلم *">
                <select name="to" required defaultValue="" className="input">
                  <option value="" disabled>اختر الموظف</option>
                  {users.filter((u) => u.id !== from.id).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </Field>
              <div className="space-y-2 text-sm sm:col-span-2">
                <span className="font-semibold">ينتقل مع العملاء أيضاً:</span>
                <label className="flex items-center gap-2"><input type="checkbox" name="deals" defaultChecked className="size-4 accent-brand-600" /> صفقاته المفتوحة معهم</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="followups" defaultChecked className="size-4 accent-brand-600" /> متابعاته المعلّقة معهم</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="complaints" defaultChecked className="size-4 accent-brand-600" /> شكاواهم غير المحلولة المسندة إليه</label>
              </div>
            </FieldGrid>
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-semibold">العملاء ({clients.length}) — أزل العلامة عمن تريد إبقاءه</legend>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {clients.map((c) => (
                  <li key={c.id}>
                    <label className="flex min-w-0 items-start gap-2 rounded-lg border border-neutral-200 p-2 text-sm">
                      <input type="checkbox" name="ids" value={c.id} defaultChecked className="mt-0.5 size-4 shrink-0 accent-brand-600" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{c.name}</span>
                        <span className="text-xs text-neutral-500">{[CLIENT_STATUS_LABELS[c.status], c.city, countAr(c._count.companies, ["شركة واحدة", "شركتان", "شركات", "شركة"]), c._count.deals ? countAr(c._count.deals, ["صفقة مفتوحة", "صفقتان مفتوحتان", "صفقات مفتوحة", "صفقة مفتوحة"]) : null].filter(Boolean).join(" · ")}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          </ActionForm>
          <Link href="/clients/transfer" className="link mt-3 inline-block text-sm">اختيار موظف آخر</Link>
        </div>
      )}
    </div>
  );
}
