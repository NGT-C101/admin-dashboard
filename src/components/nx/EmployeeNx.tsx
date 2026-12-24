import { YearHeatmap } from "@/components/vis/Charts2";
import { yearDoneActivity } from "@/lib/activity";
// ملف الموظف بالتصميم الجديد (بترولي/ذهبي/مرجاني) — كل الأرقام من المنصة، وكل بطاقة حسب الصلاحية
import Link from "next/link";
import { ArrowLeft, Bell, CalendarDays, Clock, CreditCard, IdCard, Lock, MessageCircle, Printer, Target, TrendingUp, Unlock } from "lucide-react";
import type { Employee } from "@prisma/client";
import PhotoUploader from "@/components/PhotoUploader";
import ActivityLog, { type ActivityItem } from "@/components/nx/ActivityLog";
import { Bars, Dots, Funnel, Ring, Spark } from "@/components/nx/Charts";
import { removeEmployeePhoto } from "@/app/(dashboard)/employees/hr-actions";
import { outstandingFor, advanceNumber } from "@/lib/advances";
import { attendanceData, commitmentRate, monthSummary } from "@/lib/attendance";
import { daysText, whatsappLink } from "@/lib/clients";
import { db } from "@/lib/db";
import { formatDate, formatSAR } from "@/lib/format";
import { monthActuals, planPct } from "@/lib/goals";
import { EMPLOYEE_STATUS_LABELS, initials, serviceText, totalWage } from "@/lib/hr";
import type { HrAlert } from "@/lib/hr-alerts";
import { HR_TYPE_LABELS } from "@/lib/hr-requests";
import { LEAVE_TYPE_LABELS } from "@/lib/leave";
import { annualBalance } from "@/lib/leave";
import { computeMetrics, periodLabel } from "@/lib/performance";
import { DAY_MS, GREGORIAN_MONTHS, currentMonthKey, monthBounds, monthLabel, riyadhToday } from "@/lib/time";
import { photoUrl } from "@/components/EmployeeAvatar";

const empNo = (n: number) => `EMP-${String(n).padStart(4, "0")}`;
const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const shortDate = (d: Date) => `${d.getUTCDate()} ${GREGORIAN_MONTHS[d.getUTCMonth()]}`;
const addMonths = (m: string, k: number) => { const [y, mm] = m.split("-").map(Number); const d = new Date(Date.UTC(y, mm - 1 + k, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };

// أقرب تاريخ قادم لنفس اليوم والشهر (عيد ميلاد / ذكرى التحاق)
function nextYearly(d: Date, today: Date) {
  let x = new Date(Date.UTC(today.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  if (x < today) x = new Date(Date.UTC(today.getUTCFullYear() + 1, d.getUTCMonth(), d.getUTCDate()));
  return x;
}

type E = Employee & {
  manager: { id: string; fullName: string } | null;
  position: { title: string } | null;
  user: { active: boolean } | null;
};

export default async function EmployeeNx({ e, canEdit, canManage, alerts, base }: { e: E; canEdit: boolean; canManage: boolean; alerts: HrAlert[]; base: string }) {
  const today = riyadhToday();
  const yearStart = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
  const month = currentMonthKey();
  const photo = photoUrl(e);
  const wa = whatsappLink(e.phone);

  const [openLeaves, openHr, openAdv, balance, commitment, reviews, slips, advances, txAssigned, txAccepted, metricsYear, tasks] = await Promise.all([
    db.leaveRequest.count({ where: { employeeId: e.id, status: "PENDING" } }),
    db.hrRequest.count({ where: { employeeId: e.id, status: { in: ["PENDING", "IN_PROGRESS"] } } }),
    db.salaryAdvance.count({ where: { employeeId: e.id, status: { in: ["PENDING_MANAGER", "PENDING_HR"] } } }),
    canEdit ? annualBalance(e) : null,
    canEdit ? (async () => {
      const { start, end } = monthBounds(month);
      const last = new Date(Math.min(end.getTime() - DAY_MS, today.getTime()));
      return commitmentRate(monthSummary(e, start, last, await attendanceData([e.id], start, last)));
    })() : null,
    canEdit ? db.performanceReview.findMany({ where: { employeeId: e.id, status: { not: "DRAFT" } }, orderBy: { periodEnd: "desc" }, take: 4, select: { overall: true, period: true } }) : [],
    canManage ? db.payslip.findMany({ where: { employeeId: e.id, run: { status: { not: "DRAFT" } } }, orderBy: { run: { month: "desc" } }, take: 12, select: { net: true, run: { select: { month: true } } } }) : [],
    canManage ? outstandingFor(e.id) : null,
    canEdit && e.userId ? db.transaction.count({ where: { assigneeId: e.userId, createdAt: { gte: yearStart } } }) : 0,
    canEdit && e.userId ? db.transaction.count({ where: { assigneeId: e.userId, createdAt: { gte: yearStart }, acceptedAt: { not: null } } }) : 0,
    canEdit && e.userId ? computeMetrics(e, yearStart, today) : null,
    canEdit ? db.employeeTask.findMany({ where: { employeeId: e.id, done: false }, orderBy: [{ kind: "asc" }, { order: "asc" }], take: 3, select: { title: true, kind: true } }) : [],
  ]);
  const openCount = openLeaves + openHr + openAdv;
  const activityYear = canEdit && e.userId ? await yearDoneActivity({ assigneeId: e.userId }) : null;

  // إنجاز الأهداف: آخر 4 أشهر فيها خطة مرسلة
  const goalSeries: { month: string; pct: number }[] = [];
  if (canEdit) {
    const plans = await db.goalPlan.findMany({ where: { employeeId: e.id, status: { not: "DRAFT" }, month: { gte: addMonths(month, -5), lte: month } }, include: { goals: true }, orderBy: { month: "asc" } });
    for (const p of plans) if (p.goals.length) goalSeries.push({ month: p.month, pct: Math.round((planPct(p.goals, await monthActuals(e, p.month)) ?? 0) * 100) });
  }
  const goalNow = goalSeries.at(-1);
  const goalPrev = goalSeries.at(-2);

  // سجل النشاط (للموارد البشرية): إجازات، طلبات، سلف، مخالفات، تدريب، عهد
  const activity: ActivityItem[] = [];
  if (canEdit) {
    const [leaves, hrs, advs, vios, trainings, custody] = await Promise.all([
      db.leaveRequest.findMany({ where: { employeeId: e.id }, orderBy: { createdAt: "desc" }, take: 12, select: { id: true, kind: true, type: true, days: true, status: true, startDate: true, createdAt: true } }),
      db.hrRequest.findMany({ where: { employeeId: e.id }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, type: true, status: true, createdAt: true } }),
      canManage ? db.salaryAdvance.findMany({ where: { employeeId: e.id }, orderBy: { createdAt: "desc" }, take: 6, select: { id: true, number: true, amount: true, status: true, createdAt: true } }) : [],
      db.violation.findMany({ where: { employeeId: e.id, status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, status: true, createdAt: true, penaltyText: true, type: { select: { name: true } } } }),
      db.trainingEnrollment.findMany({ where: { employeeId: e.id, course: { status: { not: "CANCELLED" } } }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, status: true, createdAt: true, course: { select: { id: true, title: true } } } }),
      db.custody.findMany({ where: { employeeId: e.id }, orderBy: { assignedAt: "desc" }, take: 6, select: { id: true, status: true, assignedAt: true, asset: { select: { id: true, name: true } } } }),
    ]);
    const tone = (s: string): ActivityItem["tone"] => (/APPROVED|COMPLETED|ACTIVE|SETTLED|ACKNOWLEDGED/.test(s) ? "ok" : /REJECTED|DECIDED/.test(s) ? "bad" : /PENDING|IN_PROGRESS|ENROLLED|REPLIED/.test(s) ? "gold" : "muted");
    const st: Record<string, string> = { PENDING: "بانتظار القرار", APPROVED: "معتمدة", REJECTED: "مرفوضة", CANCELLED: "ملغاة", IN_PROGRESS: "قيد التنفيذ", COMPLETED: "مكتمل", PENDING_MANAGER: "بانتظار المدير", PENDING_HR: "بانتظار الموارد البشرية", ACTIVE: "جارٍ السداد", SETTLED: "مسددة", PENDING_REPLY: "بانتظار الإفادة", REPLIED: "تمت الإفادة", DECIDED: "صدر القرار", DISMISSED: "حُفظت", ENROLLED: "مسجّل", ABSENT: "لم يُتمّ", WITHDRAWN: "انسحب", RETURNED: "أُعيدت" };
    for (const l of leaves) activity.push({ id: `l${l.id}`, kind: "الإجازات", title: l.kind === "LEAVE" ? `${l.type ? LEAVE_TYPE_LABELS[l.type] : "إجازة"} — ${daysText(l.days)}` : `استئذان ${formatDate(l.startDate)}`, sub: st[l.status], date: l.createdAt.toISOString(), dateText: shortDate(l.createdAt), href: `${base}?tab=leave`, tone: tone(l.status) });
    for (const h of hrs) activity.push({ id: `h${h.id}`, kind: "الطلبات", title: HR_TYPE_LABELS[h.type], sub: st[h.status], date: h.createdAt.toISOString(), dateText: shortDate(h.createdAt), href: `/employees/requests/${h.id}`, tone: tone(h.status) });
    for (const a of advs) activity.push({ id: `a${a.id}`, kind: "السلف", title: `سلفة ${advanceNumber(a.number)} — ${formatSAR(a.amount)}`, sub: st[a.status], date: a.createdAt.toISOString(), dateText: shortDate(a.createdAt), href: `/employees/advances/${a.id}`, tone: tone(a.status) });
    for (const v of vios) activity.push({ id: `v${v.id}`, kind: "المخالفات", title: v.type.name, sub: v.penaltyText ?? st[v.status], date: v.createdAt.toISOString(), dateText: shortDate(v.createdAt), href: `/employees/discipline/${v.id}`, tone: tone(v.status) });
    for (const t of trainings) activity.push({ id: `t${t.id}`, kind: "التدريب", title: t.course.title, sub: st[t.status], date: t.createdAt.toISOString(), dateText: shortDate(t.createdAt), href: `/employees/training/${t.course.id}`, tone: tone(t.status) });
    for (const c of custody) activity.push({ id: `c${c.id}`, kind: "العُهد", title: c.asset.name, sub: st[c.status] ?? undefined, date: c.assignedAt.toISOString(), dateText: shortDate(c.assignedAt), href: `/admin-affairs/assets/${c.asset.id}`, tone: tone(c.status) });
    activity.sort((a, b) => b.date.localeCompare(a.date));
  }
  const kinds = [...new Set(activity.map((a) => a.kind))];

  // مناسبات
  const occasions: { date: Date; label: string }[] = [];
  if (e.status !== "TERMINATED") {
    const ann = nextYearly(e.hireDate, today);
    const years = ann.getUTCFullYear() - e.hireDate.getUTCFullYear();
    if (years >= 1) occasions.push({ date: ann, label: `ذكرى الخدمة (${years === 1 ? "سنة" : years === 2 ? "سنتان" : `${years} ${years <= 10 ? "سنوات" : "سنة"}`})` });
    if (e.birthDate) occasions.push({ date: nextYearly(e.birthDate, today), label: "عيد الميلاد" });
    occasions.sort((a, b) => a.date.getTime() - b.date.getTime());
  }

  const slipSeries = [...slips].reverse().map((s) => Number(s.net));
  const net12 = slipSeries.reduce((a, b) => a + b, 0);
  const lastSlip = slips[0];
  const perfBars = [...reviews].reverse();
  const perfColors = ["linear-gradient(180deg,#e7cf95,#c9a45c)", "var(--nx-teal-2)", "var(--nx-coral)", "linear-gradient(180deg,#e7cf95,#c9a45c)"];
  const alert = alerts[0];
  const showStats = canEdit;

  return (
    <div className="nx nx-frame space-y-3">
      {/* الترويسة */}
      <header className="nx-hero grid items-center gap-5 sm:grid-cols-[auto_1fr_auto]">
        <div className="relative mx-auto sm:mx-0">
          <div className="relative aspect-[4/5] w-36 overflow-hidden rounded-[18px] border border-white/15 bg-gradient-to-b from-[#3b6763] to-[#183533]">
            {photo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={photo} alt={e.fullName} className="size-full object-cover" />
              : <span className="grid size-full place-items-center text-5xl font-bold text-[var(--id-gold-hi)]" style={{ fontFamily: "var(--font-display)" }} aria-hidden="true">{initials(e.fullName)}</span>}
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pb-2 pt-6 text-center text-xs leading-snug">
              <b className="block text-[13px]">{e.fullName.split(" ").slice(0, 2).join(" ")}</b><span dir="ltr" className="nx-num">{empNo(e.number)}</span>
            </span>
          </div>
          {canEdit && (
            <div className="mt-2 flex justify-center gap-1">
              <PhotoUploader employeeId={e.id} hasPhoto={!!photo} />
              {photo && <form action={removeEmployeePhoto}><input type="hidden" name="id" value={e.id} /><button className="rounded-lg bg-white/90 px-2 py-1 text-xs text-rose-600 shadow hover:bg-white" aria-label="حذف الصورة">حذف</button></form>}
            </div>
          )}
        </div>
        <div className="relative z-10 min-w-0 space-y-1.5 text-center sm:text-right">
          <span className="text-[13px] font-medium text-[var(--id-gold-hi)]">ملف الموظف · {EMPLOYEE_STATUS_LABELS[e.status]}{e.position ? ` · ${e.position.title}` : ""}</span>
          <h1 className="!text-white text-[clamp(22px,3vw,32px)] font-semibold leading-tight" style={{ fontFamily: "var(--font-display)" }}>{e.fullName}</h1>
          {e.fullNameEn && <p className="text-sm text-[#b9cbc8]" dir="ltr">{e.fullNameEn}</p>}
          <p className="text-[13px] text-[#b9cbc8]">
            {e.jobTitle}{e.orgDepartment ? ` — ${e.orgDepartment}` : ""}
            {e.manager && <> · المدير المباشر: <Link href={`/employees/profiles/${e.manager.id}`} className="text-[var(--id-gold-hi)] hover:underline">{e.manager.fullName}</Link></>}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1.5 sm:justify-start">
            <span className="grid size-16 place-items-center rounded-full border-[1.5px] border-white/35 text-[22px]" style={{ fontFamily: "var(--font-display)" }}>{today.getUTCDate()}</span>
            <span className="text-[13px] leading-snug text-[#cfdcda]">{WEEKDAYS[today.getUTCDay()]}<br />{GREGORIAN_MONTHS[today.getUTCMonth()]} {today.getUTCFullYear()}</span>
            {canEdit && (
              <Link href={`${base}?tab=hr`} className="nx-pill-gold">طلباته المفتوحة ({openCount}) <ArrowLeft size={16} /></Link>
            )}
            {canEdit && <Link href={`${base}?tab=leave`} className="nx-hero-btn" aria-label="الإجازات والحضور" title="الإجازات والحضور"><CalendarDays size={18} />{openLeaves > 0 && <span className="absolute left-2 top-1.5 size-2 rounded-full bg-[#dd7357]" />}</Link>}
          </div>
        </div>
        <div className="relative z-10 flex justify-center gap-2 sm:flex-col sm:self-start">
          {alerts.length > 0 && <a href="#nx-alert" className="nx-hero-btn" aria-label={`${alerts.length} تنبيه`} title="تنبيهات"><Bell size={18} /><span className="absolute left-2 top-1.5 size-2 rounded-full bg-[#dd7357]" /></a>}
          {wa && <a href={wa} target="_blank" rel="noopener" className="nx-hero-btn" aria-label="واتساب" title="واتساب"><MessageCircle size={18} /></a>}
          {canEdit && <Link href={`${base}/card`} className="nx-hero-btn" aria-label="بطاقة الموظف" title="بطاقة الموظف"><IdCard size={18} /></Link>}
        </div>
      </header>

      {activityYear && (
        <div className="nx-card !p-4">
          <b className="mb-2 block text-sm" style={{ fontFamily: "var(--font-display)" }}>نشاط الإنجاز خلال السنة</b>
          <YearHeatmap counts={activityYear} end={today} unit="معاملة أنجزها" />
        </div>
      )}

      <div className="nx-grid">
        {/* البطاقة المعدنية + الراتب */}
        <div className="nx-card s-4 overflow-hidden !p-0">
          <div className="nx-tint p-4">
            <div className="nx-metal">
              <div className="flex items-center justify-between gap-2"><b style={{ fontFamily: "var(--font-display)" }}>بطاقة الموظف</b><span className="rounded-full border border-black/20 px-2.5 py-0.5 text-[11px]">{EMPLOYEE_STATUS_LABELS[e.status]}</span></div>
              <span className="text-[11px] opacity-75">{e.jobTitle}{e.orgDepartment ? ` · ${e.orgDepartment}` : ""}</span>
              <span className="text-[15px] tracking-[0.08em]" dir="ltr" style={{ fontFamily: "var(--font-display)", textAlign: "right" }}>EMP · {String(e.number).padStart(4, "0")}</span>
              {canEdit && <div className="mt-1 flex flex-wrap gap-2"><Link href={`${base}/card`} className="nx-metal-btn gold"><Printer size={13} /> طباعة البطاقة</Link>{wa && <a href={wa} target="_blank" rel="noopener" className="nx-metal-btn">واتساب</a>}</div>}
            </div>
          </div>
          <div className="p-4">
            {canManage ? (
              <>
                <div className="flex items-center justify-between gap-2"><span className="nx-label">إجمالي الراتب الشهري</span>{lastSlip && <Link href={`${base}?tab=salary`} className="nx-link">قسيمة {monthLabel(lastSlip.run.month)}</Link>}</div>
                <div className="nx-big">{totalWage(e) ? formatSAR(totalWage(e)) : "—"}</div>
              </>
            ) : (
              <>
                <span className="nx-label">تاريخ الالتحاق · مدة الخدمة</span>
                <div className="nx-big text-xl">{formatDate(e.hireDate)}</div>
                <span className="text-xs nx-muted">{serviceText(e.hireDate, e.terminationDate ?? undefined)}</span>
              </>
            )}
          </div>
        </div>

        {/* الراتب المصروف + السلف */}
        {canManage ? (
          <div className="nx-card s-4 overflow-hidden !p-0">
            <div className="nx-tint p-4">
              <div className="flex items-center justify-between"><span className="nx-ico"><TrendingUp size={15} /></span><span className="nx-chip">آخر {slips.length || 12} {slips.length > 2 && slips.length <= 10 ? "أشهر" : "شهراً"}</span></div>
              <div className="mt-2 flex items-end justify-between gap-2">
                <div><span className="nx-label">صافي الرواتب المصروفة</span><div className="nx-big">{slips.length ? Math.round(net12).toLocaleString("en-US") : "—"}</div></div>
                <Spark values={slipSeries} label="صافي الراتب شهرياً" />
              </div>
            </div>
            <div className="p-4">
              <div className="flex items-center justify-between"><span className="nx-ico"><CreditCard size={15} /></span><span className="nx-chip">السلف</span></div>
              <div className="mt-2 flex items-end justify-between gap-2">
                <div><span className="nx-label">{advances?.list.length ? `المتبقي من ${advances.list.map((a) => advanceNumber(a.number)).join("، ")}` : "لا توجد سلفة جارية"}</span><div className="nx-big text-[22px]">{advances?.total ? formatSAR(advances.total) : "—"}</div></div>
                <Link href={`${base}?tab=salary`} className="nx-link">التفاصيل</Link>
              </div>
            </div>
          </div>
        ) : (
          <div className="nx-card s-4">
            <span className="nx-title">مدة الخدمة</span>
            <div className="nx-big mt-1">{serviceText(e.hireDate, e.terminationDate ?? undefined)}</div>
            <span className="nx-label">منذ {formatDate(e.hireDate)}</span>
          </div>
        )}

        {/* حساب الدخول + الالتزام */}
        <div className="s-2 grid gap-3">
          <div className="nx-card grid place-items-center text-center">
            <div className="grid size-[110px] place-items-center rounded-full border-[6px] border-[var(--nx-teal-soft)] text-xs nx-muted">
              <div>
                {e.user?.active ? <Lock size={22} className="mx-auto mb-1 text-[var(--nx-ok)]" /> : <Unlock size={22} className="mx-auto mb-1 text-[var(--nx-faint)]" />}
                حساب الدخول<br /><b className="text-[var(--nx-fg)]">{e.user ? (e.user.active ? "مفعّل" : "موقوف") : "لا يوجد"}</b>
              </div>
            </div>
          </div>
          {showStats && (
            <div className="nx-card grid place-items-center">
              <Ring pct={commitment}><div><b className="block text-[22px] font-semibold text-[var(--nx-fg)]" style={{ fontFamily: "var(--font-display)" }}>{commitment === null ? "—" : `${commitment}%`}</b>الالتزام<br />بالحضور</div></Ring>
            </div>
          )}
        </div>

        {/* رصيد الإجازة */}
        {showStats && balance && (
          <div className="nx-card s-2">
            <span className="nx-ico"><Clock size={15} /></span>
            <div className="nx-big mt-2">{daysText(balance.remaining)}</div>
            <span className="nx-label">رصيد الإجازة السنوية · استُهلك {balance.used} من {balance.total}</span>
            <Dots total={Math.ceil(balance.total)} used={Math.round(balance.used)} />
          </div>
        )}

        {/* تقييم الأداء */}
        {showStats && (
          <div className="nx-card s-4">
            <span className="nx-title">تقييم الأداء</span>
            <span className="nx-label block">آخر الفترات · من 5</span>
            {perfBars.length ? (
              <>
                <div className="mt-2"><Bars items={perfBars.map((r, i) => ({ label: r.period.replace(/^(\d{4})-Q(\d)$/, "ربع $2 · $1").replace(/^(\d{4})-H(\d)$/, "نصف $2 · $1"), value: r.overall, display: r.overall.toFixed(1), color: perfColors[i % 4] }))} max={5} height={86} /></div>
                <div className="mt-2 flex items-center justify-between"><span className="nx-label">آخر تقييم: {periodLabel(reviews[0].period)}</span><span className={`nx-chip ${reviews[1] ? (reviews[0].overall >= reviews[1].overall ? "up" : "down") : ""}`}>{reviews[0].overall.toFixed(1)} {reviews[1] ? (reviews[0].overall >= reviews[1].overall ? "▲" : "▼") : ""}</span></div>
              </>
            ) : <p className="py-8 text-center text-sm text-[var(--nx-faint)]">لا توجد تقييمات معتمدة بعد</p>}
          </div>
        )}

        {/* المعاملات */}
        {showStats && (
          <div className="nx-card s-4">
            <span className="nx-title">المعاملات {today.getUTCFullYear()}</span>
            <span className="nx-label block">من الإسناد حتى الإنجاز في الموعد</span>
            {e.userId && txAssigned + (metricsYear?.completed ?? 0) > 0 ? (
              <div className="mt-2"><Funnel steps={[{ label: "مسندة", value: txAssigned }, { label: "مستلمة", value: txAccepted }, { label: "منجزة", value: metricsYear?.completed ?? 0 }, { label: "في الموعد", value: metricsYear?.onTime ?? 0 }]} size={220} /></div>
            ) : <p className="py-8 text-center text-sm text-[var(--nx-faint)]">{e.userId ? "لا توجد معاملات مسندة إليه هذا العام" : "تظهر المعاملات بعد إنشاء حساب دخول للموظف"}</p>}
          </div>
        )}

        {/* الأهداف + المناسبات */}
        <div className={`${showStats ? "s-4" : "s-4"} grid gap-3`}>
          {showStats && (
            <div className="nx-card">
              <div className="flex items-center justify-between"><span className="nx-ico"><Target size={15} /></span>{goalNow && goalPrev && <span className={`nx-chip ${goalNow.pct >= goalPrev.pct ? "up" : "down"}`}>{goalNow.pct >= goalPrev.pct ? "▲" : "▼"} {Math.abs(goalNow.pct - goalPrev.pct)} نقطة</span>}</div>
              <span className="nx-label mt-1 block">إنجاز الأهداف الشهرية{goalNow ? ` · ${monthLabel(goalNow.month)}` : ""}</span>
              <div className="flex items-end justify-between gap-2">
                <div className="nx-big">{goalNow ? `${goalNow.pct}%` : "—"}</div>
                <Spark values={goalSeries.map((g) => g.pct)} color="var(--nx-teal-2)" width={150} label="إنجاز الأهداف شهرياً" />
              </div>
              <Link href={`/employees/goals/${e.id}`} className="nx-link mt-1">{goalNow ? "تفاصيل الأهداف" : "وضع أهداف الشهر"}</Link>
            </div>
          )}
          <div className="nx-card">
            <span className="nx-title">مناسبات قادمة</span>
            {occasions.length ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {occasions.map((o) => <div key={o.label} className="nx-card-2 min-w-[110px] flex-1 !p-2.5 text-xs"><b className="block text-sm" style={{ fontFamily: "var(--font-display)" }}>{shortDate(o.date)}</b>{o.label}</div>)}
              </div>
            ) : <p className="mt-2 text-sm text-[var(--nx-faint)]">لا توجد مناسبات مسجّلة</p>}
          </div>
        </div>

        {/* سجل النشاط */}
        {canEdit && (
          <div className="nx-card s-8 space-y-3">
            <div className="flex items-center justify-between"><h2 className="nx-h">سجل النشاط</h2><span className="nx-label">{activity.length} حركة</span></div>
            <ActivityLog items={activity} kinds={kinds} placeholder="ابحث في الإجازات والطلبات والمخالفات والتدريب…" />
          </div>
        )}

        {/* التنبيه + التهيئة */}
        {canEdit && (
          <div className="s-4 grid gap-3">
            <div id="nx-alert" className="nx-card text-center">
              <span className="nx-title">تنبيهات</span>
              {alert ? (
                <div className="mt-2 grid justify-items-center gap-1.5">
                  <Bell size={26} className="text-[var(--nx-gold)]" />
                  <b className="text-sm">{alert.label}</b>
                  <span className="nx-label">{alert.date < today ? `انتهى في ${formatDate(alert.date)}` : `ينتهي في ${formatDate(alert.date)}`}</span>
                  {alerts.length > 1 && <span className="nx-chip gold">+{alerts.length - 1} {alerts.length - 1 <= 10 ? "تنبيهات أخرى" : "تنبيهاً آخر"}</span>}
                </div>
              ) : <p className="mt-2 text-sm text-[var(--nx-faint)]">لا توجد تنبيهات — كل المستندات سارية</p>}
            </div>
            <div className="nx-card">
              <div className="flex items-center justify-between"><span className="nx-title">مهام التهيئة وإنهاء الخدمة</span><Link href={`${base}?tab=lifecycle`} className="nx-link">الكل</Link></div>
              {tasks.length ? (
                <ul className="mt-2 grid gap-2">
                  {tasks.map((t) => <li key={t.title} className="flex items-center gap-2 text-xs"><span className="grid size-5 shrink-0 place-items-center rounded-full border border-[var(--nx-line)] text-[var(--nx-gold)]">•</span><span className="rounded-full border border-[var(--nx-line)] px-2.5 py-1">{t.title}</span></li>)}
                </ul>
              ) : <p className="mt-2 text-sm text-[var(--nx-faint)]">لا توجد مهام مفتوحة</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
