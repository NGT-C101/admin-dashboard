// فتح دفعة معاملات متطابقة: اختيار الشركة ثم البنود (عمال من عمالة الشركة و/أو أسطر حرة)
import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import ServicePicker from "@/components/ServicePicker";
import OverdueBanner from "@/components/clients/OverdueBanner";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { PRIORITY_LABELS } from "@/lib/transactions";
import { BATCH_EXPIRY_DAYS, BATCH_MAX } from "@/lib/tx-batch";
import { createTxBatch } from "../../batch-actions";
import { loadTxOptions } from "../../fields";

export const metadata = { title: "دفعة معاملات جديدة" };

export default async function NewBatchPage({ searchParams }: { searchParams: Promise<{ companyId?: string; title?: string; serviceId?: string }> }) {
  const user = await requireSection("requests", "EDIT");
  const sp = await searchParams;
  const options = await loadTxOptions(db);
  const company = sp.companyId ? await db.company.findFirst({ where: { id: sp.companyId, client: { archivedAt: null } }, select: { id: true, name: true, clientId: true, client: { select: { name: true } } } }) : null;
  const crumbs = [{ label: "المعاملات", href: "/requests/all" }, { label: "الدفعات", href: "/requests/batches" }, { label: "جديدة" }];

  // الخطوة 1: اختيار الشركة
  if (!company) {
    const byClient = Object.entries(Object.groupBy(options.companies, (c) => c.client.name));
    return (
      <div className="space-y-6">
        <PageHeader title="دفعة معاملات جديدة" crumbs={crumbs} />
        <form method="get" className="card space-y-4 p-5">
          {sp.serviceId && <input type="hidden" name="serviceId" value={sp.serviceId.slice(0, 40)} />}
          {sp.title && <input type="hidden" name="title" value={sp.title.slice(0, 120)} />}
          <Field label="الشركة *">
            <select name="companyId" required defaultValue="" className="input">
              <option value="" disabled>اختر الشركة</option>
              {byClient.map(([cl, list]) => <optgroup key={cl} label={cl}>{list!.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
            </select>
          </Field>
          <p className="text-sm text-neutral-600">في الخطوة التالية تختار عمال الشركة (لتجديد الإقامات مثلاً) أو تكتب بنود الدفعة سطراً سطراً.</p>
          <button className="btn-primary">التالي</button>
        </form>
      </div>
    );
  }

  // الخطوة 2: العمال على رأس العمل، والمنتهية إقاماتهم قريباً محددون مبدئياً (إلا من له معاملة جارية)
  const soon = new Date(riyadhToday().getTime() + BATCH_EXPIRY_DAYS * DAY_MS);
  const workers = await db.companyWorker.findMany({
    where: { companyId: company.id, status: { in: ["ACTIVE", "VACATION"] } },
    orderBy: [{ iqamaExpiry: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    select: { id: true, name: true, occupation: true, iqamaExpiry: true, transactions: { where: { stage: { kind: "OPEN" } }, select: { id: true }, take: 1 } },
  });
  const today = riyadhToday();

  return (
    <div className="space-y-6">
      <PageHeader title="دفعة معاملات جديدة" crumbs={crumbs} />
      <OverdueBanner clientId={company.clientId} showAmounts={can(user, "accounts")} />
      <div className="card p-5">
        <ActionForm action={createTxBatch} submitLabel="فتح الدفعة">
          <input type="hidden" name="companyId" value={company.id} />
          <p className="mb-4 text-sm">
            الشركة: <b>{company.name}</b> <span className="text-neutral-500">({company.client.name})</span>{" "}
            <Link href={`/requests/batches/new${sp.serviceId ? `?serviceId=${encodeURIComponent(sp.serviceId)}` : ""}`} prefetch={false} className="link text-xs">تغيير</Link>
          </p>
          <FieldGrid>
            <Field label="عنوان الدفعة *">
              <input name="title" required minLength={3} maxLength={120} defaultValue={sp.title?.slice(0, 120)} placeholder="مثال: تجديد إقامة" className="input" />
            </Field>
            <ServicePicker entities={options.govEntities} services={options.serviceTypes}
              defaultEntityId={options.serviceTypes.find((x) => x.id === sp.serviceId)?.govEntityId} defaultServiceId={sp.serviceId} />
            <Field label="الموظف المسؤول">
              <select name="assigneeId" defaultValue="auto" className="input">
                <option value="auto">توزيع تلقائي لكل معاملة (الأقل انشغالاً)</option>
                <option value="">بدون مسؤول الآن</option>
                {options.users.map((s) => <option key={s.id} value={s.id}>{s.name} (للدفعة كلها)</option>)}
              </select>
            </Field>
            <Field label="الأولوية">
              <select name="priority" defaultValue="NORMAL" className="input">
                {Object.entries(PRIORITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="أتعاب المكتب لكل معاملة (ريال)"><input name="fee" inputMode="decimal" dir="ltr" className="input" /></Field>
            <Field label="الرسوم الحكومية لكل معاملة (ريال)"><input name="govFees" inputMode="decimal" dir="ltr" className="input" /></Field>
            <Field label="الموعد المستهدف (اختياري)"><DateField name="dueDate" /></Field>
            <Field label="التفاصيل" wide><textarea name="description" rows={2} className="input" /></Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-3">
              <input type="checkbox" name="confidential" className="size-4 accent-brand-600" />
              معاملات سرية (لا يطّلع عليها إلا الموظف المسؤول ومدير النظام)
            </label>
          </FieldGrid>

          <h2 className="mt-6 mb-2 font-display text-base font-bold">بنود الدفعة <span className="text-xs font-normal text-neutral-500">— معاملة لكل بند، بحد أقصى {BATCH_MAX}</span></h2>
          {workers.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-neutral-200">
              <table className="table">
                <thead><tr><th className="w-10"><span className="sr-only">اختيار</span></th><th>العامل</th><th>المهنة</th><th>انتهاء الإقامة</th></tr></thead>
                <tbody>
                  {workers.map((w) => {
                    const busy = w.transactions.length > 0;
                    const expiring = !!w.iqamaExpiry && w.iqamaExpiry <= soon;
                    const expired = !!w.iqamaExpiry && w.iqamaExpiry < today;
                    return (
                      <tr key={w.id}>
                        <td><input type="checkbox" name="workerIds" value={w.id} defaultChecked={expiring && !busy} className="size-4 accent-brand-600" aria-label={`اختيار ${w.name}`} /></td>
                        <td>{w.name}{busy && <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800">له معاملة جارية</span>}</td>
                        <td>{w.occupation ?? "—"}</td>
                        <td className={expired ? "font-semibold text-red-700" : expiring ? "font-semibold text-amber-700" : ""}>{w.iqamaExpiry ? formatDate(w.iqamaExpiry) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="p-2 text-xs text-neutral-500">المحددون مبدئياً: إقاماتهم تنتهي خلال {BATCH_EXPIRY_DAYS} يوماً وليس لهم معاملة جارية. عنوان كل معاملة: «عنوان الدفعة — اسم العامل».</p>
            </div>
          ) : (
            <p className="text-sm text-neutral-600">لا يوجد عمال مسجلون لهذه الشركة — اكتب البنود في الحقل التالي.</p>
          )}
          <Field label={workers.length ? "بنود إضافية (سطر لكل معاملة)" : "البنود (سطر لكل معاملة) *"} wide>
            <textarea name="lines" rows={4} placeholder={"مثال:\nفرع الرياض\nفرع جدة\nفرع الدمام"} className="input" />
          </Field>
        </ActionForm>
      </div>
    </div>
  );
}
