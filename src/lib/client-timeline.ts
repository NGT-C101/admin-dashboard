import "server-only";
// السجل الزمني الموحد للعميل: كل ما جرى معه في خط واحد (حسب صلاحيات المستخدم)
import type { ActivityItem } from "@/components/nx/ActivityLog";
import { type CurrentUser, can } from "./auth";
import { CONTRACT_TYPE_LABELS, INTERACTION_TYPE_LABELS } from "./clients";
import { db } from "./db";
import { DEAL_STAGE_LABELS, dealCode } from "./deals";
import { DOC_TYPE_LABELS } from "./documents";
import { formatDate, formatSAR, txNumber } from "./format";
import { letterNumber } from "./letters";
import { quoteNumber } from "./quotes";
import { surveyNumber } from "./surveys";
import { visibleTxWhere } from "./transactions";

const QUOTE_STATUS: Record<string, string> = { DRAFT: "مسودة", SENT: "مُرسل", ACCEPTED: "مقبول", REJECTED: "مرفوض", CANCELLED: "ملغى", EXPIRED: "منتهي" };

export async function clientTimeline(clientId: string, user: CurrentUser) {
  const seeTx = can(user, "requests");
  const txWhere = { AND: [{ company: { clientId } }, visibleTxWhere(user)] };
  const T = 300;
  const [client, companies, txs, deliveries, interactions, contracts, quotes, deals, logs, surveys, docs, reps] = await Promise.all([
    db.client.findUnique({ where: { id: clientId }, select: { createdAt: true, source: true } }),
    db.company.findMany({ where: { clientId }, select: { id: true, name: true, createdAt: true } }),
    seeTx ? db.transaction.findMany({ where: txWhere, orderBy: { createdAt: "desc" }, take: T, select: { id: true, number: true, title: true, createdAt: true, events: { where: { stage: { kind: { in: ["DONE", "CANCELLED"] } } }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } }, stage: { select: { name: true, kind: true } }, company: { select: { name: true } } } }) : [],
    seeTx ? db.delivery.findMany({ where: { transaction: txWhere }, orderBy: { deliveredAt: "desc" }, take: T, select: { id: true, deliveredAt: true, recipientName: true, transaction: { select: { id: true, number: true } } } }) : [],
    db.interaction.findMany({ where: { clientId }, orderBy: { occurredAt: "desc" }, take: T, select: { id: true, type: true, summary: true, occurredAt: true, createdBy: { select: { name: true } } } }),
    db.contract.findMany({ where: { clientId }, take: T, select: { id: true, title: true, type: true, startDate: true, cancelledAt: true, value: true } }),
    seeTx ? db.quote.findMany({ where: { clientId }, take: T, select: { id: true, number: true, title: true, status: true, total: true, createdAt: true, decidedAt: true } }) : [],
    db.deal.findMany({ where: { clientId }, take: T, select: { id: true, number: true, title: true, createdAt: true, value: true, owner: { select: { name: true } } } }),
    db.dealStageLog.findMany({ where: { deal: { clientId }, to: { in: ["WON", "LOST"] } }, take: T, select: { id: true, to: true, at: true, deal: { select: { id: true, number: true, title: true, lostReason: true } } } }),
    can(user, "pr") || can(user, "clients") ? db.survey.findMany({ where: { clientId, answeredAt: { not: null } }, take: T, select: { id: true, number: true, answeredAt: true, overall: true } }) : [],
    db.document.findMany({ where: { OR: [{ clientId }, { company: { clientId } }] }, orderBy: { createdAt: "desc" }, take: T, select: { id: true, type: true, title: true, createdAt: true, companyId: true, company: { select: { name: true } } } }),
    db.clientRepresentative.findMany({ where: { clientId }, select: { id: true, name: true, role: true, createdAt: true } }),
  ]);
  // المراسلات الرسمية المرتبطة بالعميل أو بإحدى معاملاته
  const letters = can(user, "admin-affairs") ? await db.letter.findMany({
    where: { status: { not: "CANCELLED" }, OR: [{ clientId }, { transaction: { company: { clientId } } }] }, orderBy: { createdAt: "desc" }, take: T,
    select: { id: true, direction: true, year: true, seq: true, subject: true, party: true, createdAt: true, receivedAt: true, approvedAt: true, transaction: { select: { number: true } } },
  }) : [];
  // التغطية الإعلامية التي ذُكر فيها العميل
  const mentions = can(user, "pr") || can(user, "clients") ? await db.prMention.findMany({
    where: { clientId }, orderBy: { date: "desc" }, take: T, select: { id: true, date: true, outlet: true, title: true, sentiment: true },
  }) : [];
  const base = `/clients/directory/${clientId}`;
  const it = (id: string, kind: string, d: Date, title: string, o: Partial<ActivityItem> = {}): ActivityItem => ({ id, kind, title, date: d.toISOString(), dateText: formatDate(d), ...o });
  const items: ActivityItem[] = [
    ...(client ? [it("client", "العميل", client.createdAt, "تسجيل العميل في المنصة", { sub: client.source ?? undefined, tone: "gold" })] : []),
    ...companies.map((c) => it(`co${c.id}`, "العميل", c.createdAt, `إضافة الشركة ${c.name}`, { href: `/clients/companies/${c.id}`, tone: "muted" })),
    ...reps.map((r) => it(`rp${r.id}`, "العميل", r.createdAt, `تسجيل المفوّض ${r.name}`, { sub: r.role ?? undefined, href: `${base}?tab=representatives`, tone: "muted" })),
    ...txs.flatMap((t) => [
      it(`t${t.id}`, "المعاملات", t.createdAt, `فتح ${txNumber(t.number)} — ${t.title}`, { sub: `${t.stage.name} · ${t.company.name}`, href: `/requests/all/${t.id}`, tone: "gold" }),
      ...(t.events[0] && t.stage.kind !== "OPEN" ? [it(`tc${t.id}`, "المعاملات", t.events[0].createdAt, `${t.stage.kind === "CANCELLED" ? "إلغاء" : "إنجاز"} ${txNumber(t.number)} — ${t.title}`, { href: `/requests/all/${t.id}`, tone: t.stage.kind === "CANCELLED" ? "bad" as const : "ok" as const })] : []),
    ]),
    ...deliveries.map((d) => it(`dv${d.id}`, "المعاملات", d.deliveredAt, `تسليم مخرجات ${txNumber(d.transaction.number)}`, { sub: `المستلم: ${d.recipientName}`, href: `/requests/all/${d.transaction.id}`, tone: "ok" })),
    ...interactions.map((i) => it(`i${i.id}`, "التواصل", i.occurredAt, i.summary, { sub: `${INTERACTION_TYPE_LABELS[i.type]} · ${i.createdBy.name}`, href: `${base}?tab=communications`, tone: "muted" })),
    ...contracts.map((c) => it(`c${c.id}`, "العقود", c.startDate, `عقد «${c.title}»`, { sub: [c.cancelledAt ? "ملغى" : CONTRACT_TYPE_LABELS[c.type], c.value ? formatSAR(c.value) : null].filter(Boolean).join(" · "), href: `/clients/contracts/${c.id}`, tone: c.cancelledAt ? "bad" : "ok" })),
    ...quotes.flatMap((q) => [
      it(`q${q.id}`, "عروض الأسعار", q.createdAt, `${quoteNumber(q.number)} — ${q.title}`, { sub: `${formatSAR(q.total)} · ${QUOTE_STATUS[q.status] ?? q.status}`, href: `/requests/quotes/${q.id}`, tone: "gold" }),
      ...(q.decidedAt && (q.status === "ACCEPTED" || q.status === "REJECTED") ? [it(`qd${q.id}`, "عروض الأسعار", q.decidedAt, `${q.status === "ACCEPTED" ? "قبول" : "رفض"} العرض ${quoteNumber(q.number)}`, { href: `/requests/quotes/${q.id}`, tone: q.status === "ACCEPTED" ? "ok" as const : "bad" as const })] : []),
    ]),
    ...deals.map((d) => it(`d${d.id}`, "الصفقات", d.createdAt, `صفقة ${dealCode(d.number)} — ${d.title}`, { sub: [d.value ? formatSAR(d.value) : null, d.owner?.name].filter(Boolean).join(" · "), href: `/clients/pipeline/${d.id}`, tone: "gold" })),
    ...logs.map((l) => it(`dl${l.id}`, "الصفقات", l.at, `${DEAL_STAGE_LABELS[l.to]}: ${l.deal.title}`, { sub: l.to === "LOST" ? l.deal.lostReason ?? undefined : dealCode(l.deal.number), href: `/clients/pipeline/${l.deal.id}`, tone: l.to === "WON" ? "ok" : "bad" })),
    ...surveys.map((s) => it(`s${s.id}`, "الرضا", s.answeredAt!, `تقييم العميل ${s.overall ?? "—"} من 5`, { sub: surveyNumber(s.number), tone: (s.overall ?? 5) <= 2 ? "bad" : (s.overall ?? 0) >= 4 ? "ok" : "gold" })),
    ...letters.map((l) => it(`lt${l.id}`, "المراسلات", l.receivedAt ?? l.approvedAt ?? l.createdAt, `${l.direction === "INCOMING" ? "خطاب وارد من" : "خطاب صادر إلى"} ${l.party}: ${l.subject}`, {
      sub: [letterNumber(l), l.transaction ? txNumber(l.transaction.number) : null].filter(Boolean).join(" · ") || undefined, href: `/admin-affairs/correspondence/${l.id}`, tone: "muted",
    })),
    ...mentions.map((m) => it(`mn${m.id}`, "الإعلام", m.date, `تغطية في ${m.outlet}: ${m.title}`, { href: can(user, "pr") ? `/pr/media?id=${m.id}` : undefined, tone: m.sentiment === "NEGATIVE" ? "bad" : m.sentiment === "POSITIVE" ? "ok" : "muted" })),
    ...docs.map((d) => it(`doc${d.id}`, "المستندات", d.createdAt, `${DOC_TYPE_LABELS[d.type]}${d.title ? ` — ${d.title}` : ""}`, { sub: d.company?.name, href: d.companyId ? `/clients/companies/${d.companyId}?tab=documents` : `${base}?tab=documents`, tone: "muted" })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  return { items, kinds: [...new Set(items.map((i) => i.kind))] };
}
