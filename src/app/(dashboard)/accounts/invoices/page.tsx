import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { FilePlus2, Settings } from "lucide-react";
import { ZATCA_STATUS_LABELS, ZATCA_STATUS_STYLES } from "@/lib/zatca";
import Badge from "@/components/ui/Badge";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { can, requireSection } from "@/lib/auth";
import { arIn, arLookup } from "@/lib/ar-search";
import { db } from "@/lib/db";
import { formatDate, formatSAR, txNumber } from "@/lib/format";
import { readyToBillWhere } from "@/lib/invoice-data";
import { VIEW_LABELS, VIEW_STYLES, balanceOf, invoiceNumber, invoiceView } from "@/lib/invoices";
import { stripe } from "@/lib/status-stripe";
import { currentMonthKey, monthBounds, riyadhToday } from "@/lib/time";

type SP = { q?: string; status?: string };
const TABS: [string, string][] = [
  ["open", "غير مسددة"], ["overdue", "متأخرة السداد"], ["ready", "جاهزة للفوترة"], ["draft", "المسودات"],
  ["paid", "المدفوعة"], ["credit", "الإشعارات"], ["all", "الكل"],
];

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("accounts");
  const sp = await searchParams;
  const status = TABS.some(([k]) => k === sp.status) ? sp.status! : "open";
  const today = riyadhToday();
  const ar = await arLookup(sp.q, ["Client", "Company"]);
  const n = Number((sp.q ?? "").replace(/\D/g, ""));
  const search: Prisma.InvoiceWhereInput[] = sp.q ? [{ OR: [
    { client: { name: { contains: sp.q, mode: "insensitive" } } },
    { company: { name: { contains: sp.q, mode: "insensitive" } } },
    ...arIn(ar, "Client", "clientId"), ...arIn(ar, "Company", "companyId"),
    ...(n ? [{ number: n }, { transaction: { number: n } }] : []),
  ] }] : [];

  // «غير مسددة»: المتبقي > 0 يُحسب في الذاكرة (الإجمالي − المدفوع − المخصوم)
  const issuedInv: Prisma.InvoiceWhereInput = { kind: "INVOICE", status: "ISSUED" };
  const where: Prisma.InvoiceWhereInput = {
    AND: [
      ...search,
      status === "draft" ? { status: "DRAFT" } :
      status === "credit" ? { kind: { in: ["CREDIT_NOTE", "DEBIT_NOTE"] } } :
      status === "all" ? {} :
      status === "overdue" ? { ...issuedInv, dueDate: { lt: today } } : issuedInv,
    ],
  };
  const { start, end } = monthBounds(currentMonthKey());
  const [rows, open, collected, issuedMonth, ready] = await Promise.all([
    status === "ready" ? Promise.resolve([]) : db.invoice.findMany({
      where, orderBy: [{ status: "asc" }, { number: "desc" }, { createdAt: "desc" }], take: 400,
      include: { client: { select: { name: true } }, company: { select: { name: true } }, transaction: { select: { id: true, number: true } } },
    }),
    db.invoice.findMany({ where: issuedInv, select: { total: true, paid: true, credited: true, debited: true, dueDate: true } }),
    db.invoicePayment.aggregate({ where: { paidOn: { gte: start, lt: end } }, _sum: { amount: true }, _count: { _all: true } }),
    db.invoice.aggregate({ where: { ...issuedInv, issueDate: { gte: start, lt: end } }, _sum: { total: true }, _count: { _all: true } }),
    db.transaction.findMany({
      where: { AND: [readyToBillWhere(), ...(sp.q ? [{ OR: [{ company: { name: { contains: sp.q, mode: "insensitive" as const } } }, { company: { client: { name: { contains: sp.q, mode: "insensitive" as const } } } }, ...(n ? [{ number: n }] : [])] }] : [])] },
      select: { id: true, number: true, title: true, fee: true, updatedAt: true, stageChangedAt: true, company: { select: { name: true, client: { select: { name: true } } } }, serviceType: { select: { name: true } } },
      orderBy: { stageChangedAt: "desc" }, take: 300,
    }),
  ]);
  const unpaid = open.filter((i) => balanceOf(i) > 0);
  const due = unpaid.reduce((s, i) => s + balanceOf(i), 0);
  const late = unpaid.filter((i) => i.dueDate && i.dueDate < today);
  const list = status === "open" || status === "overdue" ? rows.filter((i) => balanceOf(i) > 0) : status === "paid" ? rows.filter((i) => balanceOf(i) <= 0) : rows;
  const edit = can(user, "accounts", "EDIT");

  const kpis = [
    { label: "مستحقات غير محصلة", value: formatSAR(due), note: `${unpaid.length} فاتورة` },
    { label: "متأخرة السداد", value: formatSAR(late.reduce((s, i) => s + balanceOf(i), 0)), note: `${late.length} فاتورة` },
    { label: "المحصّل هذا الشهر", value: formatSAR(collected._sum.amount ?? 0), note: `${collected._count._all} دفعة` },
    { label: "معاملات منجزة لم تُفوتر", value: String(ready.length), note: formatSAR(ready.reduce((s, t) => s + Number(t.fee ?? 0), 0)) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="الفواتير"
        crumbs={[{ label: "الحسابات" }, { label: "الفواتير" }]}
        actions={<div className="flex gap-2">
          {can(user, "accounts", "MANAGE") && <Link href="/accounts/invoices/settings" className="btn-secondary"><Settings size={16} /> الإعدادات</Link>}
          {edit && <Link href="/accounts/invoices/new" className="btn-primary"><FilePlus2 size={16} /> فاتورة جديدة</Link>}
        </div>}
      />
      <p className="text-xs text-neutral-500">فواتير الشهر الحالي: {issuedMonth._count._all} صادرة بقيمة {formatSAR(issuedMonth._sum.total ?? 0)}</p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="card-dark p-4">
            <div className="text-sm text-navy-100">{k.label}</div>
            <div className="stat-value text-white">{k.value}</div>
            <div className="text-xs font-semibold text-gold-300">{k.note}</div>
          </div>
        ))}
      </div>

      <nav className="flex flex-wrap gap-2" aria-label="تصفية الفواتير">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/accounts/invoices?status=${k}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`}
            className={`rounded-full px-3 py-1.5 text-sm ring-1 ${status === k ? "bg-navy-800 text-white ring-navy-800" : "ring-neutral-200 hover:bg-neutral-50"}`}
            aria-current={status === k ? "page" : undefined}>
            {label}{k === "ready" && ready.length ? ` (${ready.length})` : k === "overdue" && late.length ? ` (${late.length})` : ""}
          </Link>
        ))}
      </nav>

      <SearchBox placeholder="رقم الفاتورة أو المعاملة، العميل، الشركة" defaultValue={sp.q}>
        <input type="hidden" name="status" value={status} />
      </SearchBox>

      {status === "ready" ? (
        <div className="card overflow-x-auto">
          <table className="table min-w-[760px]">
            <thead><tr><th>المعاملة</th><th>الخدمة</th><th>العميل / الشركة</th><th>أُنجزت</th><th>الأتعاب قبل الضريبة</th><th></th></tr></thead>
            <tbody>
              {ready.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-neutral-500">لا توجد معاملات منجزة بانتظار الفوترة</td></tr>}
              {ready.map((t) => (
                <tr key={t.id} className="hover:bg-neutral-50">
                  <td className="whitespace-nowrap"><Link href={`/requests/all/${t.id}`} className="link font-semibold" dir="ltr">{txNumber(t.number)}</Link><div className="text-xs text-neutral-500">{t.title}</div></td>
                  <td>{t.serviceType?.name ?? "—"}</td>
                  <td>{t.company.client.name}<div className="text-xs text-neutral-500">{t.company.name}</div></td>
                  <td className="whitespace-nowrap">{formatDate(t.stageChangedAt)}</td>
                  <td className="whitespace-nowrap font-semibold">{formatSAR(t.fee)}</td>
                  <td>{edit && <Link href={`/accounts/invoices/new?transactionId=${t.id}`} className="btn-primary !py-1 !text-xs">إنشاء فاتورة</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table min-w-[900px]">
            <thead><tr><th>الرقم</th><th>العميل / الشركة</th><th>المعاملة</th><th>التاريخ</th><th>الاستحقاق</th><th>الإجمالي</th><th>المتبقي</th><th>الحالة</th></tr></thead>
            <tbody>
              {list.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-neutral-500">لا توجد فواتير</td></tr>}
              {list.map((i) => {
                const v = invoiceView(i, today);
                const bal = balanceOf(i);
                return (
                  <tr key={i.id} className="hover:bg-neutral-50">
                    <td dir="ltr" className="text-right font-semibold whitespace-nowrap" style={stripe(VIEW_STYLES[v])}><Link href={`/accounts/invoices/${i.id}`} className="link">{invoiceNumber(i.kind, i.number)}</Link></td>
                    <td>{i.client.name}<div className="text-xs text-neutral-500">{i.company.name}</div></td>
                    <td>{i.transaction ? <Link href={`/requests/all/${i.transaction.id}`} className="link" dir="ltr">{txNumber(i.transaction.number)}</Link> : "—"}</td>
                    <td className="whitespace-nowrap">{formatDate(i.issueDate ?? i.createdAt)}</td>
                    <td className="whitespace-nowrap">{i.kind === "INVOICE" ? formatDate(i.dueDate) : "—"}</td>
                    <td className="whitespace-nowrap font-semibold">{i.kind === "CREDIT_NOTE" ? "−" : i.kind === "DEBIT_NOTE" ? "+" : ""}{formatSAR(i.total)}</td>
                    <td className="whitespace-nowrap">{i.kind === "INVOICE" && i.status === "ISSUED" ? (bal > 0 ? <b className={v === "OVERDUE" ? "text-rose-700" : ""}>{formatSAR(bal)}</b> : "—") : "—"}</td>
                    <td><Badge className={VIEW_STYLES[v]}>{VIEW_LABELS[v]}</Badge>{i.zatcaStatus && i.zatcaStatus !== "CLEARED" && <Badge className={`ms-1 ${ZATCA_STATUS_STYLES[i.zatcaStatus]}`}>{ZATCA_STATUS_LABELS[i.zatcaStatus]}</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
