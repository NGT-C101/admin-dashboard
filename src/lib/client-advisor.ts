// المستشار الذكي لملف العميل: توصيات بقواعد ثابتة (بلا ذكاء اصطناعي) من المالية والامتثال والرحلة والتواصل.
// يبني أيضاً ملخص أرقام بلا مبالغ ولا أسماء — نسب وأيام وأعداد فقط — لطلب «رأي فوزي».
import "server-only";
import { type CurrentUser, can } from "@/lib/auth";
import { clientFinance } from "@/lib/client-finance";
import { companyHealth } from "@/lib/company-health";
import { db } from "@/lib/db";
import { effectiveStage, journeySummary } from "@/lib/journey";
import { riyadhToday } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";

export type Rec = { level: "high" | "medium" | "low"; title: string; detail: string; href?: string; action?: string; /** نص بلا أسماء لملخص فوزي */ anon?: string };
const DAY = 86400000;
const days = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY);

export async function clientAdvisor(clientId: string, user: CurrentUser) {
  const today = riyadhToday();
  const base = `/clients/directory/${clientId}`;
  const seeMoney = can(user, "accounts");
  const seeTx = can(user, "requests");
  const [companies, lastTalk, complaints, contracts, waiting] = await Promise.all([
    db.company.findMany({
      where: { clientId }, orderBy: { createdAt: "asc" },
      select: {
        id: true, name: true, crExpiry: true, crNumber: true, compliance: true,
        workers: { where: { status: { in: ["ACTIVE", "VACATION"] } }, select: { iqamaExpiry: true, workPermitExpiry: true, insuranceExpiry: true } },
        journey: { select: { status: true, doneAt: true, dueAt: true, transaction: { select: { stageChangedAt: true, stage: { select: { kind: true } } } } } },
      },
    }),
    db.interaction.findFirst({ where: { clientId }, orderBy: { occurredAt: "desc" }, select: { occurredAt: true } }),
    db.clientComplaint.count({ where: { clientId, status: { not: "RESOLVED" } } }),
    db.contract.findMany({ where: { clientId, cancelledAt: null, autoRenew: false, endDate: { gte: today, lte: new Date(today.getTime() + 60 * DAY) } }, select: { endDate: true } }),
    seeTx ? db.transaction.findMany({ where: { AND: [visibleTxWhere(user), { company: { clientId }, stage: { kind: "OPEN" }, waitingSince: { not: null } }] }, select: { waitingSince: true } }) : [],
  ]);
  const fin = seeMoney ? await clientFinance(clientId, today) : null;

  const recs: Rec[] = [];
  const facts: string[] = [];

  // المالية
  if (fin) {
    if (fin.overdueCount) recs.push({ level: fin.oldestOverdueDays > 60 ? "high" : "medium", title: `${fin.overdueCount} ${fin.overdueCount === 1 ? "فاتورة متأخرة" : "فواتير متأخرة"} السداد`, detail: `أقدمها متأخرة منذ ${fin.oldestOverdueDays} يوماً. أرسل تذكيراً أو اتفق على خطة أقساط.`, href: "/accounts/collections", action: "متابعة التحصيل" });
    if (fin.collectionPct != null && fin.collectionPct < 70 && fin.invoiced > 0) recs.push({ level: "medium", title: `نسبة التحصيل ${fin.collectionPct}%`, detail: "أقل من 70% من المفوتر. راجع كشف الحساب مع العميل.", href: `/accounts/statements/${clientId}`, action: "كشف الحساب" });
    if (fin.cost > fin.collected && fin.collected > 0) recs.push({ level: "medium", title: "تكلفة التنفيذ تتجاوز المحصّل", detail: "راجع أسعار الخدمات لهذا العميل أو استرد الرسوم الحكومية المدفوعة عنه.", href: "/accounts/gov-fees", action: "الرسوم الحكومية" });
    facts.push(fin.invoiced > 0 ? `نسبة التحصيل من المفوتر: ${fin.collectionPct}%` : "لا فواتير صادرة بعد");
    facts.push(`فواتير متأخرة: ${fin.overdueCount}${fin.overdueCount ? ` (أقدمها منذ ${fin.oldestOverdueDays} يوماً)` : ""}`);
    if (fin.collected > 0) facts.push(`تكلفة التنفيذ نسبةً إلى المحصّل: ${Math.round((fin.cost / fin.collected) * 100)}%`);
  }

  // الامتثال والرحلة لكل شركة (تُسمّى «المنشأة 1، 2…» في ملخص فوزي)
  companies.forEach((co, idx) => {
    const tag = `المنشأة ${idx + 1}`;
    const h = companyHealth(co, co.compliance, co.workers, today);
    const q = `?tab=health&co=${co.id}`;
    if (h.violations) recs.push({ level: "high", title: `${co.name}: ${h.violations} ${h.violations === 1 ? "بند منتهٍ" : "بنود منتهية"}`, anon: `${tag}: ${h.violations} ${h.violations === 1 ? "بند منتهٍ" : "بنود منتهية"}`, detail: "التزامات أو وثائق عمالة منتهية قد تُعرّض المنشأة لمخالفة. افتح معاملات التجديد.", href: base + q, action: "صحة المنشأة" });
    else if (h.high) recs.push({ level: "medium", title: `${co.name}: ${h.high} ${h.high === 1 ? "بند ينتهي" : "بنود تنتهي"} خلال 30 يوماً`, anon: `${tag}: ${h.high} ${h.high === 1 ? "بند ينتهي" : "بنود تنتهي"} خلال 30 يوماً`, detail: "ابدأ التجديد الآن قبل الانتهاء.", href: base + q, action: "صحة المنشأة" });
    const missing = h.items.filter((i) => i.state === "missing").length;
    if (missing >= 3) recs.push({ level: "low", title: `${co.name}: ${missing} التزامات غير مسجّلة`, anon: `${tag}: ${missing} التزامات غير مسجّلة`, detail: "سجّلها ليكون مؤشر الامتثال دقيقاً ولتصلك تنبيهات انتهائها.", href: `/clients/companies/${co.id}?tab=compliance`, action: "الالتزامات" });
    facts.push(`المنشأة ${idx + 1}: مؤشر الامتثال ${h.score ?? "—"}%، بنود عاجلة ${h.high}، منتهية ${h.violations}، غير مسجّلة ${missing}`);

    if (co.journey.length) {
      const st = co.journey.map((s) => ({ s, e: effectiveStage(s) }));
      const sum = journeySummary(st.map((x) => x.e.status));
      const late = st.filter((x) => x.s.dueAt && x.s.dueAt < today && x.e.status !== "DONE" && x.e.status !== "SKIPPED").length;
      if (late) recs.push({ level: "medium", title: `${co.name}: ${late} ${late === 1 ? "مرحلة متأخرة" : "مراحل متأخرة"} في رحلة المستثمر`, anon: `${tag}: ${late} ${late === 1 ? "مرحلة متأخرة" : "مراحل متأخرة"} في رحلة المستثمر`, detail: "حدّث المواعيد أو اربط المراحل بمعاملاتها.", href: `${base}?tab=journey&co=${co.id}`, action: "رحلة المستثمر" });
      facts.push(`المنشأة ${idx + 1}: إنجاز رحلة المستثمر ${sum.pct}%، مراحل متأخرة ${late}`);
    }
  });

  // التواصل والخدمة
  const since = lastTalk ? Math.max(0, days(lastTalk.occurredAt, today)) : null;
  if (since == null || since > 45) recs.push({ level: since == null ? "medium" : "low", title: since == null ? "لا يوجد تواصل مسجّل مع العميل" : `آخر تواصل منذ ${since} يوماً`, detail: "اتصل بالعميل لتحديث احتياجاته، واستعن بـ«ملخص فوزي» قبل المكالمة.", href: `${base}?tab=communications`, action: "تسجيل تواصل" });
  facts.push(since == null ? "لا تواصل مسجّل" : `أيام منذ آخر تواصل: ${since}`);
  if (complaints) recs.push({ level: "high", title: `${complaints} ${complaints === 1 ? "شكوى مفتوحة" : "شكاوى مفتوحة"}`, detail: "أغلق الشكوى قبل عرض أي خدمة جديدة.", href: `${base}?tab=complaints`, action: "الشكاوى" });
  facts.push(`شكاوى مفتوحة: ${complaints}`);
  if (contracts.length) {
    const d = Math.min(...contracts.map((c) => days(today, c.endDate!)));
    recs.push({ level: d <= 21 ? "high" : "medium", title: `عقد ينتهي خلال ${d} يوماً دون تجديد تلقائي`, detail: "أرسل عرض التجديد الآن.", href: `${base}?tab=renewals`, action: "خطة التجديدات" });
    facts.push(`أقرب عقد ينتهي بعد ${d} يوماً دون تجديد تلقائي`);
  }
  if (waiting.length) {
    const d = Math.max(...waiting.map((w) => days(w.waitingSince!, today)));
    recs.push({ level: d > 14 ? "medium" : "low", title: `${waiting.length} ${waiting.length === 1 ? "معاملة بانتظار العميل" : "معاملات بانتظار العميل"}`, detail: `أطولها منذ ${d} يوماً. أرسل له تذكيراً بما ينقص.`, href: "/requests/followups", action: "متابعة المنتظرين" });
    facts.push(`معاملات بانتظار العميل: ${waiting.length} (أطولها ${d} يوماً)`);
  }

  const order = { high: 0, medium: 1, low: 2 };
  recs.sort((a, b) => order[a.level] - order[b.level]);
  return { recs, facts, companies: companies.length };
}
