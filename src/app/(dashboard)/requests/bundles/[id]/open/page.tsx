// فتح باقة خدمات لشركة: اختيار الشركة ثم مراجعة توزيع السعر والمسؤول والموعد
import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import OverdueBanner from "@/components/clients/OverdueBanner";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { splitPrice } from "@/lib/service-insights";
import { PRIORITY_LABELS } from "@/lib/transactions";
import { openBundle } from "../../../bundle-actions";
import { loadTxOptions } from "../../../fields";

export const metadata = { title: "فتح باقة خدمات" };

export default async function OpenBundlePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ companyId?: string }> }) {
  const user = await requireSection("requests", "EDIT");
  const { id } = await params;
  const sp = await searchParams;
  const bundle = await db.serviceBundle.findFirst({
    where: { id, active: true },
    include: { items: { orderBy: { order: "asc" }, include: { serviceType: { select: { id: true, name: true, active: true, stdFee: true, stdGovFees: true, slaDays: true } } } } },
  });
  if (!bundle) notFound();
  const crumbs = [{ label: "المعاملات", href: "/requests/all" }, { label: "باقات الخدمات", href: "/requests/bundles" }, { label: bundle.name }];
  const options = await loadTxOptions(db);
  const company = sp.companyId ? await db.company.findFirst({ where: { id: sp.companyId, client: { archivedAt: null } }, select: { id: true, name: true, clientId: true, client: { select: { name: true } } } }) : null;

  if (!company) {
    const byClient = Object.entries(Object.groupBy(options.companies, (c) => c.client.name));
    return (
      <div className="space-y-6">
        <PageHeader title={`فتح باقة «${bundle.name}»`} crumbs={crumbs} />
        <form method="get" className="card space-y-4 p-5">
          <Field label="الشركة *">
            <select name="companyId" required defaultValue="" className="input">
              <option value="" disabled>اختر الشركة</option>
              {byClient.map(([cl, list]) => <optgroup key={cl} label={cl}>{list!.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
            </select>
          </Field>
          <button className="btn-primary">التالي</button>
        </form>
      </div>
    );
  }

  const services = bundle.items.map((i) => i.serviceType).filter((s) => s.active);
  const fees = splitPrice(Number(bundle.price), services.map((s) => (s.stdFee != null ? Number(s.stdFee) : null)));
  const gov = services.reduce((a, s) => a + Number(s.stdGovFees ?? 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader title={`فتح باقة «${bundle.name}»`} crumbs={crumbs} />
      <OverdueBanner clientId={company.clientId} showAmounts={can(user, "accounts")} />
      <div className="card space-y-4 p-5">
        <p className="text-sm">
          الشركة: <b>{company.name}</b> <span className="text-neutral-500">({company.client.name})</span>{" "}
          <Link href={`/requests/bundles/${bundle.id}/open`} prefetch={false} className="link text-xs">تغيير</Link>
        </p>
        <div className="overflow-x-auto">
          <table className="table text-sm">
            <thead><tr><th>#</th><th>المعاملة</th><th>المدة المعيارية</th><th>الأتعاب (من سعر الباقة)</th><th>الرسوم الحكومية المعتادة</th></tr></thead>
            <tbody>
              {services.map((s, i) => (
                <tr key={s.id}>
                  <td className="tabular-nums">{i + 1}</td><td className="font-medium">{s.name}</td>
                  <td className="tabular-nums">{s.slaDays ? `${s.slaDays} يوم` : "—"}</td>
                  <td className="tabular-nums">{formatSAR(fees[i])}</td>
                  <td className="tabular-nums">{s.stdGovFees != null ? formatSAR(Number(s.stdGovFees)) : "—"}</td>
                </tr>
              ))}
              <tr className="font-semibold"><td /><td>الإجمالي</td><td /><td className="tabular-nums">{formatSAR(Number(bundle.price))}</td><td className="tabular-nums">{gov ? formatSAR(gov) : "—"}</td></tr>
            </tbody>
          </table>
        </div>
        {services.some((s) => s.stdFee == null) && <p className="text-xs text-amber-700">بعض الخدمات بلا أتعاب معتادة، فوُزّع عليها بمتوسط أتعاب باقي خدمات الباقة.</p>}
        <p className="text-xs text-neutral-500">تُفتح معاملة رئيسية باسم الباقة لمتابعتها كاملة، وتحتها {services.length} معاملات فرعية لكل منها مسار خدمتها ومدتها.</p>
        <ActionForm action={openBundle} submitLabel={`فتح الباقة (${services.length + 1} معاملات)`}>
          <input type="hidden" name="bundleId" value={bundle.id} />
          <input type="hidden" name="companyId" value={company.id} />
          <FieldGrid>
            <Field label="الموظف المسؤول">
              <select name="assigneeId" defaultValue="auto" className="input">
                <option value="auto">توزيع تلقائي لكل معاملة حسب الخدمة</option>
                <option value="">بدون مسؤول الآن</option>
                {options.users.map((s) => <option key={s.id} value={s.id}>{s.name} (للباقة كلها)</option>)}
              </select>
            </Field>
            <Field label="الأولوية">
              <select name="priority" defaultValue="NORMAL" className="input">
                {Object.entries(PRIORITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="موعد موحّد (اختياري — فارغ = حسب مدة كل خدمة)"><DateField name="dueDate" /></Field>
          </FieldGrid>
        </ActionForm>
      </div>
    </div>
  );
}
