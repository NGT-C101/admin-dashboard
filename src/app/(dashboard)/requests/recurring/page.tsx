import Link from "next/link";
import type { TxRecurring } from "@prisma/client";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR, txNumber } from "@/lib/format";
import { PRIORITY_LABELS } from "@/lib/transactions";
import { EVERY_OPTIONS, everyLabel } from "@/lib/tx-finance";
import { deleteRecurring, saveRecurring, toggleRecurring } from "../finance-actions";
import { loadTxOptions } from "../fields";

export const metadata = { title: "المعاملات الدورية" };

type Opts = Awaited<ReturnType<typeof loadTxOptions>>;

function RecFields({ r, o, entities }: { r?: TxRecurring; o: Opts; entities: Map<string, string> }) {
  const byClient = Object.entries(Object.groupBy(o.companies, (c) => c.client.name));
  const services = Object.entries(Object.groupBy(o.serviceTypes, (s) => (s.govEntityId ? entities.get(s.govEntityId) : null) ?? "خدمات عامة"));
  return (
    <FieldGrid>
      {r && <input type="hidden" name="id" value={r.id} />}
      <Field label="عنوان المعاملة *"><input name="title" required defaultValue={r?.title} placeholder="مثال: رفع ملف حماية الأجور" className="input" /></Field>
      <Field label="الشركة *">
        <select name="companyId" required defaultValue={r?.companyId ?? ""} className="input">
          <option value="" disabled>اختر الشركة</option>
          {byClient.map(([cl, list]) => <optgroup key={cl} label={cl}>{list!.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
        </select>
      </Field>
      <Field label="الخدمة">
        <select name="serviceTypeId" defaultValue={r?.serviceTypeId ?? ""} className="input">
          <option value="">—</option>
          {services.map(([g, list]) => <optgroup key={g} label={g}>{list!.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}
        </select>
      </Field>
      <Field label="التكرار">
        <select name="everyMonths" defaultValue={r?.everyMonths ?? 1} className="input">
          {EVERY_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </Field>
      <Field label="اليوم من الشهر (1–28)"><input name="dayOfMonth" type="number" min={1} max={28} required defaultValue={r?.dayOfMonth ?? 1} className="input" /></Field>
      <Field label="المسؤول">
        <select name="assigneeId" defaultValue={r?.assigneeId ?? ""} className="input">
          <option value="">توزيع تلقائي (الأقل انشغالاً)</option>
          {o.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </Field>
      <Field label="الأولوية">
        <select name="priority" defaultValue={r?.priority ?? "NORMAL"} className="input">
          {Object.entries(PRIORITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field label="أتعاب كل دورة (اختياري)"><input name="fee" inputMode="decimal" dir="ltr" defaultValue={r?.fee?.toString() ?? ""} className="input" /></Field>
      <Field label="وصف (اختياري)"><input name="description" defaultValue={r?.description ?? ""} className="input" /></Field>
    </FieldGrid>
  );
}

export default async function RecurringPage() {
  const user = await requireSection("requests");
  const edit = can(user, "requests", "EDIT");
  const [list, o] = await Promise.all([
    db.txRecurring.findMany({
      orderBy: [{ active: "desc" }, { nextRunAt: "asc" }],
      include: {
        company: { select: { id: true, name: true, client: { select: { name: true } } } }, serviceType: { select: { name: true } }, assignee: { select: { name: true } },
        transactions: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, number: true } }, _count: { select: { transactions: true } },
      },
    }),
    loadTxOptions(db),
  ]);
  const entities = new Map(o.govEntities.map((e) => [e.id, e.name]));

  return (
    <div className="space-y-6">
      <PageHeader title="المعاملات الدورية" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "المعاملات الدورية" }]} />
      <p className="text-sm text-navy-100">
        معاملات تتكرر لعملاء الباقات (مثل حماية الأجور الشهرية أو تجديد شهادة كل 3 أشهر). تُفتح تلقائياً صباح يوم الموعد بالمدة والخطوات المعيارية للخدمة، وتُسند للمسؤول المحدد أو بالتوزيع التلقائي.
      </p>
      {edit && <Collapsible label="إضافة معاملة دورية">
        <ActionForm action={saveRecurring} submitLabel="إضافة"><RecFields o={o} entities={entities} /></ActionForm>
      </Collapsible>}
      {list.length === 0 ? <p className="card p-6 text-sm text-neutral-500">لا توجد معاملات دورية بعد.</p> : (
        <ul className="space-y-3">
          {list.map((r) => (
            <li key={r.id} className={`card p-4 ${r.active ? "" : "opacity-60"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{r.title} {!r.active && <Badge className="bg-neutral-100 text-neutral-600 ring-neutral-200">موقوفة</Badge>}</p>
                  <p className="text-sm text-neutral-600"><Link href={`/clients/companies/${r.company.id}`} className="link">{r.company.name}</Link> — {r.company.client.name}{r.serviceType && ` · ${r.serviceType.name}`}</p>
                  <p className="mt-1 text-xs text-neutral-500">
                    {everyLabel(r.everyMonths)} يوم {r.dayOfMonth} · {r.active ? <>الموعد القادم <b>{formatDate(r.nextRunAt)}</b></> : "موقوفة"} · {r.assignee?.name ?? "توزيع تلقائي"}
                    {r.fee && ` · ${formatSAR(r.fee)}`}
                    {r._count.transactions > 0 && <> · فُتحت {r._count.transactions} مرة، آخرها <Link href={`/requests/all/${r.transactions[0].id}`} className="link" dir="ltr">{txNumber(r.transactions[0].number)}</Link></>}
                  </p>
                </div>
                {edit && (
                  <div className="flex flex-wrap items-center gap-2">
                    <form action={toggleRecurring}><input type="hidden" name="id" value={r.id} /><button className="btn-secondary !px-3 !py-1 !text-xs">{r.active ? "إيقاف" : "تفعيل"}</button></form>
                    {can(user, "requests", "MANAGE") && <form action={deleteRecurring}><input type="hidden" name="id" value={r.id} /><button className="text-xs text-rose-600 hover:underline">حذف</button></form>}
                  </div>
                )}
              </div>
              {edit && (
                <details className="mt-2">
                  <summary className="cursor-pointer select-none text-sm text-brand-700">تعديل</summary>
                  <ActionForm action={saveRecurring} submitLabel="حفظ" resetOnSuccess={false} className="mt-3"><RecFields r={r} o={o} entities={entities} /></ActionForm>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
