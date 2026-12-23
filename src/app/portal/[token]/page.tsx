// بوابة العميل — الرئيسية: ما يحتاج تصرفاً منكم، وملخص المعاملات والمستحقات والتراخيص، وآخر المستجدات
import Link from "next/link";
import { ArrowLeft, CalendarClock, CheckCircle2, Inbox, FileChartColumn, FileSignature, FileText, FileUp, Hourglass, Layers, MessageSquare, ShieldAlert, Wallet } from "lucide-react";
import { missingDocs } from "@/components/portal/ClientTxView";
import { portalClient, portalHref, portalLogoKey, portalPendingSign, portalTxWhere, portalWallets } from "@/lib/client-portal";
import { quoteNumber } from "@/lib/quotes";
import { contractNumber } from "@/components/ContractsTable";
import { db } from "@/lib/db";
import { DOC_TYPE_LABELS } from "@/lib/documents";
import { txNumber } from "@/lib/format";
import { portalT } from "@/lib/portal-i18n";
import { allocate, planStatus } from "@/lib/installments";
import { balanceOf, num } from "@/lib/invoices";
import { riyadhToday } from "@/lib/time";
import { dayPart, riyadhHour } from "@/lib/greeting";

type Todo = { key: string; Icon: typeof Layers; tone: string; title: string; sub?: string; href: string };

export default async function PortalHome({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const { t: T, f } = await portalT();
  const t = T.home;
  const docLabel = (d: keyof typeof DOC_TYPE_LABELS) => (T.docs ?? DOC_TYPE_LABELS)[d];
  const today = riyadhToday();
  const txW = portalTxWhere(client.id);
  const [open, approvals, invoices, fees, wallets, events, unread, nextMeet, proofs] = await Promise.all([
    db.transaction.findMany({
      where: { ...txW, stage: { kind: "OPEN" } }, orderBy: { createdAt: "desc" }, take: 50,
      select: { id: true, number: true, title: true, waitingSince: true, waitingReason: true, company: { select: { id: true, name: true } }, serviceType: { select: { requiredDocs: true } } },
    }),
    db.txApproval.findMany({ where: { status: "PENDING", transaction: { ...txW, stage: { kind: "OPEN" } } }, select: { id: true, title: true, amount: true, transactionId: true, transaction: { select: { number: true } } } }),
    db.invoice.findMany({ where: { clientId: client.id, status: "ISSUED", kind: "INVOICE" }, select: { id: true, dueDate: true, total: true, paid: true, credited: true, debited: true, installments: { select: { id: true, seq: true, dueOn: true, amount: true } } } }),
    db.txPayment.findMany({ where: { payer: "OFFICE", reimbursedAt: null, transaction: portalTxWhere(client.id) }, select: { amount: true } }),
    portalWallets(client.companies.map((c) => c.id), today),
    db.transactionEvent.findMany({ where: { external: true, note: { not: null }, byClient: false, transaction: txW }, orderBy: { createdAt: "desc" }, take: 6, select: { id: true, note: true, createdAt: true, transaction: { select: { id: true, number: true, title: true } } } }),
    db.clientMessage.count({ where: { clientId: client.id, byClient: false, readAt: null } }),
    db.clientBooking.findFirst({ where: { clientId: client.id, status: "CONFIRMED", startsAt: { gte: new Date() } }, orderBy: { startsAt: "asc" }, select: { startsAt: true } }),
    db.paymentProof.aggregate({ where: { clientId: client.id, status: "PENDING" }, _count: true, _sum: { amount: true } }),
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
  // الترخيص الذي أرسل العميل نسخته المجدّدة وننتظر مراجعتها لا يُطلب منه مرة أخرى
  const expiring = wallets.flatMap(({ co, w }) => w.cards.filter((c) => !c.pending && (c.state === "expired" || c.state === "soon")).map((c) => ({ co: co.name, ...c })));
  const missing = (await Promise.all(open.map(async (t) => ({ t, docs: await missingDocs(t) })))).filter((x) => x.docs.length);

  const sign = await portalPendingSign(client.id, today);
  const hasLogo = !!(await portalLogoKey(client.id));
  const todos: Todo[] = [
    ...sign.quotes.map((q) => ({ key: `q${q.id}`, Icon: FileSignature, tone: "bg-amber-50 text-amber-900 ring-amber-200", title: t.sign(q.title), sub: `${quoteNumber(q.number)} · ${T.agr.validUntil} ${f.date(q.validUntil)}`, href: portalHref(token, `/agreements/q/${q.id}`) })),
    ...sign.contracts.map((c) => ({ key: `c${c.id}`, Icon: FileSignature, tone: "bg-amber-50 text-amber-900 ring-amber-200", title: t.sign(c.title), sub: contractNumber(c.number), href: portalHref(token, `/agreements/c/${c.id}`) })),
    ...approvals.map((a) => ({ key: `a${a.id}`, Icon: FileSignature, tone: "bg-amber-50 text-amber-900 ring-amber-200", title: `${t.approval(a.title)}${a.amount != null ? ` — ${f.sar(a.amount)}` : ""}`, sub: txNumber(a.transaction.number), href: portalHref(token, `/tx/${a.transactionId}`) })),
    ...open.filter((x) => x.waitingSince).map((x) => ({ key: `w${x.id}`, Icon: Hourglass, tone: "bg-sky-50 text-sky-900 ring-sky-200", title: t.waiting(x.title), sub: x.waitingReason ?? txNumber(x.number), href: portalHref(token, `/tx/${x.id}`) })),
    ...missing.filter((x) => !x.t.waitingSince).map(({ t: x, docs }) => ({ key: `m${x.id}`, Icon: FileUp, tone: "bg-sky-50 text-sky-900 ring-sky-200", title: t.docs(x.title), sub: docs.map(docLabel).join(T.dir === "rtl" ? "، " : ", "), href: portalHref(token, `/tx/${x.id}`) })),
    ...(overdue > 0 ? [{ key: "inv", Icon: Wallet, tone: "bg-rose-50 text-rose-800 ring-rose-200", title: t.overdue(f.sar(overdue)), sub: t.overdueSub, href: portalHref(token, "/invoices") }] : []),
    ...expiring.slice(0, 5).map((c) => ({ key: `l${c.co}${c.key}`, Icon: ShieldAlert, tone: c.state === "expired" ? "bg-rose-50 text-rose-800 ring-rose-200" : "bg-amber-50 text-amber-900 ring-amber-200", title: `${T.licTitle(c.key, c.title)} — ${c.co}`, sub: c.expiryDate ? `${c.state === "expired" ? t.expired : t.expires} ${f.date(c.expiryDate)}` : undefined, href: portalHref(token, "/licenses") })),
    ...(unread > 0 ? [{ key: "msg", Icon: MessageSquare, tone: "bg-violet-50 text-violet-900 ring-violet-200", title: t.replies(unread), href: portalHref(token, "/messages") }] : []),
  ];

  const kpis = [
    { label: t.kOpen, value: String(open.length), Icon: Layers, href: "/transactions" },
    { label: t.kDue, value: due > 0 ? f.sar(due) : t.none, Icon: FileText, href: "/invoices" },
    { label: t.kLic, value: String(expiring.length), Icon: ShieldAlert, href: "/licenses" },
  ];

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <div className={`pt-welcome pt-hero pt-${dayPart(riyadhHour())} flex items-center gap-4`}>
        {/* شعار العميل (أو أول حرف من اسمه) */}
        {hasLogo
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={portalHref(token, "/logo")} alt="" className="pt-logo" width={64} height={64} />
          : <span className="pt-logo pt-logo-letter" aria-hidden="true">{client.name.trim().charAt(0)}</span>}
        <div className="min-w-0">
          <p className="text-xs text-neutral-500"><span className="pt-wave" aria-hidden="true">👋</span> {t.greet[dayPart(riyadhHour())]}، {t.welcome}</p>
          <h1 className="text-xl font-bold">{client.name}</h1>
          {client.accountManager && <p className="mt-1 text-sm text-neutral-600">{t.manager} <b>{client.accountManager.name}</b></p>}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {kpis.map((k) => (
          <Link key={k.label} href={portalHref(token, k.href)} className="rounded-2xl border border-neutral-200 p-4 transition hover:border-[#d4a548]">
            <div className="flex items-center gap-2 text-xs text-neutral-500"><k.Icon size={15} aria-hidden="true" /> {k.label}</div>
            <div className="mt-1 text-xl font-bold text-[#0d1a3d]">{k.value}</div>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        {nextMeet && (
          <Link href={portalHref(token, "/booking")} className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 font-medium text-emerald-900 ring-1 ring-emerald-200 hover:brightness-95">
            <CalendarClock size={16} aria-hidden="true" /> {T.book.homeNext(`${f.day(nextMeet.startsAt)} · ${f.time(nextMeet.startsAt)}`)}
          </Link>
        )}
        {proofs._count > 0 && (
          <Link href={portalHref(token, "/invoices")} title={t.proofsSub} className="flex items-center gap-1.5 rounded-xl bg-sky-50 px-3 py-2 font-medium text-sky-900 ring-1 ring-sky-200 hover:brightness-95">
            <Inbox size={16} aria-hidden="true" /> {t.proofs(proofs._count, f.sar(num(proofs._sum.amount ?? 0)))}
          </Link>
        )}
        <Link href={portalHref(token, "/report")} className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-[#0d1a3d] ring-1 ring-neutral-200 hover:ring-[#d4a548]">
          <FileChartColumn size={16} aria-hidden="true" /> {T.rep.homeLink}
        </Link>
      </div>

      <section aria-labelledby="todo-h" className="space-y-2">
        <h2 id="todo-h" className="font-bold">{t.todo}</h2>
        {todos.length === 0 ? (
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800"><CheckCircle2 size={18} aria-hidden="true" /> {t.allGood}</p>
        ) : (
          <ul className="space-y-2">
            {todos.map((x) => (
              <li key={x.key}>
                <Link href={x.href} className={`flex items-center gap-3 rounded-xl p-3 text-sm ring-1 transition hover:brightness-95 ${x.tone}`}>
                  <x.Icon size={18} className="shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1"><b className="block">{x.title}</b>{x.sub && <span className="block truncate text-xs opacity-80">{x.sub}</span>}</span>
                  <ArrowLeft size={16} className="shrink-0 ltr:rotate-180" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="ev-h" className="space-y-2">
        <h2 id="ev-h" className="font-bold">{t.news}</h2>
        {events.length === 0 ? <p className="text-sm text-neutral-500">{t.noNews}</p> : (
          <ul className="space-y-2">
            {events.map((e) => (
              <li key={e.id}>
                <Link href={portalHref(token, `/tx/${e.transaction.id}`)} className="block rounded-xl border border-neutral-200 p-3 text-sm hover:border-[#d4a548]">
                  <div className="text-[11px] text-neutral-500"><bdi dir="ltr">{txNumber(e.transaction.number)}</bdi> · {e.transaction.title} · {f.dateTime(e.createdAt)}</div>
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
