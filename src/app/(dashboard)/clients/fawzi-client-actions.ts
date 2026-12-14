"use server";

// «اسأل فوزي» في صفحة العميل: ملخص سريع قبل المكالمة أو الزيارة.
// يُرسل للمساعد: أسماء وحالات ومواعيد وأعداد فقط — بلا أرقام هويات أو جوالات أو مبالغ أو أسماء عمال.
import { can, requireSection } from "@/lib/auth";
import { CLIENT_STATUS_LABELS, INTERACTION_TYPE_LABELS } from "@/lib/clients";
import { COMPLAINT_STATUS_LABELS } from "@/lib/client-service-labels";
import { db } from "@/lib/db";
import { clip } from "@/lib/fawzi";
import { type FawziReply, fawziOnce, redactNumbers } from "@/lib/fawzi-run";
import { formatDate } from "@/lib/format";
import { renewalPlan } from "@/lib/renewals";
import { riyadhToday, DAY_MS } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";
import { daysSince } from "@/lib/tx-workflow";

export async function clientBrief(clientId: string): Promise<FawziReply> {
  const user = await requireSection("clients");
  const c = await db.client.findUnique({
    where: { id: String(clientId) },
    select: {
      id: true, name: true, status: true, vip: true, createdAt: true, alertNote: true,
      accountManager: { select: { name: true } },
      companies: { select: { name: true } },
    },
  });
  if (!c) return { error: "العميل غير موجود" };
  const today = riyadhToday();
  const seeTx = can(user, "requests", "VIEW");
  const seeMoney = can(user, "accounts", "VIEW");

  const [txs, closed90, renewals, complaints, talks, overdue, deals] = await Promise.all([
    seeTx ? db.transaction.findMany({
      where: { AND: [visibleTxWhere(user), { confidential: false, company: { clientId: c.id }, stage: { kind: "OPEN" } }] },
      select: { title: true, stageChangedAt: true, dueDate: true, waitingSince: true, waitingReason: true, stage: { select: { name: true } }, company: { select: { name: true } }, govNotes: { where: { resolvedAt: null }, select: { id: true } } },
      orderBy: { createdAt: "asc" }, take: 20,
    }) : [],
    seeTx ? db.transaction.count({ where: { company: { clientId: c.id }, stage: { kind: { not: "OPEN" } }, stageChangedAt: { gte: new Date(Date.now() - 90 * DAY_MS) } } }) : 0,
    renewalPlan({ clientId: c.id, months: 3, pastDays: 15 }),
    db.clientComplaint.findMany({ where: { clientId: c.id, status: { not: "RESOLVED" } }, select: { subject: true, status: true, createdAt: true } }),
    db.interaction.findMany({
      where: { clientId: c.id }, orderBy: { occurredAt: "desc" }, take: 5,
      select: { type: true, occurredAt: true, summary: true, followUpAt: true, followUpDone: true, followUpNote: true },
    }),
    seeMoney ? db.invoice.count({ where: { clientId: c.id, kind: "INVOICE", status: "ISSUED", dueDate: { lt: today }, NOT: { paid: { gte: db.invoice.fields.total } } } }) : null,
    db.deal.findMany({ where: { clientId: c.id, stage: { notIn: ["WON", "LOST"] } }, select: { title: true, stage: true } }),
  ]);

  const L: string[] = [
    `العميل: ${c.name}${c.vip ? " (عميل مميز)" : ""} — الحالة: ${CLIENT_STATUS_LABELS[c.status]} — عميل منذ ${formatDate(c.createdAt)}`,
    c.accountManager ? `مسؤول العميل: ${c.accountManager.name}` : "لا يوجد مسؤول محدد للعميل",
    `المنشآت (${c.companies.length}): ${c.companies.map((x) => x.name).join("، ") || "لا توجد"}`,
  ];
  if (c.alertNote) L.push(`تنبيه مثبّت على العميل: ${redactNumbers(clip(c.alertNote, 300))}`);
  if (seeTx) {
    L.push("", `المعاملات المفتوحة (${txs.length})${closed90 ? ` — وأُنجزت ${closed90} خلال 90 يوماً` : ""}:`);
    for (const t of txs) {
      const late = t.dueDate && t.dueDate < today ? ` — متأخرة عن موعدها (${formatDate(t.dueDate)})` : "";
      const wait = t.waitingSince ? ` — بانتظار العميل منذ ${daysSince(t.waitingSince)} يوم${t.waitingReason ? `: ${t.waitingReason}` : ""}` : "";
      L.push(`• ${t.title} (${t.company.name}) — المرحلة: ${t.stage.name} منذ ${daysSince(t.stageChangedAt)} يوم${late}${wait}${t.govNotes.length ? ` — ملاحظات جهة لم تُعالج: ${t.govNotes.length}` : ""}`);
    }
  }
  const workers = renewals.filter((r) => r.kind === "worker");
  const others = renewals.filter((r) => r.kind !== "worker");
  L.push("", `التجديدات خلال 3 أشهر (${renewals.length}):`);
  for (const r of others.slice(0, 15)) L.push(`• ${r.title} — ${formatDate(r.due)}${r.openTx ? " (فُتحت معاملة)" : " (لم تُفتح معاملة)"}`);
  if (workers.length) L.push(`• وثائق عمال (إقامات / رخص عمل / تأمين): ${workers.length}، فُتحت معاملات لـ ${workers.filter((w) => w.openTx).length} منها`);
  if (complaints.length) {
    L.push("", "شكاوى مفتوحة:");
    for (const x of complaints) L.push(`• ${x.subject} — ${COMPLAINT_STATUS_LABELS[x.status]} منذ ${formatDate(x.createdAt)}`);
  }
  if (talks.length) {
    L.push("", "آخر التواصل:");
    for (const t of talks) {
      const fu = t.followUpAt && !t.followUpDone ? ` — متابعة مطلوبة ${formatDate(t.followUpAt)}${t.followUpNote ? `: ${redactNumbers(clip(t.followUpNote, 150))}` : ""}` : "";
      L.push(`• ${formatDate(t.occurredAt)} — ${INTERACTION_TYPE_LABELS[t.type]}: ${redactNumbers(clip(t.summary, 250))}${fu}`);
    }
  } else L.push("", "لا يوجد تواصل مسجّل مع العميل.");
  if (overdue !== null) L.push("", overdue ? `فواتير متأخرة السداد: ${overdue}` : "لا فواتير متأخرة السداد.");
  if (deals.length) L.push("", `صفقات قائمة: ${deals.map((d) => d.title).join("، ")}`);

  return fawziOnce(user, {
    mode: "client-brief",
    task: "تُعدّ للموظف ملخصاً سريعاً قبل مكالمة العميل أو زيارته.",
    prompt: `<page>\n${L.join("\n")}\n</page>\n\nاكتب ملخصاً يقرؤه الموظف في دقيقة قبل التواصل مع العميل، بهذا الترتيب وبعناوين قصيرة:\nالوضع العام: جملتان.\nما يجب ذكره للعميل: نقاط (تقدّم المعاملات، ما ننتظره منه، التجديدات القريبة).\nما يجب الانتباه له: نقاط (تأخير، شكوى، فواتير متأخرة، متابعة فائتة).\nفرصة: نقطة واحدة إن وُجدت (تجديد لم تُفتح له معاملة مثلاً).\nلا تذكر أرقاماً أو مبالغ غير الموجودة في البيانات، ولا تتجاوز 180 كلمة.`,
    effort: "medium",
    maxTokens: 2000,
  });
}

// «اقرأ لي التقرير»: قراءة التقرير الأسبوعي بالكلام مقارنةً بالأسبوع السابق — أعداد فقط، بلا مبالغ ولا أسماء عملاء
export async function weeklyNarrative(endKey?: string): Promise<FawziReply> {
  const user = await requireSection("clients", "MANAGE");
  const { weeklyReport } = await import("@/lib/client-weekly");
  const { dateKey } = await import("@/lib/time");
  const cur = await weeklyReport(endKey);
  const prev = await weeklyReport(dateKey(new Date(cur.end.getTime() - 7 * DAY_MS)));
  const KEYS: [keyof typeof cur, string][] = [
    ["newClients", "عملاء جدد"], ["newLeads", "عملاء محتملون جدد"], ["dealsNew", "صفقات جديدة"], ["dealsWon", "صفقات مكسوبة"], ["dealsLost", "صفقات خاسرة"],
    ["txNew", "معاملات جديدة"], ["txDone", "معاملات أُنجزت"], ["contacts", "تواصل مسجّل"], ["followLate", "متابعات متأخرة"],
    ["compOpened", "شكاوى جديدة"], ["compResolved", "شكاوى حُلّت"], ["compOpen", "شكاوى مفتوحة"], ["compLate", "شكاوى متأخرة"],
    ["atRisk", "عملاء معرّضون للفقد"], ["watch", "عملاء يحتاجون متابعة"], ["crSoon", "سجلات تجارية تنتهي خلال أسبوعين"], ["contractsSoon", "عقود تنتهي دون تجديد تلقائي خلال أسبوعين"],
  ];
  const L = KEYS.map(([k, label]) => `• ${label}: ${cur[k] as number} (الأسبوع السابق ${prev[k] as number})`);
  L.push("", "مديرو الحسابات (العملاء / تواصل الأسبوع / متابعات متأخرة / معاملات جديدة / صفقات مكسوبة / معرّضون للفقد):");
  for (const m of cur.perManager) L.push(`• ${m.name}: ${m.clients} / ${m.contacts} / ${m.followLate} / ${m.txNew} / ${m.won} / ${m.risk}`);
  return fawziOnce(user, {
    mode: "weekly-report",
    task: "مهمتك قراءة التقرير الأسبوعي لقسم العملاء لمدير المكتب بلغة واضحة مختصرة.",
    prompt: `<page>\nالأسبوع من ${formatDate(cur.start)} إلى ${formatDate(new Date(cur.end.getTime() - DAY_MS))}\n${L.join("\n")}\n</page>\n\nاكتب قراءة للتقرير في ثلاثة أجزاء قصيرة بعناوين: «الصورة العامة» (جملتان عن الأسبوع مقارنة بالسابق)، «ما يستحق الانتباه» (3 إلى 5 نقاط: التغيرات الكبيرة، المؤشرات السلبية، ومن من مديري الحسابات يحتاج دعماً أو يستحق إشادة، مع الأرقام)، «اقتراحات للأسبوع القادم» (2 إلى 4 إجراءات عملية). لا تخترع أرقاماً غير موجودة، وإن كانت الأعداد صغيرة فلا تبالغ في استنتاج اتجاه منها.`,
    effort: "medium",
    maxTokens: 1500,
  });
}

// «اطلب رأي فوزي» في المستشار الذكي: نسب وأيام وأعداد فقط — بلا مبالغ ولا أسماء عملاء أو شركات ولا أرقام هويات
export async function advisorOpinion(clientId: string): Promise<FawziReply> {
  const user = await requireSection("clients");
  const { clientAdvisor } = await import("@/lib/client-advisor");
  const exists = await db.client.findUnique({ where: { id: String(clientId) }, select: { id: true } });
  if (!exists) return { error: "العميل غير موجود" };
  const a = await clientAdvisor(exists.id, user);
  return fawziOnce(user, {
    mode: "advisor",
    task: "أنت مستشار لمكتب خدمات حكومية وتأسيس شركات في السعودية، تقرأ مؤشرات ملف عميل وتقترح أولويات العمل معه.",
    prompt: `<page>\nمؤشرات العميل (بلا أسماء ولا مبالغ):\n${a.facts.map((f) => `• ${f}`).join("\n")}\n\nالتوصيات الآلية الحالية:\n${a.recs.map((r) => `• [${r.level === "high" ? "عاجل" : r.level === "medium" ? "متوسط" : "منخفض"}] ${r.anon ?? r.title}`).join("\n") || "• لا توجد"}\n</page>\n\nاكتب رأيك في ثلاثة أجزاء قصيرة بعناوين: «التقييم» (جملتان عن وضع العميل)، «الأولويات هذا الأسبوع» (3 نقاط مرتبة بإجراء عملي لكل منها)، «فرصة أو خطر» (نقطة واحدة). لا تخترع أرقاماً أو مبالغ غير موجودة، ولا تتجاوز 150 كلمة.`,
    effort: "medium",
    maxTokens: 1500,
  });
}
