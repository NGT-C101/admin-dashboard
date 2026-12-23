import Link from "next/link";
import { ArrowLeftRight, Bookmark, FileDown, Landmark, Plus, Timer, UserSearch, X } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import TxBulkBar from "@/components/TxBulkBar";
import DateField from "@/components/ui/DateField";
import PrintButton from "@/components/PrintButton";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import TransactionsTable, { TX_INCLUDE } from "@/components/TransactionsTable";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { PRIORITY_LABELS } from "@/lib/transactions";
import { arLookup } from "@/lib/ar-search";
import { STATUS_OPTIONS, TX_AR_TABLES, archivedTxWhere, type TxListParams, txListQuery, txListWhere } from "@/lib/tx-list";
import { visibleTxWhere } from "@/lib/transactions";
import { cleanFilterQuery } from "@/lib/tx-tools";
import { deleteFilter, saveFilter } from "../tools-actions";

type SP = TxListParams & { bulk?: string; bulkSkip?: string; bulkWhy?: string };

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("requests");
  const { bulk, bulkSkip, bulkWhy, ...sp } = await searchParams;
  const status = sp.status ?? "open";
  const archivedN = status === "closed" || status === "all" ? await db.transaction.count({ where: { AND: [visibleTxWhere(user), archivedTxWhere()] } }) : 0;
  const ar = await arLookup(sp.q, TX_AR_TABLES);

  const stages = await db.stage.findMany({ orderBy: { order: "asc" } });
  const [transactions, entities, services, users, clients, filters] = await Promise.all([
    db.transaction.findMany({ where: txListWhere(user, sp, ar, stages), include: TX_INCLUDE, orderBy: { createdAt: "desc" }, take: 300 }),
    db.govEntity.findMany({ orderBy: { order: "asc" } }),
    db.serviceType.findMany({ orderBy: [{ govEntity: { order: "asc" } }, { order: "asc" }], include: { govEntity: { select: { name: true } } } }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.client.findMany({ where: { archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.txSavedFilter.findMany({ where: { OR: [{ userId: user.id }, { shared: true }] }, orderBy: [{ shared: "desc" }, { createdAt: "asc" }] }),
  ]);
  // «جديدة»: معاملات لها إشعارات غير مقروءة عند المستخدم (تختفي الشارة عند فتحها)
  const unread = await db.notification.findMany({
    where: { userId: user.id, readAt: null, href: { in: transactions.map((t) => `/requests/all/${t.id}`) } },
    select: { href: true },
  });
  const newIds = new Set(unread.map((n) => n.href.split("/").pop()!));
  const qs = txListQuery({ ...sp, status });
  const current = cleanFilterQuery(qs);

  const sel = (name: keyof TxListParams, label: string, opts: { id: string; name: string }[], extra?: React.ReactNode) => (
    <select name={name} defaultValue={sp[name] ?? ""} className="input w-auto" aria-label={label}>
      <option value="">{label}</option>
      {extra}
      {opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="المعاملات"
        crumbs={[{ label: "المعاملات" }]}
        actions={can(user, "requests", "EDIT") && <Link href="/requests/all/new" className="btn-primary"><Plus size={16} /> معاملة جديدة</Link>}
      />

      <SearchBox placeholder="رقم المعاملة، العنوان، الشركة، العميل، السجل، رقم المنصة" defaultValue={sp.q}>
        <select name="status" defaultValue={status} className="input w-auto" aria-label="الحالة">
          {STATUS_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {sel("stage", "كل المراحل", stages)}
        {sel("entity", "كل الجهات", entities)}
        <select name="service" defaultValue={sp.service ?? ""} className="input w-auto max-w-64" aria-label="الخدمة">
          <option value="">كل الخدمات</option>
          {Object.entries(Object.groupBy(services, (s) => s.govEntity?.name ?? "خدمات عامة")).map(([group, list]) => (
            <optgroup key={group} label={group}>
              {list!.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </optgroup>
          ))}
        </select>
        {sel("assignee", "كل الموظفين", users, <><option value="me">معاملاتي</option><option value="none">بدون مسؤول</option></>)}
        {sel("client", "كل العملاء", clients)}
        {sel("priority", "كل الأولويات", Object.entries(PRIORITY_LABELS).map(([id, name]) => ({ id, name })))}
        <div className="flex flex-wrap items-center gap-2 text-sm text-neutral-600">
          <span>من تاريخ</span><DateField name="from" defaultValue={sp.from} ariaLabel="من تاريخ" />
          <span>إلى</span><DateField name="to" defaultValue={sp.to} ariaLabel="إلى تاريخ" />
        </div>
      </SearchBox>
      {(status === "closed" || status === "all") && !sp.q && archivedN > 0 && (
        <p className="text-xs text-neutral-500 print:hidden">
          {archivedN} معاملة أُغلقت قبل أكثر من سنتين مخفية في الأرشيف —{" "}
          <Link href="/requests/all?status=archive" prefetch={false} className="link">عرض الأرشيف</Link> (تظهر أيضاً عند البحث برقمها)
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 print:hidden" aria-label="الفلاتر المحفوظة">
        <Bookmark size={16} className="text-gold-300" />
        {filters.map((f) => {
          const on = f.query === current;
          return (
            <span key={f.id} className={`flex items-center gap-1 rounded-full border text-sm ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>
              <Link href={`/requests/all?${f.query}`} className="py-1.5 ps-3 pe-1">{f.name}{f.shared && " 👥"}</Link>
              {(f.userId === user.id || can(user, "requests", "MANAGE")) && (
                <form action={deleteFilter} className="flex"><input type="hidden" name="id" value={f.id} /><button className="pe-2 opacity-60 hover:opacity-100" aria-label={`حذف الفلتر ${f.name}`}><X size={13} /></button></form>
              )}
            </span>
          );
        })}
        {!filters.some((f) => f.query === current) && (
          <details className="relative">
            <summary className="cursor-pointer select-none rounded-full border border-dashed border-white/30 px-3 py-1.5 text-sm text-navy-100 hover:bg-white/10">+ حفظ الفلتر الحالي</summary>
            <div className="card absolute z-20 mt-1 w-72 p-3 shadow-lg">
              <ActionForm action={saveFilter} submitLabel="حفظ" className="space-y-2">
                <input type="hidden" name="query" value={current} />
                <input name="name" required maxLength={60} placeholder="اسم الفلتر، مثال: عاجلة الجوازات" className="input text-sm" aria-label="اسم الفلتر" />
                {can(user, "requests", "MANAGE") && <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="shared" className="size-4 accent-brand-600" /> مشترك مع جميع الموظفين</label>}
              </ActionForm>
            </div>
          </details>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <p className="text-sm text-neutral-500">{transactions.length === 300 ? "أول 300 معاملة — استخدم الفلاتر أو التصدير للكل" : `${transactions.length} معاملة`}</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/requests/services" className="btn-secondary"><Timer size={16} /> مسارات الخدمات ومددها</Link>
          <Link href="/requests/gov-notes" className="btn-secondary"><Landmark size={16} /> ملاحظات الجهات</Link>
          {can(user, "requests", "MANAGE") && <Link href="/requests/transfer" className="btn-secondary"><ArrowLeftRight size={16} /> نقل معاملات موظف</Link>}
          <Link href="/requests/review" className="btn-secondary"><UserSearch size={16} /> مراجعة معاملات الموظفين</Link>
          <a href={`/api/export/transactions?${qs}`} className="btn-secondary"><FileDown size={16} /> تصدير Excel</a>
          <PrintButton />
        </div>
      </div>
      {bulk !== undefined && (
        <p role="status" className={`card p-3 text-sm font-semibold ${Number(bulk) ? "text-emerald-700" : "text-amber-800"}`}>
          {Number(bulk) ? `تم تطبيق الإجراء على ${bulk} من المعاملات المحددة.` : "لم يُطبَّق الإجراء على أي معاملة."}
          {Number(bulkSkip) > 0 && ` لم يُطبَّق على ${bulkSkip}.`}
          {bulkWhy && <span className="block font-normal">{bulkWhy}</span>}
        </p>
      )}
      <TxBulkBar stages={stages.filter((s) => s.active)} users={users} canEdit={can(user, "requests", "EDIT")} canManage={can(user, "requests", "MANAGE")} back={qs} />
      <TransactionsTable transactions={transactions} showCompany newIds={newIds} selectForm="tx-bulk" canEdit={can(user, "requests", "EDIT")} />
    </div>
  );
}
