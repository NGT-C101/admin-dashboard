// بوابة العميل — الرئيسية: ما يحتاج تصرفاً منكم، وملخص المعاملات والمستحقات والتراخيص، وآخر المستجدات
import Link from "next/link";
import { ArrowLeft, CheckCircle2, FileSignature, FileText, FileUp, Hourglass, Layers, MessageSquare, ShieldAlert, Wallet } from "lucide-react";
import { missingDocs } from "@/components/portal/ClientTxView";
import { portalClient, portalHref, portalTxWhere } from "@/lib/client-portal";
import { db } from "@/lib/db";
import { DOC_TYPE_LABELS } from "@/lib/documents";
import { formatDate, formatDateTime, formatSAR, txNumber } from "@/lib/format";
import { allocate, planStatus } from "@/lib/installments";
import { balanceOf, num } from "@/lib/invoices";
import { licenseWallet } from "@/lib/license-wallet";
import { riyadhToday } from "@/lib/time";

type Todo = { key: string; Icon: typeof Layers; tone: string; title: string; sub?: string; href: string };

export default async function PortalHome({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const today = riyadhToday();
  const txW = portalTxWhere(client.id);
  const [open, approvals, invoices, fees, cos, events, unread] = await Promise.all([
    db.transaction.findMany({
      where: { ...txW, stage: { kind: "OPEN" } }, orderBy: { createdAt: "desc" }, take: 50,
      select: { id: true, number: true, title: true, waitingSince: true, waitingReason: true, company: { select: { id: true, name: true } }, serviceType: { select: { requiredDocs: true } } },
    }),
    db.txApproval.findMany({ where: { status: "PENDING", transaction: { ...txW, stage: { kind: "OPEN" } } }, select: { id: true, title: true, amount: true, transactionId: true, transaction: { select: { number: true } } } }),
    db.invoice.findMany({ where: { clientId: client.id, status: "ISSUED", kind: "INVOICE" }, select: { id: true, dueDate: true, total: true, paid: true, credited: true, debited: true, installments: { select: { id: true, seq: true, dueOn: true, amount: true } } } }),
    db.txPayment.findMany({ where: { payer: "OFFICE", reimbursedAt: null, transaction: { company: { clientId: client.id } } }, select: { amount: true } }),
    db.company.findMany({
      where: { id: { in: client.companies.map((c) => c.id) } },
      include: { compliance: true, documents: { where: { type: { in: ["CR", "BALADY_LICENSE", "ZAKAT_CERT", "VAT_CERT", "NATIONAL_ADDRESS", "OTHER_LICENSE", "CERTIFICATE"] } }, select: { id: true, type: true, title: true, fileName: true, mimeType: true, createdAt: true } } },
    }),
    db.transactionEvent.findMany({ where: { external: true, note: { not: null }, byClient: false, transaction: txW }, orderBy: { createdAt: "desc" }, take: 6, select: { id: true, note: true, createdAt: true, transaction: { select: { id: true, number: true, title: true } } } }),
    db.clientMessage.count({ where: { clientId: client.id, byClient: false, readAt: null } }),
  ]);

  // المستحقات والمتأخر (بنفس منطق صفحة الفواتير)
  let due = fees.reduce((s, f) => s + num(f.amount), 0), overdue = 0;
  for (const i of invoices) {
    const bal = balanceOf(i);
    if (bal <= 0.004) continue;
    due += bal;
    const plan = i.installments.length ? planStatus(allocate(i.installments, i.paid, today)) : null;
    overdue += plan ? Math.min(plan.overdue, bal) : i.dueDate && i.dueDate < today ? bal : 0;
  }
  const wallets = cos.map((co) => ({ co, w: licenseWallet(co, co.compliance, co.documents, today) }));
  const expiring = wallets.flatMap(({ co, w }) => w.cards.filter((c) => c.state === "expired" || c.state === "soon").map((c) => ({ co: co.name, ...c })));
  const missing = (await Promise.all(open.map(async (t) => ({ t, docs: await missingDocs(t) })))).filter((x) => x.docs.length);

  const todos: Todo[] = [
    ...approvals.map((a) => ({ key: `a${a.id}`, Icon: FileSignature, tone: "bg-amber-50 text-amber-900 ring-amber-200", title: `موافقتكم مطلوبة: ${a.title}${a.amount != null ? ` — ${formatSAR(a.amount)}` : ""}`, sub: txNumber(a.transaction.number), href: portalHref(token, `/tx/${a.transactionId}`) })),
    ...open.filter((t) => t.waitingSince).map((t) => ({ key: `w${t.id}`, Icon: Hourglass, tone: "bg-sky-50 text-sky-900 ring-sky-200", title: `معاملة متوقفة بانتظاركم: ${t.title}`, sub: t.waitingReason ?? txNumber(t.number), href: portalHref(token, `/tx/${t.id}`) })),
    ...missing.filter((x) => !x.t.waitingSince).map(({ t, docs }) => ({ key: `m${t.id}`, Icon: FileUp, tone: "bg-sky-50 text-sky-900 ring-sky-200", title: `مستندات مطلوبة لمعاملة ${t.title}`, sub: docs.map((d) => DOC_TYPE_LABELS[d]).join("، "), href: portalHref(token, `/tx/${t.id}`) })),
    ...(overdue > 0 ? [{ key: "inv", Icon: Wallet, tone: "bg-rose-50 text-rose-800 ring-rose-200", title: `مستحقات متأخرة ${formatSAR(overdue)}`, sub: "يمكنكم إرسال صورة التحويل من صفحة الفواتير", href: portalHref(token, "/invoices") }] : []),
    ...expiring.slice(0, 5).map((c) => ({ key: `l${c.co}${c.key}`, Icon: ShieldAlert, tone: c.state === "expired" ? "bg-rose-50 text-rose-800 ring-rose-200" : "bg-amber-50 text-amber-900 ring-amber-200", title: `${c.title} — ${c.co}`, sub: c.expiryDate ? `${c.state === "expired" ? "انتهى" : "ينتهي"} ${formatDate(c.expiryDate)}` : undefined, href: portalHref(token, "/licenses") })),
    ...(unread > 0 ? [{ key: "msg", Icon: MessageSquare, tone: "bg-violet-50 text-violet-900 ring-violet-200", title: `لديكم ${unread === 1 ? "رد جديد" : unread === 2 ? "ردان جديدان" : `${unread} ردود جديدة`} من فريقنا`, href: portalHref(token, "/messages") }] : []),
  ];

  const kpis = [
    { label: "معاملات جارية", value: String(open.length), Icon: Layers, href: "/transactions" },
    { label: "المستحق عليكم", value: due > 0 ? formatSAR(due) : "لا يوجد", Icon: FileText, href: "/invoices" },
    { label: "تراخيص تحتاج تجديداً", value: String(expiring.length), Icon: ShieldAlert, href: "/licenses" },
  ];

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <div>
        <p className="text-xs text-neutral-500">مرحباً بكم</p>
        <h1 className="text-xl font-bold">{client.name}</h1>
        {client.accountManager && <p className="mt-1 text-sm text-neutral-600">مسؤول حسابكم: <b>{client.accountManager.name}</b></p>}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {kpis.map((k) => (
          <Link key={k.label} href={portalHref(token, k.href)} className="rounded-2xl border border-neutral-200 p-4 transition hover:border-[#d4a548]">
            <div className="flex items-center gap-2 text-xs text-neutral-500"><k.Icon size={15} aria-hidden="true" /> {k.label}</div>
            <div className="mt-1 text-xl font-bold text-[#0d1a3d]">{k.value}</div>
          </Link>
        ))}
      </div>

      <section aria-labelledby="todo-h" className="space-y-2">
        <h2 id="todo-h" className="font-bold">يحتاج منكم</h2>
        {todos.length === 0 ? (
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800"><CheckCircle2 size={18} aria-hidden="true" /> لا يوجد ما يحتاج تصرفاً منكم الآن — شكراً لكم.</p>
        ) : (
          <ul className="space-y-2">
            {todos.map((t) => (
              <li key={t.key}>
                <Link href={t.href} className={`flex items-center gap-3 rounded-xl p-3 text-sm ring-1 transition hover:brightness-95 ${t.tone}`}>
                  <t.Icon size={18} className="shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1"><b className="block">{t.title}</b>{t.sub && <span className="block truncate text-xs opacity-80">{t.sub}</span>}</span>
                  <ArrowLeft size={16} className="shrink-0" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="ev-h" className="space-y-2">
        <h2 id="ev-h" className="font-bold">آخر المستجدات</h2>
        {events.length === 0 ? <p className="text-sm text-neutral-500">لا توجد مستجدات بعد.</p> : (
          <ul className="space-y-2">
            {events.map((e) => (
              <li key={e.id}>
                <Link href={portalHref(token, `/tx/${e.transaction.id}`)} className="block rounded-xl border border-neutral-200 p-3 text-sm hover:border-[#d4a548]">
                  <div className="text-[11px] text-neutral-500"><bdi dir="ltr">{txNumber(e.transaction.number)}</bdi> · {e.transaction.title} · {formatDateTime(e.createdAt)}</div>
                  <p className="line-clamp-3 whitespace-pre-line">{e.note}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
