// «المطلوب الآن» في نظرة العميل: ما ننتظره من العميل، وما عليه منّا — مع رسالة واتساب جاهزة بالمطلوب منه
import Link from "next/link";
import { Hourglass, MessageCircle, Wrench } from "lucide-react";
import { type CurrentUser, can } from "@/lib/auth";
import { clientOverdue } from "@/lib/client-overdue";
import { validDocTypesByCompany, waText } from "@/lib/client-service";
import { db } from "@/lib/db";
import { DOC_TYPE_LABELS } from "@/lib/documents";
import { formatDate, formatSAR } from "@/lib/format";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { quoteNumber } from "@/lib/quotes";
import { visibleTxWhere } from "@/lib/transactions";
import { CardHead, Glass } from "./ui";

type Item = { key: string; text: string; sub?: string; href?: string; tone?: "late" };

export default async function NowBoard({ clientId, user }: { clientId: string; user: CurrentUser }) {
  const today = riyadhToday();
  const endOfToday = new Date(today.getTime() + DAY_MS);
  const reqs = can(user, "requests"), clients = can(user, "clients"), money = can(user, "accounts");
  const txWhere = { company: { clientId }, stage: { kind: "OPEN" as const }, ...visibleTxWhere(user) };
  const none = Promise.resolve([]);

  const [client, openTx, approvals, quotes, contracts, complaints, followUps, intakes, unread, overdue] = await Promise.all([
    db.client.findUnique({ where: { id: clientId }, select: { name: true, phone: true } }),
    reqs ? db.transaction.findMany({
      where: txWhere, orderBy: { createdAt: "asc" }, take: 60,
      select: { id: true, title: true, companyId: true, dueDate: true, waitingSince: true, waitingReason: true, serviceType: { select: { requiredDocs: true } } },
    }) : none,
    reqs ? db.txApproval.findMany({ where: { status: "PENDING", transaction: txWhere }, select: { id: true, title: true, transactionId: true }, take: 10 }) : none,
    reqs ? db.quote.findMany({ where: { clientId, status: "SENT", validUntil: { gte: today } }, select: { id: true, number: true, validUntil: true }, take: 10 }) : none,
    clients ? db.contract.findMany({ where: { clientId, signRequestedAt: { not: null }, clientSignedAt: null }, select: { id: true, title: true }, take: 10 }) : none,
    clients ? db.clientComplaint.findMany({ where: { clientId, status: { not: "RESOLVED" } }, select: { id: true, subject: true }, take: 10 }) : none,
    clients ? db.interaction.findMany({ where: { clientId, followUpDone: false, followUpAt: { lt: endOfToday } }, orderBy: { followUpAt: "asc" }, select: { id: true, followUpAt: true, followUpNote: true, summary: true }, take: 10 }) : none,
    reqs ? db.txIntake.count({ where: { clientId, status: "NEW" } }) : Promise.resolve(0),
    clients ? db.clientMessage.count({ where: { clientId, byClient: true, readAt: null } }) : Promise.resolve(0),
    clientOverdue(clientId),
  ]);
  if (!client) return null;

  // المستندات الناقصة للمعاملات الجارية (حسب المستندات الإلزامية لكل خدمة)
  const valid = openTx.length ? await validDocTypesByCompany([...new Set(openTx.map((t) => t.companyId))]) : {};
  const missing = new Set<string>();
  for (const t of openTx) for (const d of t.serviceType?.requiredDocs ?? []) if (!valid[t.companyId]?.includes(d)) missing.add(DOC_TYPE_LABELS[d]);

  const fromClient: Item[] = [
    ...openTx.filter((t) => t.waitingSince).map((t) => ({ key: `w${t.id}`, text: t.waitingReason || "استكمال مطلوب للمعاملة", sub: `${t.title} · منذ ${formatDate(t.waitingSince!)}`, href: `/requests/all/${t.id}` })),
    ...(missing.size ? [{ key: "docs", text: `مستندات ناقصة: ${[...missing].join("، ")}`, sub: "مطلوبة لمعاملات جارية", href: "?tab=documents" }] : []),
    ...approvals.map((a) => ({ key: `a${a.id}`, text: `موافقة: ${a.title}`, sub: "بانتظار قرار العميل", href: `/requests/all/${a.transactionId}?tab=quality` })),
    ...quotes.map((q) => ({ key: `q${q.id}`, text: `اعتماد عرض السعر ${quoteNumber(q.number)}`, sub: `صالح حتى ${formatDate(q.validUntil)}`, href: `/requests/quotes/${q.id}` })),
    ...contracts.map((c) => ({ key: `c${c.id}`, text: `توقيع العقد: ${c.title}`, sub: "طُلب التوقيع عبر البوابة", href: "?tab=contracts" })),
    ...(overdue ? [{ key: "inv", text: money ? `سداد مستحقات متأخرة ${formatSAR(overdue.overdue)}` : "سداد مستحقات متأخرة", sub: `أقدمها منذ ${overdue.oldestDays} يوماً`, href: money ? `/accounts/statements/${clientId}` : undefined, tone: "late" as const }] : []),
  ];

  const late = openTx.filter((t) => !t.waitingSince && t.dueDate && t.dueDate < today);
  const fromUs: Item[] = [
    ...late.map((t) => ({ key: `l${t.id}`, text: t.title, sub: `متأخرة ${Math.round((today.getTime() - t.dueDate!.getTime()) / DAY_MS)} يوم`, href: `/requests/all/${t.id}`, tone: "late" as const })),
    ...complaints.map((c) => ({ key: `k${c.id}`, text: `شكوى مفتوحة: ${c.subject}`, href: "?tab=complaints" })),
    ...followUps.map((f) => ({ key: `f${f.id}`, text: `متابعة: ${f.followUpNote || f.summary}`, sub: f.followUpAt! < today ? `فات موعدها ${formatDate(f.followUpAt!)}` : "اليوم", href: "?tab=notes", tone: f.followUpAt! < today ? "late" as const : undefined })),
    ...(intakes ? [{ key: "in", text: `طلبات خدمة جديدة من العميل (${intakes})`, sub: "بانتظار التحويل إلى معاملة", href: "/requests/intake" }] : []),
    ...(unread ? [{ key: "msg", text: `رسائل غير مقروءة من العميل (${unread})`, href: "?tab=portal" }] : []),
  ];

  // رسالة واتساب بالمطلوب من العميل (بلا مبالغ)
  const asks = fromClient.map((i) => (i.key === "inv" ? "سداد المستحقات المتأخرة" : i.key.startsWith("w") ? `${i.text} (${i.sub!.split(" · ")[0]})` : i.text));
  const wa = asks.length ? waText(client.phone, `السلام عليكم ${client.name}،\nلإكمال أعمالكم لدينا نحتاج منكم:\n${asks.map((a, n) => `${n + 1}. ${a}`).join("\n")}\nشاكرين تعاونكم.`) : null;

  const List = ({ items, empty }: { items: Item[]; empty: string }) => items.length ? (
    <ul className="mt-4 space-y-2">
      {items.slice(0, 8).map((i) => (
        <li key={i.key} className={`cl-tile px-3 py-2.5 ${i.tone === "late" ? "border-s-4 border-[#b3261e]" : ""}`}>
          {i.href ? <Link href={i.href} scroll={false} className="block text-[14.5px] font-bold hover:underline">{i.text}</Link> : <p className="text-[14.5px] font-bold">{i.text}</p>}
          {i.sub && <p className="cl-muted truncate text-xs">{i.sub}</p>}
        </li>
      ))}
      {items.length > 8 && <li className="cl-muted text-xs">و{items.length - 8} أخرى</li>}
    </ul>
  ) : <p className="cl-tile mt-4 p-5 text-center text-sm cl-muted">{empty}</p>;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Glass className="p-5">
        <CardHead icon={Hourglass} title="مطلوب من العميل" sub="ما ننتظره من العميل لإكمال العمل"
          end={wa ? <a href={wa} target="_blank" rel="noopener noreferrer" className="cl-btn-gold shrink-0 px-3 py-2 text-xs"><MessageCircle size={15} aria-hidden="true" /> رسالة واتساب</a> : undefined} />
        <List items={fromClient} empty="لا شيء مطلوب من العميل الآن." />
      </Glass>
      <Glass className="p-5">
        <CardHead icon={Wrench} title="مطلوب منّا" sub="ما على فريقنا تجاه العميل" />
        <List items={fromUs} empty="لا التزامات متأخرة علينا تجاه العميل." />
      </Glass>
    </div>
  );
}
