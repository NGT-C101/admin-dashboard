import { redirect } from "next/navigation";
import { monthActuals, planPct } from "@/lib/goals";
import { PctBar } from "@/components/hr/GoalParts";
import { ViolationRow } from "@/components/hr/DisciplineParts";
import EmployeeTraining from "@/components/hr/EmployeeTraining";
import MySignatureCard from "@/components/signature/MySignatureCard";
import AttendanceWidget from "@/components/AttendanceWidget";
import { HrRequestForm, HrRequestRow } from "@/components/hr/HrParts";
import { AdvanceRequestForm, AdvanceRow } from "@/components/hr/AdvanceParts";
import { OPEN_ADVANCE } from "@/lib/advances";
import { totalWage } from "@/lib/hr";
import Collapsible from "@/components/ui/Collapsible";
import LeaveBalanceCard from "@/components/LeaveBalanceCard";
import MonthAttendance from "@/components/MonthAttendance";
import RequestForm from "@/components/RequestForm";
import RequestsTable, { REQUEST_INCLUDE } from "@/components/RequestsTable";
import PageHeader from "@/components/ui/PageHeader";
import ActionForm from "@/components/ui/ActionForm";
import SignFields from "@/components/signature/SignFields";
import { Field } from "@/components/ui/Field";
import ReviewView from "@/components/ReviewView";
import { acknowledgeReview } from "../employees/review-actions";
import { periodLabel, rating } from "@/lib/performance";
import { requireUser } from "@/lib/auth";
import { probationOpen, stepsLabel, taskState } from "@/lib/onboarding";
import { myTasksWhere } from "@/lib/onboarding-server";
import { dayPlan, rosterMap } from "@/lib/shift-server";
import { myVehicles } from "@/lib/fleet-server";
import { orgState } from "@/lib/org-items";
import { db } from "@/lib/db";
import { LEAVE_TYPE_LABELS } from "@/lib/leave";
import { DAY_MS, currentMonthKey, dateKey, monthLabel, riyadhHM, riyadhToday } from "@/lib/time";
import { formatDate, formatSAR } from "@/lib/format";
import Link from "next/link";
import CustodyList, { CUSTODY_INCLUDE } from "@/components/CustodyList";
import Badge from "@/components/ui/Badge";
import { PURCHASE_STATUS_LABELS, PURCHASE_STATUS_STYLES, purchaseNumber } from "@/lib/purchases";

export default async function MyServicesPage() {
  const user = await requireUser();
  if (!user.employeeId) redirect("/");
  const e = await db.employee.findUnique({ where: { id: user.employeeId } });
  if (!e) redirect("/");
  const hrReqs = await db.hrRequest.findMany({
    where: { employeeId: e.id }, orderBy: { createdAt: "desc" }, take: 20,
    include: { employee: { select: { id: true, fullName: true } }, handledBy: { select: { name: true } } },
  });
  const [requests, slips, reviews, custodies, purchases, advances, violations, pettyFunds] = await Promise.all([
    db.leaveRequest.findMany({ where: { employeeId: e.id }, include: REQUEST_INCLUDE, orderBy: { createdAt: "desc" }, take: 30 }),
    db.payslip.findMany({ where: { employeeId: e.id, run: { status: { not: "DRAFT" } } }, include: { run: { select: { month: true } } }, orderBy: { run: { month: "desc" } }, take: 12 }),
    db.performanceReview.findMany({ where: { employeeId: e.id, status: { not: "DRAFT" } }, include: { reviewer: { select: { name: true } } }, orderBy: { periodStart: "desc" } }),
    db.custody.findMany({ where: { employeeId: e.id }, include: CUSTODY_INCLUDE, orderBy: { assignedAt: "desc" } }),
    db.purchaseRequest.findMany({ where: { requestedById: user.id }, orderBy: { number: "desc" }, take: 10, select: { id: true, number: true, title: true, status: true, createdAt: true } }),
    db.salaryAdvance.findMany({
      where: { employeeId: e.id }, orderBy: { createdAt: "desc" }, take: 10,
      include: { employee: { select: { id: true, fullName: true } }, repayments: { select: { amount: true, payslipId: true } } },
    }),
    db.violation.findMany({
      where: { employeeId: e.id, status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, take: 10,
      include: { employee: { select: { id: true, fullName: true } }, type: { select: { name: true, category: true } } },
    }),
    db.pettyFund.findMany({ where: { custodianId: user.id, active: true }, select: { id: true } }),
  ]);
  // تقييم 360: تقييم ذاتي مطلوب، آراء مطلوبة مني، بنود تطوير مفتوحة
  const [openCycles, peerAsks, openDevs, myInterviews, onbTasks, probReports, myRoster, swapAsks, myCars, myOrgItems, myMeetings, mySupplyReady, myRiskActions, myRiskReviews] = await Promise.all([
    db.reviewCycle.findMany({ where: { status: "OPEN" }, select: { period: true } }),
    db.peerFeedback.count({ where: { raterId: user.id, status: "REQUESTED" } }),
    db.devAction.count({ where: { doneAt: null, review: { employeeId: e.id, status: { not: "DRAFT" } } } }),
    db.interview.count({ where: { interviewerId: user.id, status: "SCHEDULED" } }),
    db.employeeTask.findMany({ where: myTasksWhere(user), select: { done: true, dueDate: true }, take: 300 }),
    db.employee.findMany({
      where: { manager: { userId: user.id }, status: { not: "TERMINATED" }, probationEnd: { gte: new Date(riyadhToday().getTime() - 30 * DAY_MS), lte: new Date(riyadhToday().getTime() + 14 * DAY_MS) } },
      select: { probationEnd: true, probationReviews: { orderBy: { createdAt: "desc" }, take: 1, select: { decision: true, newEnd: true } } },
    }),
    rosterMap([e.id], riyadhToday(), new Date(riyadhToday().getTime() + 13 * DAY_MS)),
    db.shiftSwap.count({ where: { peerId: e.id, status: "PENDING_PEER" } }),
    myVehicles(user),
    db.orgItem.findMany({ where: { ownerId: user.id, status: "ACTIVE" }, select: { id: true, title: true, expiryDate: true, remindDays: true, status: true } }),
    db.roomBooking.findMany({ where: { cancelledAt: null, endsAt: { gte: new Date() }, startsAt: { lt: new Date(riyadhToday().getTime() + DAY_MS - 3 * 3600000) }, OR: [{ organizerId: user.id }, { attendees: { some: { id: user.id } } }] }, select: { id: true, title: true, startsAt: true, room: { select: { name: true } } }, orderBy: { startsAt: "asc" } }),
    db.supplyRequest.count({ where: { requesterId: user.id, status: "ISSUED", decidedAt: { gte: new Date(Date.now() - 2 * DAY_MS) } } }),
    db.riskAction.findMany({ where: { assigneeId: user.id, doneAt: null, risk: { status: { not: "CLOSED" } } }, select: { riskId: true } }),
    db.risk.findMany({ where: { ownerId: user.id, status: { not: "CLOSED" }, nextReviewAt: { lte: riyadhToday() } }, select: { id: true } }),
  ]);
  const todayPlan = dayPlan(myRoster.get(`${e.id}|${dateKey(riyadhToday())}`));
  const probTodo = probReports.filter((r) => probationOpen(r.probationEnd, r.probationReviews[0] ?? null)).length;
  const onbLate = onbTasks.filter((t) => taskState(t, riyadhToday()) === "late").length;
  const selfDone = openCycles.length ? (await db.selfAssessment.findMany({ where: { employeeId: e.id, period: { in: openCycles.map((c) => c.period) }, submittedAt: { not: null } }, select: { period: true } })).map((s) => s.period) : [];
  const selfTodo = e.status === "TERMINATED" ? 0 : openCycles.filter((c) => !reviews.some((r) => r.period === c.period) && !selfDone.includes(c.period)).length;
  const perfTodo = [selfTodo > 0 ? "تقييمك الذاتي مطلوب" : "", peerAsks ? `رأيك في ${peerAsks} ${peerAsks === 1 ? "زميل" : "زملاء"}` : "", openDevs ? `${openDevs} ${openDevs === 1 ? "بند" : "بنود"} في خطة تطويرك` : ""].filter(Boolean);
  const orgDue = myOrgItems.map((i) => ({ ...i, st: orgState(i, riyadhToday()) })).filter((i) => i.st === "soon" || i.st === "expired");
  const toReply = violations.filter((v) => v.status === "PENDING_REPLY");
  // أهدافي هذا الشهر
  const month = currentMonthKey();
  const goalPlan = await db.goalPlan.findUnique({ where: { employeeId_month: { employeeId: e.id, month } }, include: { goals: true } });
  const goalPct = goalPlan?.goals.length && goalPlan.status !== "DRAFT" ? planPct(goalPlan.goals, await monthActuals(e, month)) : null;
  const hasOpenAdvance = advances.some((a) => OPEN_ADVANCE.includes(a.status));
  const toAck = reviews.filter((r) => r.status === "SUBMITTED");

  return (
    <div className="space-y-6">
      <PageHeader title="خدماتي" crumbs={[{ label: "الخدمات الذاتية" }]} />
      {e.status !== "TERMINATED" && <AttendanceWidget employeeId={e.id} />}
      {toAck.map((r) => (
        <section key={r.id} className="space-y-3 rounded-2xl border-2 border-brand-600/30 p-4">
          <h2 className="text-lg font-semibold">📋 تقييم أداء جديد بانتظار اطلاعك</h2>
          <ReviewView r={r} reviewerName={r.reviewer.name} />
          <div className="card p-4">
            <ActionForm action={acknowledgeReview} submitLabel="تأكيد الاطلاع على التقييم">
              <input type="hidden" name="id" value={r.id} />
              <Field label="تعليقك (اختياري)"><textarea name="comment" rows={2} className="input" /></Field>
              <SignFields />
            </ActionForm>
          </div>
        </section>
      ))}
      {goalPlan && goalPlan.status !== "DRAFT" && goalPlan.goals.length > 0 && (
        <Link href={`/employees/goals/${e.id}?month=${month}`} className={`card block p-5 hover:ring-2 hover:ring-gold-400 ${goalPlan.status === "SENT" ? "ring-2 ring-gold-400" : ""}`}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">🎯 أهدافي — {monthLabel(month)}</h2>
            {goalPlan.status === "SENT" && <span className="rounded-full bg-gold-500 px-2.5 py-0.5 text-xs font-bold text-navy-950">بانتظار موافقتك</span>}
          </div>
          <PctBar pct={goalPct} label="إنجاز أهدافي" />
          <p className="mt-1 text-xs text-neutral-500">{goalPlan.goals.length} أهداف — اضغط للتفاصيل وتحديث الأهداف اليدوية</p>
        </Link>
      )}
      {toReply.length > 0 && (
        <section className="space-y-3 rounded-2xl border-2 border-red-400/50 p-4">
          <h2 className="text-lg font-semibold">⚠️ مخالفة بانتظار إفادتك</h2>
          <div className="card p-0"><ul className="divide-y divide-neutral-100">{toReply.map((v) => <ViolationRow key={v.id} v={v} showEmployee={false} />)}</ul></div>
        </section>
      )}
      {perfTodo.length > 0 && (
        <Link href="/me/performance" prefetch={false} className={`card flex items-center justify-between gap-3 p-4 hover:ring-2 hover:ring-gold-400 ${selfTodo > 0 || peerAsks ? "ring-2 ring-gold-400" : ""}`}>
          <span><b className="text-navy-900">تقييمي</b> <span className="text-sm text-neutral-600">— {perfTodo.join("، ")}</span></span>
          <span className="text-sm text-navy-700">فتح</span>
        </Link>
      )}
      {myInterviews > 0 && (
        <Link href="/employees/recruitment" prefetch={false} className="card flex items-center justify-between gap-3 p-4 ring-2 ring-gold-400 hover:ring-gold-500">
          <span><b className="text-navy-900">مقابلات التوظيف</b> <span className="text-sm text-neutral-600">— {myInterviews} {myInterviews === 1 ? "مقابلة مسندة" : "مقابلات مسندة"} إليك</span></span>
          <span className="text-sm text-navy-700">فتح</span>
        </Link>
      )}
      {orgDue.length > 0 && (
        <div className="card p-4 ring-2 ring-gold-400">
          <b className="text-navy-900">تراخيص واشتراكات تتابعها</b>
          <ul className="mt-2 space-y-1 text-sm">
            {orgDue.map((i) => (
              <li key={i.id}><Link href={`/admin-affairs/licenses/${i.id}`} prefetch={false} className="link">{i.title}</Link> <span className={i.st === "expired" ? "text-red-700" : "text-amber-700"}>— {i.st === "expired" ? "منتهٍ" : `ينتهي ${formatDate(i.expiryDate!)}`}</span></li>
            ))}
          </ul>
        </div>
      )}
      {myCars.length > 0 && (
        <Link href="/me/vehicle" prefetch={false} className="card flex items-center justify-between gap-3 p-4 hover:ring-2 hover:ring-gold-400">
          <span><b className="text-navy-900">سيارتي</b> <span className="text-sm text-neutral-600">— {myCars.map((c) => c.plate).join("، ")} · تسجيل المشاوير والوقود</span></span>
          <span className="text-sm text-navy-700">فتح</span>
        </Link>
      )}
      {(myRiskActions.length > 0 || myRiskReviews.length > 0) && (
        <Link href={`/executive/risks/${myRiskReviews[0]?.id ?? myRiskActions[0].riskId}`} prefetch={false} className="card flex items-center justify-between gap-3 p-4 ring-2 ring-gold-400 hover:ring-gold-500">
          <span><b className="text-navy-900">سجل المخاطر</b> <span className="text-sm text-neutral-600">— {[myRiskActions.length ? `${myRiskActions.length === 1 ? "إجراء معالجة مطلوب منك" : `${myRiskActions.length} إجراءات معالجة مطلوبة منك`}` : "", myRiskReviews.length ? `${myRiskReviews.length === 1 ? "مراجعة خطر مستحقة" : `${myRiskReviews.length} مراجعات مستحقة`}` : ""].filter(Boolean).join(" · ")}</span></span>
          <span className="text-sm text-navy-700">فتح</span>
        </Link>
      )}
      <Link href="/me/rooms" prefetch={false} className={`card flex items-center justify-between gap-3 p-4 hover:ring-2 hover:ring-gold-400 ${myMeetings.length ? "ring-2 ring-gold-400" : ""}`}>
        <span><b className="text-navy-900">القاعات</b> <span className="text-sm text-neutral-600">— {myMeetings.length ? `اجتماعاتك اليوم: ${myMeetings.map((m) => `${riyadhHM(m.startsAt)} ${m.room.name}`).join("، ")}` : "حجز قاعة اجتماعات"}</span></span>
        <span className="text-sm text-navy-700">الجدول</span>
      </Link>
      <Link href="/me/supplies" prefetch={false} className="card flex items-center justify-between gap-3 p-4 hover:ring-2 hover:ring-gold-400">
        <span><b className="text-navy-900">المستلزمات</b> <span className="text-sm text-neutral-600">— {mySupplyReady ? "صُرف طلبك، استلمه من الشؤون الإدارية" : "طلب قرطاسية وأحبار وضيافة"}</span></span>
        <span className="text-sm text-navy-700">طلب</span>
      </Link>
      {(myRoster.size > 0 || swapAsks > 0) && (
        <Link href="/me/shifts" prefetch={false} className={`card flex items-center justify-between gap-3 p-4 hover:ring-2 hover:ring-gold-400 ${swapAsks ? "ring-2 ring-gold-400" : ""}`}>
          <span><b className="text-navy-900">ورديتي</b> <span className="text-sm text-neutral-600">— اليوم: {todayPlan.kind === "shift" ? `${todayPlan.name} ${todayPlan.start}–${todayPlan.end}` : todayPlan.kind === "rest" ? "راحة" : "الدوام العام"}{swapAsks ? ` · ${swapAsks === 1 ? "طلب تبديل" : `${swapAsks} طلبات تبديل`} بانتظار ردك` : ""}</span></span>
          <span className="text-sm text-navy-700">الجدول</span>
        </Link>
      )}
      {(onbTasks.length > 0 || probTodo > 0) && (
        <Link href="/me/onboarding" prefetch={false} className={`card flex items-center justify-between gap-3 p-4 hover:ring-2 hover:ring-gold-400 ${onbLate || probTodo ? "ring-2 ring-gold-400" : ""}`}>
          <span><b className="text-navy-900">مهامي في التهيئة</b> <span className="text-sm text-neutral-600">— {[onbTasks.length ? `${stepsLabel(onbTasks.length)} بانتظارك${onbLate ? `، منها ${onbLate} متأخرة` : ""}` : "", probTodo ? `قرار فترة تجربة لـ${probTodo} من فريقك` : ""].filter(Boolean).join(" · ")}</span></span>
          <span className="text-sm text-navy-700">فتح</span>
        </Link>
      )}
      {pettyFunds.length > 0 && (
        <Link href="/me/petty-cash" prefetch={false} className="card flex items-center justify-between gap-3 p-4 hover:ring-2 hover:ring-gold-400">
          <span><b className="text-navy-900">عهدتي النقدية</b> <span className="text-sm text-neutral-600">— رصيدك وتسجيل المصروفات بإيصالاتها</span></span>
          <span className="text-sm text-navy-700">فتح</span>
        </Link>
      )}
      {custodies.some((c) => c.status === "PENDING") && <CustodyList custodies={custodies.filter((c) => c.status === "PENDING")} employeeName={e.fullName} selfService />}
      <LeaveBalanceCard employee={e} />
      <section className="card p-5">
        <h2 className="font-semibold mb-4">طلب جديد</h2>
        <RequestForm leaveTypes={Object.entries(LEAVE_TYPE_LABELS)} today={dateKey(riyadhToday())} />
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">طلباتي</h2>
        <RequestsTable rows={requests} user={user} showEmployee={false} />
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">طلبات الموارد البشرية</h2>
        <Collapsible label="طلب تعريف بالراتب / شهادة خبرة / تحديث بيانات"><HrRequestForm /></Collapsible>
        {hrReqs.length > 0 && (
          <div className="card"><ul className="divide-y divide-neutral-100">{hrReqs.map((r) => <HrRequestRow key={r.id} r={r} mine showEmployee={false} />)}</ul></div>
        )}
      </section>
      {e.status !== "TERMINATED" && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">السلف على الراتب</h2>
          {hasOpenAdvance
            ? <p className="text-sm text-navy-100">لديك سلفة مفتوحة؛ يمكنك طلب سلفة جديدة بعد سدادها.</p>
            : <Collapsible label="طلب سلفة"><AdvanceRequestForm maxAmount={totalWage(e) || undefined} /></Collapsible>}
          {advances.length > 0 && <div className="card"><ul className="divide-y divide-neutral-100">{advances.map((a) => <AdvanceRow key={a.id} a={a} showEmployee={false} />)}</ul></div>}
        </section>
      )}
      {violations.length > toReply.length && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">المخالفات والجزاءات</h2>
          <div className="card p-0"><ul className="divide-y divide-neutral-100">{violations.filter((v) => v.status !== "PENDING_REPLY").map((v) => <ViolationRow key={v.id} v={v} showEmployee={false} />)}</ul></div>
        </section>
      )}
      <EmployeeTraining employeeId={e.id} mode="self" />
      <MySignatureCard userId={user.id} />
      {slips.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">قسائم رواتبي</h2>
          <div className="card divide-y divide-neutral-100">
            {slips.map((s) => (
              <Link key={s.id} href={`/employees/payroll/slip/${s.id}`} className="flex items-center justify-between p-3 hover:bg-neutral-50">
                <span className="font-medium">{monthLabel(s.run.month)}</span>
                <span className="font-bold text-brand-800">{formatSAR(s.net)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {reviews.some((r) => r.status === "ACKNOWLEDGED") && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">تقييمات أدائي</h2>
          <div className="card divide-y divide-neutral-100">
            {reviews.filter((r) => r.status === "ACKNOWLEDGED").map((r) => (
              <Link key={r.id} href={`/employees/performance/review?employee=${e.id}&period=${r.period}`} className="flex items-center justify-between p-3 hover:bg-neutral-50">
                <span className="font-medium">{periodLabel(r.period)}</span>
                <span className="flex items-center gap-2"><b>{r.overall.toFixed(2)}</b><span className={`rounded-full px-2.5 py-0.5 text-xs ${rating(r.overall).cls}`}>{rating(r.overall).label}</span></span>
              </Link>
            ))}
          </div>
        </section>
      )}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">طلبات الشراء</h2>
          <Link href="/admin-affairs/procurement/new" className="btn-secondary">طلب شراء جديد</Link>
        </div>
        {purchases.length > 0 && (
          <div className="card divide-y divide-neutral-100">
            {purchases.map((p) => (
              <Link key={p.id} href={`/admin-affairs/procurement/${p.id}`} className="flex flex-wrap items-center justify-between gap-2 p-3 hover:bg-neutral-50">
                <span><span dir="ltr" className="tabular-nums">{purchaseNumber(p.number)}</span> — {p.title}</span>
                <Badge className={PURCHASE_STATUS_STYLES[p.status]}>{PURCHASE_STATUS_LABELS[p.status]}</Badge>
              </Link>
            ))}
          </div>
        )}
      </section>
      {custodies.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">عُهدي</h2>
          <CustodyList custodies={custodies} employeeName={e.fullName} />
        </section>
      )}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">سجل حضوري هذا الشهر</h2>
          <Link href="/attendance/mine" className="btn-secondary !py-1.5">حضوري وطلبات التصحيح والمأموريات والعمل الإضافي</Link>
        </div>
        <MonthAttendance employee={e} month={currentMonthKey()} />
      </section>
    </div>
  );
}
