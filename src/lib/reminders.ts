// التذكيرات اليومية التلقائية في جرس الإشعارات (تعمل مرة واحدة يومياً بعد الساعة 8 صباحاً بتوقيت الرياض)
import "server-only";
import type { NotificationKind, ServiceTier } from "@prisma/client";
import { getSlaPolicy, scaleDays, scaledSteps } from "./client-sla";
import { baseDb, db } from "./db";
import { formatDate, formatDateTime, txNumber } from "./format";
import { approversOf, managerUserOf, notify, sectionUsers } from "./notifications";
import { quoteNumber } from "./quotes";
import { STALE_DAYS, dealCode } from "./deals";
import { getOpportunities } from "./opportunities";
import { DAY_MS, dateKey, riyadhToday } from "./time";
import { DOC_TYPE_LABELS } from "./documents";
import { getTrainingSettings } from "./training";
import { DUE_ESCALATION, daysAr, daysSince, stuckLevel } from "./tx-workflow";
import { runRecurring } from "./tx-finance";
import { runHandovers } from "./tx-handover";
import { runTimedRules } from "./tx-rules";
import { RISK_SELECT, durationStats, riskInput, statsFor, txRisk } from "./tx-insights";

export const REMINDER_HOUR = 8; // الساعة 8 صباحاً
export const SOON_DAYS = 30; // المستندات والسجلات والعقود والإقامات: قبل 30 يوماً
const LAST_RUN_KEY = "reminders-last-run";

type Item = { key: string; title: string; href: string };
// المستلم ← العناصر الجديدة (تُجمع في إشعار واحد إذا كانت أكثر من عنصر)
class Inbox {
  private m = new Map<string, Item[]>();
  add(userIds: (string | null | undefined)[], item: Item) {
    for (const id of new Set(userIds.filter((x): x is string => !!x))) {
      const list = this.m.get(id) ?? [];
      if (!list.some((i) => i.key === item.key)) list.push(item);
      this.m.set(id, list);
    }
  }
  entries() { return [...this.m.entries()]; }
}

const plural = (n: number, [one, two, few, many]: [string, string, string, string]) =>
  n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`;

// يُرسل إشعاراً واحداً لكل مستلم: عنصر واحد بعنوانه، أو ملخصاً بعدد العناصر مع أول ثلاثة
async function deliver(inbox: Inbox, kind: NotificationKind, summary: (n: number) => string, listHref: string) {
  let sent = 0;
  for (const [userId, items] of inbox.entries()) {
    if (items.length === 1) await notify({ to: [userId], kind, title: items[0].title, href: items[0].href });
    else {
      const more = items.length > 3 ? `\n… و${items.length - 3} غيرها` : "";
      await notify({ to: [userId], kind, title: summary(items.length), body: items.slice(0, 3).map((i) => `• ${i.title}`).join("\n") + more, href: listHref });
    }
    sent++;
  }
  return sent;
}

// تذكير لمرة واحدة: يعيد true أول مرة فقط لهذا المفتاح
async function once(key: string) {
  try {
    await baseDb.reminderLog.create({ data: { key } });
    return true;
  } catch {
    return false; // أُرسل من قبل
  }
}

// سجل التصعيد على المعاملة (أسماء من أُبلغوا)
async function logEscalation(transactionId: string, kind: "DUE" | "STAGE", level: number, reason: string, to: (string | null | undefined)[]) {
  const ids = [...new Set(to.filter((x): x is string => !!x))];
  const names = ids.length ? (await baseDb.user.findMany({ where: { id: { in: ids } }, select: { name: true } })).map((u) => u.name) : [];
  await baseDb.txEscalation.create({ data: { transactionId, kind, level, reason, notified: names } }).catch(() => null);
}

// —————————————————— المعاملات ——————————————————
async function transactions(today: Date) {
  // المعاملات الدورية المستحقة تُفتح أولاً لتدخل في بقية التنبيهات
  const recurringCreated = await runRecurring(db, today).catch((e) => { console.error("recurring failed", e); return 0; });
  // البديل أثناء الإجازة: التحويل والإعادة قبل بقية التنبيهات (لتصل للمسؤول الفعلي)
  const handed = await runHandovers(db, today).catch((e) => { console.error("handovers failed", e); return 0; });
  // قواعد الأتمتة الزمنية (متأخرة / بانتظار العميل لعدد أيام)
  const ruled = await runTimedRules(db, today, once).catch((e) => { console.error("timed rules failed", e); return 0; });
  // طلبات الخدمة الإلكترونية التي مضى عليها يوم دون تحويل أو اعتذار: تذكير واحد لمسؤول العميل والإدارة
  let intakeAlerts = 0;
  const staleIntakes = await db.txIntake.findMany({
    where: { status: "NEW", createdAt: { lt: new Date(Date.now() - DAY_MS) } }, take: 100,
    select: { id: true, number: true, serviceName: true, client: { select: { name: true, accountManagerId: true } } },
  });
  if (staleIntakes.length) {
    const managers = await sectionUsers("requests", "MANAGE");
    for (const i of staleIntakes) {
      if (!(await once(`intake-stale:${i.id}`))) continue;
      await notify({
        to: [i.client.accountManagerId, ...managers], kind: "TRANSACTION", href: "/requests/intake",
        title: `طلب خدمة إلكتروني من ${i.client.name} لم يُعالَج منذ أكثر من يوم`, body: `REQ-${String(i.number).padStart(4, "0")} — ${i.serviceName}`,
      });
      intakeAlerts++;
    }
  }
  const tomorrow = new Date(today.getTime() + DAY_MS);
  const open = { stage: { kind: "OPEN" as const }, assigneeId: { not: null } };
  const select = {
    id: true, number: true, title: true, dueDate: true, assigneeId: true, confidential: true, assignee: { select: { name: true } },
    company: { select: { client: { select: { tier: true } } } },
  };
  // مستوى خدمة العميل يسرّع التصعيد (نسبة من الحدود المعتادة)
  const sla = await getSlaPolicy(db);
  const escPct = (t: { company: { client: { tier: ServiceTier } | null } | null }) => sla[t.company?.client?.tier ?? "STANDARD"].escalatePct;
  const [overdue, dueTomorrow, notAccepted, readyWaiting] = await Promise.all([
    db.transaction.findMany({ where: { ...open, dueDate: { lt: today }, waitingSince: null }, select, orderBy: { dueDate: "asc" } }),
    db.transaction.findMany({ where: { ...open, dueDate: { gte: tomorrow, lt: new Date(tomorrow.getTime() + DAY_MS) } }, select }),
    db.transaction.findMany({ where: { ...open, acceptedAt: null, updatedAt: { lt: new Date(Date.now() - DAY_MS) } }, select }),
    db.transaction.findMany({
      where: { assigneeId: { not: null }, stage: { readyForDelivery: true, kind: { not: "CANCELLED" } }, updatedAt: { lt: new Date(Date.now() - 3 * DAY_MS) } },
      select,
    }),
  ]);
  const days = (d: Date) => Math.round((today.getTime() - d.getTime()) / DAY_MS);
  const late = new Inbox(), soon = new Inbox(), accept = new Inbox(), deliverBox = new Inbox(), team = new Inbox();
  const href = (id: string) => `/requests/all/${id}`;

  for (const t of overdue) {
    const d = days(t.dueDate!);
    late.add([t.assigneeId], { key: t.id, title: `${txNumber(t.number)} — ${t.title}: متأخرة ${d === 1 ? "يوماً واحداً" : d === 2 ? "يومين" : `${d} ${d <= 10 ? "أيام" : "يوماً"}`}`, href: href(t.id) });
  }
  for (const t of dueTomorrow) soon.add([t.assigneeId], { key: t.id, title: `${txNumber(t.number)} — ${t.title}: موعدها غداً`, href: href(t.id) });
  for (const t of notAccepted) {
    if (await once(`tx-accept:${t.id}:${t.assigneeId}`))
      accept.add([t.assigneeId], { key: t.id, title: `${txNumber(t.number)} — ${t.title}: بانتظار استلامك بتعهد`, href: href(t.id) });
  }
  for (const t of readyWaiting) {
    if (await once(`tx-deliver:${t.id}`))
      deliverBox.add([t.assigneeId], { key: t.id, title: `${txNumber(t.number)} — ${t.title}: جاهزة ولم تُسلَّم للعميل منذ أكثر من 3 أيام`, href: href(t.id) });
  }

  // التعثر في مرحلة: يتجاوز الحد الأقصى لأيامها → المسؤول، ضعفه → المدير المباشر، ثلاثة أضعافه → الإدارة الكاملة
  const stuckBox = new Inbox(), waitBox = new Inbox();
  const stuckRows = await db.transaction.findMany({
    // لا تصعيد على المرحلة طالما المعاملة بانتظار طلب داخلي لدى إدارة أخرى
    where: { stage: { kind: "OPEN", maxDays: { not: null } }, waitingSince: null, handoffs: { none: { status: "OPEN", kind: "REQUEST" } } },
    select: { ...select, stageId: true, stageChangedAt: true, waitingSince: true, stage: { select: { name: true, kind: true, maxDays: true } } },
  });
  const managers = stuckRows.length ? await sectionUsers("requests", "MANAGE") : [];
  for (const t of stuckRows) {
    const pct = escPct(t);
    const level = stuckLevel(t, Date.now(), pct);
    if (!level) continue;
    const d = daysSince(t.stageChangedAt);
    const limit = scaleDays(t.stage.maxDays!, pct);
    const title = `${txNumber(t.number)} — ${t.title}: في مرحلة «${t.stage.name}» منذ ${daysAr(d)} (الحد ${daysAr(limit)})`;
    for (let l = 1; l <= level; l++) {
      if (!(await once(`tx-stuck:${t.id}:${t.stageId}:${t.stageChangedAt.getTime()}:${l}`))) continue;
      const mgr = t.assigneeId ? await managerUserOf(t.assigneeId) : null;
      const to = l === 1 ? [t.assigneeId ?? managers[0]] : l === 2 ? [mgr ?? managers[0]] : t.confidential ? [] : managers;
      await logEscalation(t.id, "STAGE", l, `في مرحلة «${t.stage.name}» منذ ${daysAr(d)} (الحد ${daysAr(limit)})`, to);
      stuckBox.add(to.filter((x): x is string => !!x), { key: t.id, title: l === 1 ? title : `تصعيد: ${title}${t.assignee ? ` — ${t.assignee.name}` : ""}`, href: href(t.id) });
    }
  }
  // تجاوز الموعد المستهدف: يوم → المسؤول، 3 أيام → المدير المباشر، 7 أيام → إدارة المعاملات (غير السرية)
  const dueBox = new Inbox();
  const dueManagers = overdue.length ? (managers.length ? managers : await sectionUsers("requests", "MANAGE")) : [];
  for (const t of overdue) {
    const d = days(t.dueDate!);
    const steps = scaledSteps(DUE_ESCALATION, escPct(t));
    const level = d >= steps[2] ? 3 : d >= steps[1] ? 2 : 1;
    for (let l = 1; l <= level; l++) {
      if (!(await once(`tx-due:${t.id}:${t.dueDate!.getTime()}:${l}`))) continue;
      const mgr = l === 2 && t.assigneeId ? await managerUserOf(t.assigneeId) : null;
      const to = l === 1 ? [t.assigneeId] : l === 2 ? [mgr ?? dueManagers[0]] : t.confidential ? [] : dueManagers;
      await logEscalation(t.id, "DUE", l, `متأخرة ${daysAr(d)} عن موعدها المستهدف`, to);
      // المستوى الأول يصل في التذكير اليومي بالمتأخرات، والتصعيد للمستويين الآخرين برسالة مستقلة
      if (l > 1) dueBox.add(to.filter((x): x is string => !!x), { key: t.id, title: `تصعيد: ${txNumber(t.number)} — ${t.title}: متأخرة ${daysAr(d)}${t.assignee ? ` — ${t.assignee.name}` : ""}`, href: href(t.id) });
    }
  }

  // بانتظار العميل: تذكير المسؤول كل 3 أيام بمتابعة العميل
  const waitingRows = await db.transaction.findMany({ where: { ...open, waitingSince: { lt: new Date(Date.now() - 3 * DAY_MS) } }, select: { ...select, waitingSince: true, waitingReason: true } });
  for (const t of waitingRows) {
    const d = daysSince(t.waitingSince!);
    if (await once(`tx-waiting:${t.id}:${t.waitingSince!.getTime()}:${Math.floor(d / 3)}`))
      waitBox.add([t.assigneeId], { key: t.id, title: `${txNumber(t.number)} — ${t.title}: بانتظار العميل منذ ${daysAr(d)}${t.waitingReason ? ` (${t.waitingReason})` : ""}`, href: href(t.id) });
  }

  // طلبات مراجعة الجودة المعلّقة أكثر من يوم → المراجعون (المدير المباشر أو الإدارة)
  const reviewBox = new Inbox();
  const pendingReviews = await db.txReview.findMany({
    where: { approved: null, createdAt: { lt: new Date(Date.now() - DAY_MS) }, transaction: { stage: { kind: "OPEN" } } },
    select: { id: true, requestedById: true, transaction: { select: { id: true, number: true, title: true, assigneeId: true } } },
  });
  for (const r of pendingReviews) {
    if (!(await once(`tx-review:${r.id}`))) continue;
    const to = (await approversOf(r.transaction.assigneeId ?? r.requestedById, "requests")).filter((id) => id !== r.requestedById);
    reviewBox.add(to, { key: r.id, title: `${txNumber(r.transaction.number)} — ${r.transaction.title}: بانتظار مراجعتك قبل التسليم`, href: href(r.transaction.id) });
  }

  // خطر تأخير عالٍ (قبل أن تتأخر فعلاً): المسؤول ومديره المباشر، مرة أسبوعياً لكل معاملة
  const riskBox = new Inbox();
  const riskRows = await db.transaction.findMany({
    where: { stage: { kind: "OPEN" }, assigneeId: { not: null }, OR: [{ dueDate: null }, { dueDate: { gte: today } }, { waitingSince: { not: null } }] },
    select: { id: true, number: true, title: true, ...RISK_SELECT },
  });
  const durStats = await durationStats(db, riskRows.map((t) => t.serviceTypeId));
  const week = Math.floor(today.getTime() / (7 * DAY_MS));
  for (const t of riskRows) {
    const r = txRisk(riskInput(t), statsFor(durStats, t));
    if (r.level !== "high" || r.overdue || !(await once(`tx-risk:${t.id}:${week}`))) continue;
    const mgr = await managerUserOf(t.assigneeId!);
    riskBox.add([t.assigneeId, mgr], { key: t.id, title: `${txNumber(t.number)} — ${t.title}: خطر تأخير عالٍ (${r.reasons[0]})`, href: href(t.id) });
  }

  // ملخص للمدير المباشر: المتأخرات غير السرية لفريقه (لمن لديه صلاحية عرض المعاملات)
  const viewers = new Set(await sectionUsers("requests", "VIEW"));
  const byAssignee = new Map<string, typeof overdue>();
  for (const t of overdue) if (!t.confidential) byAssignee.set(t.assigneeId!, [...(byAssignee.get(t.assigneeId!) ?? []), t]);
  for (const [assigneeId, list] of byAssignee) {
    const mgr = await managerUserOf(assigneeId);
    if (!mgr || !viewers.has(mgr)) continue;
    team.add([mgr], { key: assigneeId, title: `${list[0].assignee?.name ?? "—"}: ${plural(list.length, ["معاملة متأخرة", "معاملتان متأخرتان", "معاملات متأخرة", "معاملة متأخرة"])}`, href: `/requests/all?status=overdue&assignee=${assigneeId}` });
  }

  return (
    recurringCreated + handed + ruled + intakeAlerts +
    (await deliver(late, "TRANSACTION", (n) => `لديك ${plural(n, ["معاملة متأخرة", "معاملتان متأخرتان", "معاملات متأخرة", "معاملة متأخرة"])} عن موعدها`, "/requests/all?status=overdue&assignee=me")) +
    (await deliver(soon, "TRANSACTION", (n) => `${plural(n, ["معاملة", "معاملتان", "معاملات", "معاملة"])} موعدها غداً`, "/requests/all?assignee=me")) +
    (await deliver(accept, "TRANSACTION", (n) => `${plural(n, ["معاملة", "معاملتان", "معاملات", "معاملة"])} بانتظار استلامك بتعهد`, "/requests/all?status=accept")) +
    (await deliver(deliverBox, "TRANSACTION", (n) => `${plural(n, ["معاملة جاهزة", "معاملتان جاهزتان", "معاملات جاهزة", "معاملة جاهزة"])} لم تُسلَّم للعميل بعد`, "/requests/deliverables?mine=1")) +
    (await deliver(team, "TRANSACTION", () => "معاملات متأخرة لدى فريقك", "/requests/all?status=overdue")) +
    (await deliver(dueBox, "TRANSACTION", (n) => `تصعيد: ${plural(n, ["معاملة متأخرة", "معاملتان متأخرتان", "معاملات متأخرة", "معاملة متأخرة"])} عن موعدها`, "/requests/all?status=overdue")) +
    (await deliver(stuckBox, "TRANSACTION", (n) => `${plural(n, ["معاملة متعثرة", "معاملتان متعثرتان", "معاملات متعثرة", "معاملة متعثرة"])} في مرحلتها`, "/requests/all?status=stuck")) +
    (await deliver(reviewBox, "TRANSACTION", (n) => `${plural(n, ["معاملة", "معاملتان", "معاملات", "معاملة"])} بانتظار مراجعتك قبل التسليم`, "/requests/all?status=review")) +
    (await deliver(riskBox, "TRANSACTION", (n) => `${plural(n, ["معاملة", "معاملتان", "معاملات", "معاملة"])} في خطر تأخير عالٍ — تدخّل قبل الموعد`, "/requests/risk")) +
    (await deliver(waitBox, "TRANSACTION", (n) => `${plural(n, ["معاملة", "معاملتان", "معاملات", "معاملة"])} بانتظار العميل — يرجى متابعته`, "/requests/all?status=waiting&assignee=me"))
  );
}

// —————————————————— العملاء ——————————————————
// مرحلتان لكل عنصر: عند دخوله آخر 30 يوماً، وعند انتهائه فعلاً
const stage = (d: Date, today: Date) => (d < today ? "expired" : "soon");
// صياغة محايدة تصلح للمذكر والمؤنث (السجل، الإقامة، العقد…)
const whenText = (d: Date, today: Date) => (d < today ? `تجاوز موعد الانتهاء (${formatDate(d)})` : `موعد الانتهاء ${formatDate(d)}`);

async function clients(today: Date) {
  const horizon = new Date(today.getTime() + (SOON_DAYS + 1) * DAY_MS);
  const live = { archivedAt: null };
  const [docs, crs, contracts, followUps, quotes, managers] = await Promise.all([
    db.document.findMany({
      where: { expiresAt: { not: null, lt: horizon, gte: new Date(today.getTime() - 7 * DAY_MS) }, OR: [{ client: live }, { company: { client: live } }] },
      select: {
        id: true, type: true, title: true, expiresAt: true,
        client: { select: { id: true, name: true, accountManagerId: true } },
        company: { select: { id: true, name: true, client: { select: { accountManagerId: true } } } },
      },
    }),
    db.company.findMany({
      where: { client: live, crExpiry: { not: null, lt: horizon, gte: new Date(today.getTime() - 7 * DAY_MS) } },
      select: { id: true, name: true, crExpiry: true, client: { select: { accountManagerId: true } } },
    }),
    db.contract.findMany({
      where: { client: live, cancelledAt: null, autoRenew: false, endDate: { not: null, lt: horizon, gte: new Date(today.getTime() - 7 * DAY_MS) } },
      select: { id: true, number: true, title: true, endDate: true, client: { select: { id: true, name: true, accountManagerId: true } } },
    }),
    db.interaction.findMany({
      where: { client: live, followUpDone: false, followUpAt: { gte: new Date(today.getTime() - 3 * 3600_000), lt: new Date(today.getTime() + DAY_MS - 3 * 3600_000) } },
      select: { id: true, followUpNote: true, summary: true, assigneeId: true, createdById: true, client: { select: { id: true, name: true } } },
    }),
    db.quote.findMany({
      where: { status: "SENT", validUntil: { gte: today, lt: new Date(today.getTime() + 2 * DAY_MS) } },
      select: { id: true, number: true, title: true, createdById: true, client: { select: { name: true, accountManagerId: true } } },
    }),
    sectionUsers("clients", "MANAGE"),
  ]);
  // وثائق عمالة الشركات: الإقامة ورخصة العمل والتأمين (قبل 30 يوماً ثم عند الانتهاء) — إلا إن كانت عليها معاملة جارية
  const wRange = { lt: horizon, gte: new Date(today.getTime() - 7 * DAY_MS) };
  const workers = await db.companyWorker.findMany({
    where: {
      status: { in: ["ACTIVE", "VACATION", "ABSCONDED"] }, company: { client: live }, transactions: { none: { stage: { kind: "OPEN" } } },
      OR: [{ iqamaExpiry: wRange }, { workPermitExpiry: wRange }, { insuranceExpiry: wRange }],
    },
    select: { id: true, name: true, iqamaExpiry: true, workPermitExpiry: true, insuranceExpiry: true, company: { select: { id: true, name: true, client: { select: { accountManagerId: true } } } } },
  });
  // الالتزامات النظامية (رخص البلدية والدفاع المدني والشهادات…) — إلا إن كانت عليها معاملة جارية
  const compliance = await db.companyCompliance.findMany({
    where: { notApplicable: false, expiryDate: wRange, company: { client: live }, transactions: { none: { stage: { kind: "OPEN" } } } },
    select: { id: true, title: true, expiryDate: true, company: { select: { id: true, name: true, client: { select: { accountManagerId: true } } } } },
  });
  // مدير الحساب، وإن لم يوجد: أصحاب الإدارة الكاملة على العملاء
  const owners = (m: string | null | undefined) => (m ? [m] : managers);
  const box = new Inbox(), fu = new Inbox(), qb = new Inbox();

  for (const d of docs) {
    const owner = d.client ?? d.company;
    const mgr = d.client?.accountManagerId ?? d.company?.client.accountManagerId;
    if (!owner || !(await once(`doc:${d.id}:${dateKey(d.expiresAt!)}:${stage(d.expiresAt!, today)}`))) continue;
    const href = d.client ? `/clients/directory/${d.client.id}` : `/clients/companies/${d.company!.id}`;
    box.add(owners(mgr), { key: `doc:${d.id}`, title: `${DOC_TYPE_LABELS[d.type]}${d.title ? ` (${d.title})` : ""} — ${owner.name}: ${whenText(d.expiresAt!, today)}`, href });
  }
  const wb = new Inbox();
  for (const w of workers) {
    for (const [d, label] of [[w.iqamaExpiry, "الإقامة"], [w.workPermitExpiry, "رخصة العمل"], [w.insuranceExpiry, "التأمين الطبي"]] as const) {
      if (!d || d >= horizon || d < new Date(today.getTime() - 7 * DAY_MS)) continue;
      if (!(await once(`worker:${w.id}:${label}:${dateKey(d)}:${stage(d, today)}`))) continue;
      wb.add(owners(w.company.client.accountManagerId), { key: `w:${w.id}:${label}`, title: `${label} — ${w.name} (${w.company.name}): ${whenText(d, today)}`, href: `/clients/companies/${w.company.id}?tab=workers` });
    }
  }
  // الصفقات: خطوة تالية حلّ موعدها (مرة يومياً) أو صفقة راكدة بلا تحريك (مرة لكل مرحلة)
  const openDeals = await db.deal.findMany({
    where: { stage: { in: ["NEW", "CONTACTED", "PROPOSAL", "NEGOTIATION"] }, OR: [{ nextStepAt: { lt: new Date(today.getTime() + DAY_MS) } }, { stageChangedAt: { lt: new Date(today.getTime() - STALE_DAYS * DAY_MS) } }] },
    select: { id: true, number: true, title: true, ownerId: true, nextStep: true, nextStepAt: true, stageChangedAt: true, client: { select: { name: true, accountManagerId: true } } },
  });
  const db2 = new Inbox();
  for (const d of openDeals) {
    const to = d.ownerId ? [d.ownerId] : owners(d.client.accountManagerId);
    if (d.nextStepAt && d.nextStepAt.getTime() < today.getTime() + DAY_MS && (await once(`deal-step:${d.id}:${dateKey(today)}`))) {
      db2.add(to, { key: `ds:${d.id}`, title: `${dealCode(d.number)} — ${d.client.name}: ${d.nextStep ?? "الخطوة التالية"} ${d.nextStepAt < today ? "(متأخرة)" : "(اليوم)"}`, href: `/clients/pipeline/${d.id}` });
    } else if (d.stageChangedAt.getTime() < today.getTime() - STALE_DAYS * DAY_MS && (await once(`deal-stale:${d.id}:${d.stageChangedAt.getTime()}`))) {
      db2.add(to, { key: `dst:${d.id}`, title: `${dealCode(d.number)} — ${d.client.name}: لم تتحرك منذ أكثر من ${STALE_DAYS} يوماً`, href: `/clients/pipeline/${d.id}` });
    }
  }
  // فرص البيع الجديدة (الأنواع التي ليس لها تذكير مستقل) — مرة واحدة لكل فرصة
  const ob = new Inbox();
  for (const o of await getOpportunities()) {
    if (!["no-contract", "nitaqat", "dormant", "lead"].includes(o.kind) || !(await once(`opp:${o.key}`))) continue;
    ob.add(owners(o.managerId), { key: o.key, title: o.title, href: "/clients/opportunities?mine=1" });
  }
  // تفويضات المفوّضين وسجلات/رخص الفروع
  const [reps, branches] = await Promise.all([
    db.clientRepresentative.findMany({ where: { authExpiry: wRange, client: live }, select: { id: true, name: true, authExpiry: true, client: { select: { id: true, name: true, accountManagerId: true } } } }),
    db.companyBranch.findMany({
      where: { company: { client: live }, OR: [{ crExpiry: wRange }, { licenseExpiry: wRange }] },
      select: { id: true, name: true, crExpiry: true, licenseExpiry: true, company: { select: { id: true, name: true, client: { select: { accountManagerId: true } } } } },
    }),
  ]);
  for (const r of reps) {
    if (!(await once(`rep:${r.id}:${dateKey(r.authExpiry!)}:${stage(r.authExpiry!, today)}`))) continue;
    box.add(owners(r.client.accountManagerId), { key: `rep:${r.id}`, title: `تفويض ${r.name} — ${r.client.name}: ${whenText(r.authExpiry!, today)}`, href: `/clients/directory/${r.client.id}?tab=representatives` });
  }
  for (const b of branches) {
    for (const [d, label] of [[b.crExpiry, "السجل الفرعي"], [b.licenseExpiry, "رخصة بلدية الفرع"]] as const) {
      if (!d || d >= horizon || d < new Date(today.getTime() - 7 * DAY_MS)) continue;
      if (!(await once(`branch:${b.id}:${label}:${dateKey(d)}:${stage(d, today)}`))) continue;
      box.add(owners(b.company.client.accountManagerId), { key: `br:${b.id}:${label}`, title: `${label} — ${b.name} (${b.company.name}): ${whenText(d, today)}`, href: `/clients/companies/${b.company.id}?tab=branches` });
    }
  }
  for (const x of compliance) {
    if (!(await once(`compliance:${x.id}:${dateKey(x.expiryDate!)}:${stage(x.expiryDate!, today)}`))) continue;
    box.add(owners(x.company.client.accountManagerId), { key: `cmp:${x.id}`, title: `${x.title} — ${x.company.name}: ${whenText(x.expiryDate!, today)}`, href: `/clients/companies/${x.company.id}?tab=compliance` });
  }
  for (const c of crs) {
    if (!(await once(`cr:${c.id}:${dateKey(c.crExpiry!)}:${stage(c.crExpiry!, today)}`))) continue;
    box.add(owners(c.client.accountManagerId), { key: `cr:${c.id}`, title: `السجل التجاري — ${c.name}: ${whenText(c.crExpiry!, today)}`, href: `/clients/companies/${c.id}` });
  }
  for (const c of contracts) {
    if (!(await once(`contract:${c.id}:${dateKey(c.endDate!)}:${stage(c.endDate!, today)}`))) continue;
    box.add(owners(c.client.accountManagerId), { key: `contract:${c.id}`, title: `عقد «${c.title}» — ${c.client.name}: ${whenText(c.endDate!, today)}`, href: `/clients/directory/${c.client.id}?tab=contracts` });
  }
  for (const f of followUps) {
    fu.add([f.assigneeId ?? f.createdById], { key: f.id, title: `متابعة ${f.client.name} اليوم${f.followUpNote ? `: ${f.followUpNote}` : ""}`, href: `/clients/directory/${f.client.id}?tab=communications` });
  }
  for (const q of quotes) {
    if (!(await once(`quote-exp:${q.id}`))) continue;
    qb.add([q.createdById, q.client.accountManagerId], { key: q.id, title: `عرض السعر ${quoteNumber(q.number)} — ${q.client.name}: تنتهي صلاحيته قريباً دون رد من العميل`, href: `/requests/quotes/${q.id}` });
  }

  // بنود العمل من محاضر الاجتماعات: يوم موعدها ثم مرة عند التأخر
  const acts = await db.meetingAction.findMany({
    where: { doneAt: null, assigneeId: { not: null }, dueAt: { lte: today, gte: new Date(today.getTime() - 7 * DAY_MS) } },
    select: { id: true, title: true, dueAt: true, assigneeId: true, interaction: { select: { client: { select: { id: true, name: true } } } } },
  });
  for (const a of acts) {
    if (!(await once(`meeting-action:${a.id}:${stage(a.dueAt!, today)}`))) continue;
    fu.add([a.assigneeId], { key: `ma:${a.id}`, title: `${a.title} — ${a.interaction.client.name} (${a.dueAt! < today ? "متأخر" : "اليوم"})`, href: `/clients/directory/${a.interaction.client.id}?tab=communications` });
  }
  // عملاء جدد لم يكتمل استلامهم بعد 14 يوماً (مرة واحدة)
  const stalled = await db.client.findMany({ where: { ...live, status: { not: "LEAD" }, onboardedAt: null, createdAt: { lt: new Date(today.getTime() - 14 * DAY_MS) } }, select: { id: true, name: true, accountManagerId: true } });
  for (const c of stalled) {
    if (!(await once(`onboarding:${c.id}`))) continue;
    box.add(owners(c.accountManagerId), { key: `onb:${c.id}`, title: `لم يكتمل استلام العميل ${c.name} منذ أكثر من 14 يوماً`, href: `/clients/directory/${c.id}` });
  }
  // عروض تجديد العقود: مسودة تلقائية قبل الانتهاء بـ 30 يوماً (إن لم يوجد عرض تجديد مفتوح أو مقبول)
  const rb = new Inbox();
  const renew = await db.contract.findMany({
    where: { client: live, cancelledAt: null, autoRenew: false, type: { not: "ONE_TIME" }, value: { not: null }, endDate: { gte: today, lt: new Date(today.getTime() + 31 * DAY_MS) },
      renewalQuotes: { none: { status: { in: ["DRAFT", "SENT", "ACCEPTED"] } } } },
    select: { id: true, title: true, createdById: true, client: { select: { name: true, accountManagerId: true } } },
  });
  for (const k of renew) {
    if (!(await once(`renewal-quote:${k.id}:${dateKey(today).slice(0, 7)}`))) continue;
    const { contractRenewalQuote } = await import("./renewal-quotes");
    const q = await contractRenewalQuote(k.id, 0, k.client.accountManagerId ?? k.createdById);
    if (q) rb.add(owners(k.client.accountManagerId), { key: q.id, title: `جُهّز عرض تجديد (مسودة) لعقد «${k.title}» — ${k.client.name}`, href: `/requests/quotes/${q.id}` });
  }
  // الشكاوى التي تجاوزت موعد حلها (مرة لكل موعد)
  const cb = new Inbox();
  const late = await db.clientComplaint.findMany({
    where: { status: { not: "RESOLVED" }, dueAt: { lt: today } },
    select: { id: true, number: true, subject: true, dueAt: true, assigneeId: true, severity: true, client: { select: { name: true, accountManagerId: true } } },
  });
  for (const c of late) {
    if (!(await once(`complaint-late:${c.id}:${dateKey(c.dueAt!)}`))) continue;
    cb.add([...(c.assigneeId ? [c.assigneeId] : owners(c.client.accountManagerId)), ...(c.severity === "HIGH" ? managers : [])],
      { key: c.id, title: `الشكوى CP-${String(c.number).padStart(4, "0")} — ${c.client.name}: تجاوزت موعد حلها (${c.subject})`, href: `/clients/complaints/${c.id}` });
  }
  // التقرير الأسبوعي لمدير القسم: صباح كل أحد
  let weekly = 0;
  if (today.getUTCDay() === 0 && (await once(`clients-weekly:${dateKey(today)}`))) {
    const { weeklyReport } = await import("./client-weekly");
    const r = await weeklyReport();
    await notify({
      to: managers, kind: "CLIENT", href: "/clients/weekly", title: "التقرير الأسبوعي لقسم العملاء جاهز",
      body: `عملاء جدد ${r.newClients} · صفقات مكسوبة ${r.dealsWon} · معاملات جديدة ${r.txNew} · شكاوى ${r.compOpened} · معرّضون للفقد ${r.atRisk}`,
    });
    weekly = managers.length ? 1 : 0;
  }

  return (
    weekly +
    (await deliver(rb, "CLIENT", (n) => `جُهّزت ${plural(n, ["مسودة عرض تجديد", "مسودتا عرض تجديد", "مسودات عروض تجديد", "مسودة عرض تجديد"])} لعقود تنتهي قريباً`, "/requests/quotes")) +
    (await deliver(cb, "CLIENT", (n) => `${plural(n, ["شكوى تجاوزت", "شكويان تجاوزتا", "شكاوى تجاوزت", "شكوى تجاوزت"])} موعد حلها`, "/clients/complaints?mine=1")) +
    (await deliver(box, "CLIENT", (n) => `${plural(n, ["تنبيه واحد", "تنبيهان", "تنبيهات", "تنبيهاً"])} لعملائك: مستندات أو سجلات أو رخص أو عقود قارب موعد انتهائها أو تجاوزته`, "/clients/alerts?mine=1")) +
    (await deliver(wb, "CLIENT", (n) => `${plural(n, ["وثيقة عامل", "وثيقتا عمال", "وثائق عمال", "وثيقة عامل"])} لدى عملائك قاربت على الانتهاء أو انتهت`, "/clients/workers?f=30&mine=1")) +
    (await deliver(db2, "CLIENT", (n) => `${plural(n, ["صفقة تحتاج", "صفقتان تحتاجان", "صفقات تحتاج", "صفقة تحتاج"])} إلى متابعتك اليوم`, "/clients/pipeline?mine=1")) +
    (await deliver(ob, "CLIENT", (n) => `${plural(n, ["فرصة بيع جديدة", "فرصتا بيع جديدتان", "فرص بيع جديدة", "فرصة بيع جديدة"])} لدى عملائك`, "/clients/opportunities?mine=1")) +
    (await deliver(fu, "CLIENT", (n) => `لديك ${plural(n, ["متابعة", "متابعتان", "متابعات", "متابعة"])} مع العملاء اليوم`, "/clients/communications")) +
    (await deliver(qb, "CLIENT", (n) => `${plural(n, ["عرض سعر", "عرضا سعر", "عروض أسعار", "عرض سعر"])} تنتهي صلاحيتها دون رد`, "/requests/quotes"))
  );
}

// —————————————————— الموارد البشرية ——————————————————
async function hr(today: Date) {
  const horizon = new Date(today.getTime() + (SOON_DAYS + 1) * DAY_MS);
  const recent = new Date(today.getTime() - 7 * DAY_MS);
  const range = { lt: horizon, gte: recent };
  const current = { status: { not: "TERMINATED" as const } };
  const [emps, docs, hrManagers] = await Promise.all([
    db.employee.findMany({
      where: { ...current, OR: [{ idExpiry: range }, { passportExpiry: range }, { contractEnd: range }] },
      select: { id: true, fullName: true, nationality: true, idExpiry: true, passportExpiry: true, contractEnd: true },
    }),
    db.document.findMany({
      where: { employee: current, expiresAt: { not: null, ...range } },
      select: { id: true, type: true, title: true, expiresAt: true, employee: { select: { id: true, fullName: true } } },
    }),
    sectionUsers("employees", "MANAGE"),
  ]);
  const box = new Inbox();
  const inRange = (d: Date | null): d is Date => !!d && d < horizon && d >= recent;
  for (const e of emps) {
    const isSaudi = (e.nationality ?? "").includes("سعودي");
    const items: [string, Date | null, string][] = [
      ["id", e.idExpiry, isSaudi ? "الهوية الوطنية" : "الإقامة"],
      ["passport", e.passportExpiry, "جواز السفر"],
      ["contract", e.contractEnd, "عقد العمل"],
    ];
    for (const [k, d, label] of items) {
      if (!inRange(d) || !(await once(`hr-${k}:${e.id}:${dateKey(d)}:${stage(d, today)}`))) continue;
      box.add(hrManagers, { key: `${k}:${e.id}`, title: `${label} — ${e.fullName}: ${whenText(d, today)}`, href: `/employees/profiles/${e.id}` });
    }
  }
  for (const d of docs) {
    if (!(await once(`hr-doc:${d.id}:${dateKey(d.expiresAt!)}:${stage(d.expiresAt!, today)}`))) continue;
    box.add(hrManagers, { key: `doc:${d.id}`, title: `${DOC_TYPE_LABELS[d.type]}${d.title ? ` (${d.title})` : ""} — ${d.employee!.fullName}: ${whenText(d.expiresAt!, today)}`, href: `/employees/profiles/${d.employee!.id}` });
  }
  return (
    (await deliver(box, "HR", (n) => `${plural(n, ["تنبيه واحد", "تنبيهان", "تنبيهات", "تنبيهاً"])} للموارد البشرية: إقامات أو هويات أو جوازات أو عقود قارب موعد انتهائها أو تجاوزته`, "/employees/profiles")) +
    (await certificates(today))
  );
}

// الشهادات المهنية والتدريبية: تذكير قبل الانتهاء بالمدد المحددة (افتراضياً 60 و30 و7 أيام) ثم عند الانتهاء
async function certificates(today: Date) {
  const { remindDays } = await getTrainingSettings();
  const max = Math.max(...remindDays);
  const [certs, hrUsers] = await Promise.all([
    db.employeeCertificate.findMany({
      where: { employee: { status: { not: "TERMINATED" } }, expiresAt: { gte: new Date(today.getTime() - 7 * DAY_MS), lt: new Date(today.getTime() + (max + 1) * DAY_MS) } },
      select: { id: true, name: true, expiresAt: true, employee: { select: { id: true, fullName: true, userId: true } } },
    }),
    sectionUsers("employees", "EDIT"),
  ]);
  const mine = new Inbox(), team = new Inbox();
  for (const c of certs) {
    const left = Math.round((c.expiresAt!.getTime() - today.getTime()) / DAY_MS);
    // المرحلة الحالية: «منتهية» أو أقرب مدة تذكير لم يتجاوزها المتبقي (60 ← 30 ← 7)
    const step = left < 0 ? "expired" : [...remindDays].sort((a, b) => a - b).find((d) => left <= d);
    if (step === undefined || !(await once(`cert:${c.id}:${dateKey(c.expiresAt!)}:${step}`))) continue;
    const when = left < 0 ? `انتهت في ${formatDate(c.expiresAt!)}` : left === 0 ? "تنتهي اليوم" : `تنتهي في ${formatDate(c.expiresAt!)}`;
    mine.add([c.employee.userId], { key: c.id, title: `شهادتك «${c.name}»: ${when} — يرجى تجديدها`, href: "/me" });
    team.add(hrUsers.filter((u) => u !== c.employee.userId), { key: c.id, title: `شهادة «${c.name}» — ${c.employee.fullName}: ${when}`, href: `/employees/training/certs/${c.id}` });
  }
  return (
    (await deliver(mine, "HR", (n) => `${plural(n, ["شهادة", "شهادتان", "شهادات", "شهادة"])} من شهاداتك قارب موعد انتهائها`, "/me")) +
    (await deliver(team, "HR", (n) => `${plural(n, ["شهادة", "شهادتان", "شهادات", "شهادة"])} للموظفين قارب موعد انتهائها أو انتهت`, "/employees/training?tab=certs&f=soon"))
  );
}

// —————————————————— الأصول والعُهد ——————————————————
async function assets(today: Date) {
  const horizon = new Date(today.getTime() + (SOON_DAYS + 1) * DAY_MS);
  const [warranty, pending, managers] = await Promise.all([
    db.asset.findMany({ where: { warrantyEnd: { gte: today, lt: horizon }, status: { notIn: ["RETIRED", "LOST"] } }, select: { id: true, name: true, warrantyEnd: true } }),
    db.custody.findMany({
      where: { status: "PENDING", assignedAt: { lt: new Date(Date.now() - 2 * DAY_MS) } },
      select: { id: true, asset: { select: { name: true } }, employee: { select: { userId: true } } },
    }),
    sectionUsers("admin-affairs", "MANAGE"),
  ]);
  const wb = new Inbox(), cb = new Inbox();
  for (const a of warranty) {
    if (await once(`warranty:${a.id}:${dateKey(a.warrantyEnd!)}`))
      wb.add(managers, { key: a.id, title: `ضمان «${a.name}»: موعد الانتهاء ${formatDate(a.warrantyEnd!)}`, href: `/admin-affairs/assets/${a.id}` });
  }
  for (const c of pending) {
    if (c.employee.userId && (await once(`custody-ack:${c.id}`)))
      cb.add([c.employee.userId], { key: c.id, title: `عهدة «${c.asset.name}» بانتظار إقرارك بالاستلام`, href: "/me" });
  }
  return (
    (await deliver(wb, "CUSTODY", (n) => `ضمان ${plural(n, ["أصل", "أصلين", "أصول", "أصلاً"])} ينتهي خلال ${SOON_DAYS} يوماً`, "/admin-affairs/assets?status=warranty")) +
    (await deliver(cb, "CUSTODY", (n) => `${plural(n, ["عهدة", "عهدتان", "عهد", "عهدة"])} بانتظار إقرارك بالاستلام`, "/me"))
  );
}

// —————————————————— العلاقات العامة ——————————————————
async function pr(today: Date) {
  const { agreementNumber } = await import("./pr");
  const [agreements, followups, prManagers] = await Promise.all([
    db.prAgreement.findMany({
      where: { terminatedAt: null, endDate: { gte: new Date(today.getTime() - 7 * DAY_MS), lt: new Date(today.getTime() + 366 * DAY_MS) } },
      select: { id: true, number: true, title: true, endDate: true, noticeDays: true, org: { select: { id: true, name: true, ownerId: true } } },
    }),
    db.prActivity.findMany({
      where: { nextDone: false, nextAction: { not: null }, nextDate: { lte: today } },
      select: { id: true, nextAction: true, nextDate: true, userId: true, org: { select: { id: true, name: true, ownerId: true } } },
    }),
    sectionUsers("pr", "MANAGE"),
  ]);
  const ab = new Inbox(), fb = new Inbox();
  for (const a of agreements) {
    const left = Math.round((a.endDate!.getTime() - today.getTime()) / DAY_MS);
    // مرحلتان: دخول مدة التذكير، ثم الانتهاء — كل منهما مرة واحدة
    const step = left < 0 ? "expired" : left <= a.noticeDays ? "soon" : null;
    if (!step || !(await once(`pr-agr:${a.id}:${dateKey(a.endDate!)}:${step}`))) continue;
    const when = left < 0 ? `انتهت في ${formatDate(a.endDate!)}` : left === 0 ? "تنتهي اليوم" : `تنتهي في ${formatDate(a.endDate!)}`;
    ab.add([a.org.ownerId, ...prManagers], { key: a.id, title: `اتفاقية «${a.title}» مع ${a.org.name} (${agreementNumber(a.number)}): ${when}`, href: `/pr/partnerships/${a.org.id}#agreements` });
  }
  // الإجراءات التالية المستحقة اليوم أو المتأخرة: يومياً حتى تُنفَّذ
  for (const f of followups) {
    const late = f.nextDate! < today ? " (متأخر)" : "";
    fb.add([f.userId, f.org.ownerId], { key: f.id, title: `متابعة مع ${f.org.name}: ${f.nextAction}${late}`, href: `/pr/partnerships/${f.org.id}` });
  }
  // الفعاليات: مهام مستحقة (يومياً)، فعالية غداً (مرة)، فعالية انتهت دون نتائج (مرة)
  const [tasks, events] = await Promise.all([
    db.prEventTask.findMany({
      where: { doneAt: null, assigneeId: { not: null }, dueDate: { lte: today }, event: { status: "PLANNED" } },
      select: { id: true, title: true, dueDate: true, assigneeId: true, event: { select: { id: true, title: true } } },
    }),
    db.prEvent.findMany({
      where: { status: "PLANNED", startAt: { gte: new Date(today.getTime() - 30 * DAY_MS), lt: new Date(today.getTime() + 2 * DAY_MS) } },
      select: { id: true, title: true, startAt: true, endAt: true, ownerId: true, team: { select: { userId: true } } },
    }),
  ]);
  const tb = new Inbox(), eb = new Inbox();
  for (const t of tasks) {
    const late = t.dueDate! < today ? " (متأخرة)" : "";
    tb.add([t.assigneeId], { key: t.id, title: `مهمة «${t.title}» لفعالية «${t.event.title}»${late}`, href: `/pr/events/${t.event.id}` });
  }
  const tomorrow = new Date(today.getTime() + DAY_MS);
  for (const e of events) {
    const local = riyadhToday(e.startAt);
    const ended = (e.endAt ?? new Date(e.startAt.getTime() + 6 * 3600_000)).getTime() < today.getTime();
    if (local.getTime() === tomorrow.getTime() && (await once(`pr-evt:${e.id}:${dateKey(local)}:tomorrow`))) {
      eb.add([e.ownerId, ...e.team.map((m) => m.userId)], { key: e.id, title: `فعالية «${e.title}» غداً — ${formatDateTime(e.startAt)}`, href: `/pr/events/${e.id}` });
    } else if (ended && (await once(`pr-evt:${e.id}:results`))) {
      eb.add([e.ownerId, ...prManagers], { key: e.id, title: `انتهت فعالية «${e.title}»: يرجى تسجيل النتائج والتكلفة الفعلية`, href: `/pr/events/${e.id}` });
    }
  }
  // المحتوى: مواد موعدها اليوم أو تجاوزته (يومياً)، مواد تنتظر الاعتماد أكثر من يومين، مناسبات قريبة بلا محتوى، حملات انتهت دون نتائج
  const ACTIVE = ["IDEA", "DRAFT", "RETURNED", "IN_REVIEW", "APPROVED"] as const;
  const tomorrowStart = new Date(today.getTime() + DAY_MS - 3 * 3600_000);
  const [dueContent, staleReview, occContent, endedCampaigns] = await Promise.all([
    db.prContent.findMany({
      where: { status: { in: [...ACTIVE] }, publishAt: { lt: tomorrowStart } },
      select: { id: true, title: true, status: true, publishAt: true, assigneeId: true, createdById: true },
    }),
    db.prContent.findMany({ where: { status: "IN_REVIEW", updatedAt: { lt: new Date(today.getTime() - 2 * DAY_MS) } }, select: { id: true, title: true, updatedAt: true } }),
    db.prContent.findMany({
      where: { occasion: { not: null }, status: { not: "CANCELLED" }, publishAt: { gte: today, lt: new Date(today.getTime() + 20 * DAY_MS) } },
      select: { occasion: true },
    }),
    db.prCampaign.findMany({ where: { status: { in: ["PLANNED", "ACTIVE"] }, endDate: { lt: today } }, select: { id: true, name: true, ownerId: true } }),
  ]);
  const cb = new Inbox();
  const todayStart = new Date(today.getTime() - 3 * 3600_000);
  for (const c of dueContent) {
    const late = c.publishAt! < todayStart;
    const what = c.status === "APPROVED" ? "معتمدة بانتظار النشر" : c.status === "IN_REVIEW" ? "بانتظار الاعتماد" : "لم تكتمل";
    cb.add([c.assigneeId ?? c.createdById], { key: c.id, title: `مادة «${c.title}» ${late ? "تجاوزت موعد نشرها" : "موعد نشرها اليوم"} — ${what}`, href: `/pr/campaigns/content/${c.id}` });
  }
  for (const c of staleReview) {
    if (await once(`pr-cnt:${c.id}:review:${dateKey(c.updatedAt)}`)) cb.add(prManagers, { key: `r${c.id}`, title: `مادة «${c.title}» تنتظر اعتمادك منذ أكثر من يومين`, href: `/pr/campaigns/content/${c.id}` });
  }
  const { SAUDI_OCCASIONS } = await import("./pr");
  for (const o of SAUDI_OCCASIONS) {
    let at = new Date(Date.UTC(today.getUTCFullYear(), o.m - 1, o.d));
    if (at < today) at = new Date(Date.UTC(today.getUTCFullYear() + 1, o.m - 1, o.d));
    const left = Math.round((at.getTime() - today.getTime()) / DAY_MS);
    if (left > 14 || occContent.some((c) => c.occasion!.includes(o.name))) continue;
    if (await once(`pr-occ:${dateKey(at)}`)) {
      cb.add(prManagers, { key: `o${o.name}`, title: `${o.name} بعد ${left} يوماً (${formatDate(at)}) ولا يوجد محتوى مجدول له`, href: `/pr/campaigns?tab=content&new=1&occasion=${encodeURIComponent(o.name)}&date=${dateKey(at)}T10:00` });
    }
  }
  for (const c of endedCampaigns) {
    if (await once(`pr-cmp:${c.id}:results`)) cb.add([c.ownerId, ...prManagers], { key: `c${c.id}`, title: `انتهت حملة «${c.name}»: يرجى تسجيل نتائجها`, href: `/pr/campaigns/${c.id}` });
  }
  return (
    (await deliver(cb, "PR", (n) => `${plural(n, ["تنبيه", "تنبيهان", "تنبيهات", "تنبيهاً"])} عن المحتوى والحملات`, "/pr/campaigns?tab=content")) +
    (await deliver(tb, "PR", (n) => `${plural(n, ["مهمة فعاليات", "مهمتا فعاليات", "مهام فعاليات", "مهمة فعاليات"])} مستحقة اليوم`, "/pr/events")) +
    (await deliver(eb, "PR", (n) => `${plural(n, ["تنبيه", "تنبيهان", "تنبيهات", "تنبيهاً"])} عن الفعاليات`, "/pr/events")) +
    (await deliver(ab, "PR", (n) => `${plural(n, ["اتفاقية", "اتفاقيتان", "اتفاقيات", "اتفاقية"])} مع الجهات قاربت على الانتهاء أو انتهت`, "/pr/partnerships?tab=agreements&f=ending")) +
    (await deliver(fb, "PR", (n) => `${plural(n, ["إجراء متابعة", "إجراءا متابعة", "إجراءات متابعة", "إجراء متابعة"])} مع الجهات مستحقة اليوم`, "/pr/partnerships?tab=followups"))
  );
}

let running = false;

// يُشغَّل من المؤقت كل بضع دقائق: لا يعمل إلا مرة واحدة يومياً بعد الساعة 8 صباحاً بتوقيت الرياض
export async function runDailyReminders(opts: { force?: boolean; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const today = riyadhToday(now);
  const hour = new Date(now.getTime() + 3 * 3600_000).getUTCHours();
  const key = dateKey(today);
  if (!opts.force && hour < REMINDER_HOUR) return { skipped: "early" as const };
  if (running) return { skipped: "running" as const };
  running = true;
  try {
    if (!opts.force) {
      const last = await baseDb.appMeta.findUnique({ where: { key: LAST_RUN_KEY } });
      if (last?.value === key) return { skipped: "done" as const };
    }
    await baseDb.appMeta.upsert({ where: { key: LAST_RUN_KEY }, update: { value: key }, create: { key: LAST_RUN_KEY, value: key } });
    const result = { transactions: 0, clients: 0, hr: 0, assets: 0, pr: 0 };
    for (const [name, fn] of [["transactions", transactions], ["clients", clients], ["hr", hr], ["assets", assets], ["pr", pr]] as const) {
      try {
        result[name] = await fn(today);
      } catch (e) {
        console.error(`reminders/${name} failed`, e);
      }
    }
    // الحسابات: فواتير متأخرة السداد ومعاملات منجزة لم تُفوتر
    try {
      const { contractDrafts, invoiceAlerts } = await import("./invoice-alerts");
      const { installmentAlerts, promiseAlerts } = await import("./collections");
      const n = (await contractDrafts(today, once)) + (await invoiceAlerts(today, once)) + (await promiseAlerts(today, once)) + (await installmentAlerts(today, once))
        + (await (await import("./budget")).recurringExpenseAlerts(today, once)) + (await (await import("./budget")).budgetAlerts(today, once))
        + (await (await import("./petty-run")).pettyAlerts(today, once)) + (await (await import("./bills-run")).billAlerts(today, once))
        + (await (await import("./cost-centers")).costCenterAlerts(today, once));
      if (n) console.log(`🧾 تنبيهات الفواتير: ${n}`);
      await (await import("./ledger")).syncLedger(); // القيود الآلية تبقى محدَّثة حتى دون فتح صفحاتها
    } catch (e) {
      console.error("invoice alerts failed", e);
    }
    // عروض التجديد الآلية قبل انتهاء الوثائق بـ 30 يوماً (مسودات لصاحب الملف)
    try {
      const n = await (await import("./auto-renewal")).autoRenewalQuotes(today, once);
      if (n) console.log(`🔁 مسودات عروض التجديد: ${n}`);
    } catch (e) {
      console.error("auto renewal quotes failed", e);
    }
    // برنامج الإحالة: مكافآت مستحقة بعد بلوغ مدفوعات العميل المُحال الحد الأدنى
    try {
      const n = await (await import("./referrals-run")).runReferralRewards();
      if (n) console.log(`🎁 مكافآت إحالة مستحقة: ${n}`);
    } catch (e) {
      console.error("referral rewards failed", e);
    }
    // تقييم الأداء 360: مواعيد الدورة الجارية وبنود التطوير المتأخرة
    try {
      const n = await (await import("./perf360-run")).perfAlerts(today, once);
      if (n) console.log(`📋 تذكيرات تقييم الأداء: ${n}`);
    } catch (e) {
      console.error("performance alerts failed", e);
    }
    // التوظيف: المقابلات وتقييماتها والمتقدمون الجدد والوظائف المتأخرة
    try {
      const n = await (await import("./recruit-run")).recruitAlerts(today, once);
      if (n) console.log(`🧑‍💼 تذكيرات التوظيف: ${n}`);
    } catch (e) {
      console.error("recruitment alerts failed", e);
    }
    // التهيئة وإنهاء الخدمة: خطوات حلّ موعدها، ونهاية فترة التجربة دون قرار
    try {
      const n = await (await import("./onboarding-run")).onboardingAlerts(today, once);
      if (n) console.log(`🧭 تذكيرات التهيئة: ${n}`);
    } catch (e) {
      console.error("onboarding alerts failed", e);
    }
    // الورديات: نقص التغطية وطلبات التبديل المعلّقة
    try {
      const n = await (await import("./shift-run")).shiftAlerts(today, once);
      if (n) console.log(`🗓️ تذكيرات الورديات: ${n}`);
    } catch (e) {
      console.error("shift alerts failed", e);
    }
    // أسطول السيارات: الوثائق والصيانة والمخالفات المفتوحة
    try {
      const n = await (await import("./fleet-run")).fleetAlerts(today, once);
      if (n) console.log(`🚗 تذكيرات الأسطول: ${n}`);
    } catch (e) {
      console.error("fleet alerts failed", e);
    }
    // تراخيص الشركة واشتراكاتها: قبل الانتهاء وعنده
    try {
      const n = await (await import("./org-items-run")).orgItemAlerts(today, once);
      if (n) console.log(`📜 تذكيرات التراخيص والاشتراكات: ${n}`);
    } catch (e) {
      console.error("org item alerts failed", e);
    }
    // المستلزمات: حد إعادة الطلب والطلبات المعلّقة
    try {
      const n = await (await import("./office-run")).officeAlerts(today, once);
      if (n) console.log(`📦 تذكيرات المستلزمات: ${n}`);
    } catch (e) {
      console.error("office alerts failed", e);
    }
    // مركز المهام: مستحقة اليوم ومتأخرة
    try {
      const n = await (await import("./task-run")).taskReminders(today, once);
      if (n) console.log(`✅ تذكيرات المهام: ${n}`);
    } catch (e) {
      console.error("task reminders failed", e);
    }
    // صندوق الموافقات: تذكير بما ينتظر القرار أكثر من 48 ساعة
    try {
      const n = await (await import("./approvals-run")).approvalDigest(today, once);
      if (n) console.log(`📥 تذكير الموافقات المتأخرة: ${n}`);
    } catch (e) {
      console.error("approvals digest failed", e);
    }
    // قاعدة المعرفة: المقالات التي حان موعد مراجعتها الدورية
    try {
      const n = await (await import("./kb-run")).kbReviewReminders(today, once);
      if (n) console.log(`📚 تذكير مراجعة مقالات المعرفة: ${n}`);
    } catch (e) {
      console.error("kb review reminders failed", e);
    }
    // توقع الإيرادات: لقطة شهرية لقياس الدقة، وتنبيه إن قلّ التوقع عن المستهدف
    try {
      const n = await (await import("./forecast-run")).forecastDaily(today, once);
      if (n) console.log(`📈 تنبيه توقع الإيرادات: ${n}`);
    } catch (e) {
      console.error("revenue forecast failed", e);
    }
    // سجل المخاطر: المراجعات المستحقة والإجراءات المتأخرة
    try {
      const n = await (await import("./risk-run")).riskAlerts(today, once);
      if (n) console.log(`🛡️ تذكيرات سجل المخاطر: ${n}`);
    } catch (e) {
      console.error("risk alerts failed", e);
    }
    // الإسناد بين الإدارات: المتأخر عن موعده والمعلّق في الوارد دون استلام
    try {
      const n = await (await import("./handoffs")).handoffAlerts(today, once);
      if (n) console.log(`🔀 تنبيهات الإسناد بين الإدارات: ${n}`);
    } catch (e) {
      console.error("handoff alerts failed", e);
    }
    // النسخ الاحتياطي: توقف النسخ اليومي أو فشل الرفع خارج السيرفر أو فشل اختبار الاسترجاع
    try {
      const n = await (await import("./backup-status")).backupAlerts(today, once);
      if (n) console.log("💾 تنبيه النسخ الاحتياطي");
    } catch (e) {
      console.error("backup alerts failed", e);
    }
    // «فاتورة»: إعادة إرسال المستندات المعلّقة وتنبيه الحسابات
    try {
      const { zatcaDaily } = await import("./zatca");
      const n = await zatcaDaily(today, once);
      if (n) console.log(`🧾 فاتورة: ${n}`);
    } catch (e) {
      console.error("zatca daily failed", e);
    }
    // ملخص فوزي الصباحي لكل موظف (أيام العمل)
    try {
      const { morningBriefs } = await import("./fawzi-brief");
      const briefs = await morningBriefs(today, once, key);
      if (briefs) console.log(`☀️ ملخصات فوزي الصباحية: ${briefs}`);
    } catch (e) {
      console.error("fawzi briefs failed", e);
    }
    // التهاني التلقائية (ترحيب، ذكرى الخدمة، عيد الميلاد) ثم نشرها
    try {
      const { autoCongrats, publishDue } = await import("./announcements");
      if (await autoCongrats(now)) await publishDue();
    } catch (e) {
      console.error("autoCongrats failed", e);
    }
    console.log(`⏰ التذكيرات اليومية ${key}:`, JSON.stringify(result));
    return { ran: key, sent: result };
  } finally {
    running = false;
  }
}

// تنبيه معاملات الغائبين: يُفحص في كل نبضة خلال الدوام الصباحي (من 8 إلى 2 ظهراً)، ويُرسل مرة يومياً لكل مدير
export async function runAbsenceAlerts(now = new Date()) {
  const hour = new Date(now.getTime() + 3 * 3600_000).getUTCHours();
  if (hour < 8 || hour >= 14) return 0;
  const { absenceAlerts } = await import("./absence-alerts");
  return absenceAlerts(once);
}
