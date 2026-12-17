"use server";

import { revalidatePath } from "next/cache";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { formatDate } from "@/lib/format";
import { notify, sectionUsers } from "@/lib/notifications";
import { PEER_KEYS, PEER_MAX } from "@/lib/perf360";
import { CRITERIA, canReview, periodLabel, periodRange } from "@/lib/performance";
import { parseDateKey } from "@/lib/time";

function reval(employeeId?: string) {
  revalidatePath("/employees/performance");
  revalidatePath("/employees/performance/review");
  revalidatePath("/me");
  revalidatePath("/me/performance");
  if (employeeId) revalidatePath(`/employees/profiles/${employeeId}`);
}
const txt = (fd: FormData, k: string, max = 2000) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
const day = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseDateKey(v) : null;
};

async function loadEmp(employeeId: string) {
  return db.employee.findUnique({ where: { id: employeeId }, include: { manager: { select: { userId: true } } } });
}
async function reviewLocked(employeeId: string, period: string) {
  const r = await db.performanceReview.findUnique({ where: { employeeId_period: { employeeId, period } }, select: { status: true } });
  return !!r && r.status !== "DRAFT";
}

// ——— دورة التقييم ———
export async function openCycle(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!can(user, "employees", "MANAGE")) return { error: "هذا الإجراء يتطلب صلاحية الإدارة الكاملة على الموظفين" };
  const period = String(fd.get("period") ?? "");
  if (!periodRange(period)) return { error: "فترة التقييم غير صحيحة" };
  const selfDue = day(fd, "selfDue"), peerDue = day(fd, "peerDue"), managerDue = day(fd, "managerDue");
  if (!selfDue || !peerDue || !managerDue) return { error: "يرجى تحديد المواعيد الثلاثة" };
  if (selfDue > managerDue || peerDue > managerDue) return { error: "يجب أن يكون موعد تقييم المديرين بعد موعدي التقييم الذاتي وآراء الزملاء" };
  if (await db.reviewCycle.findUnique({ where: { period } })) return { error: `دورة ${periodLabel(period)} موجودة من قبل` };
  await db.reviewCycle.create({ data: { period, selfDue, peerDue, managerDue, note: txt(fd, "note", 500), createdById: user.id } });

  const emps = await db.employee.findMany({ where: { status: { not: "TERMINATED" }, userId: { not: null } }, select: { userId: true, manager: { select: { userId: true } } } });
  const staff = emps.map((e) => e.userId!);
  const managers = [...new Set(emps.map((e) => e.manager?.userId).filter((x): x is string => !!x))];
  const label = periodLabel(period);
  await notify({ to: staff, actorId: user.id, kind: "HR", href: "/me/performance", title: `بدأت دورة تقييم الأداء (${label})`, body: `يرجى تعبئة تقييمك الذاتي قبل ${formatDate(selfDue)}` });
  await notify({ to: managers, actorId: user.id, kind: "HR", href: `/employees/performance?period=${period}`, title: `تقييم فريقك مطلوب (${label})`, body: `اطلب آراء الزملاء، ثم أكمل التقييم قبل ${formatDate(managerDue)}` });
  reval();
  return { success: `بدأت دورة ${label} وأُبلغ الموظفون والمديرون` };
}

export async function closeCycle(fd: FormData) {
  const user = await requireUser();
  if (!can(user, "employees", "MANAGE")) return;
  const id = String(fd.get("id"));
  const open = fd.get("reopen") === "1";
  await db.reviewCycle.update({ where: { id }, data: open ? { status: "OPEN", closedAt: null } : { status: "CLOSED", closedAt: new Date() } });
  reval();
}

// ——— التقييم الذاتي ———
export async function saveSelf(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!user.employeeId) return { error: "غير متاح" };
  const period = String(fd.get("period") ?? "");
  const cycle = await db.reviewCycle.findUnique({ where: { period } });
  if (!cycle || cycle.status !== "OPEN") return { error: "لا توجد دورة تقييم جارية لهذه الفترة" };
  if (await reviewLocked(user.employeeId, period)) return { error: "أرسل مديرك التقييم، فلم يعد التقييم الذاتي متاحاً" };
  const existing = await db.selfAssessment.findUnique({ where: { employeeId_period: { employeeId: user.employeeId, period } } });
  if (existing?.submittedAt) return { error: "أرسلت تقييمك الذاتي من قبل" };
  const submit = fd.get("submit") === "1";
  const scores: Record<string, number> = {};
  for (const c of CRITERIA) {
    const v = Number(fd.get(`s_${c.key}`));
    if (v >= 1 && v <= 5) scores[c.key] = v;
    else if (submit) return { error: `يرجى تقييم معيار «${c.label}»` };
  }
  const data = { scores, achievements: txt(fd, "achievements"), challenges: txt(fd, "challenges"), support: txt(fd, "support"), ...(submit ? { submittedAt: new Date() } : {}) };
  if (submit && !data.achievements) return { error: "يرجى كتابة أبرز إنجازاتك في الفترة" };
  await db.selfAssessment.upsert({ where: { employeeId_period: { employeeId: user.employeeId, period } }, update: data, create: { employeeId: user.employeeId, period, ...data } });
  if (submit) {
    const e = await loadEmp(user.employeeId);
    const to = e?.manager?.userId ? [e.manager.userId] : await sectionUsers("employees", "MANAGE");
    await notify({ to, actorId: user.id, kind: "HR", href: `/employees/performance/review?employee=${user.employeeId}&period=${period}`, title: `وصل التقييم الذاتي من ${user.name} (${periodLabel(period)})` });
  }
  reval(user.employeeId);
  return { success: submit ? "تم إرسال تقييمك الذاتي لمديرك ✅" : "تم حفظ المسودة" };
}

// ——— آراء الزملاء ———
export async function requestPeers(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const employeeId = String(fd.get("employeeId"));
  const period = String(fd.get("period") ?? "");
  if (!periodRange(period)) return { error: "فترة التقييم غير صحيحة" };
  const e = await loadEmp(employeeId);
  if (!e || !canReview(user, e)) return { error: "ليست لديك صلاحية على تقييم هذا الموظف" };
  if (await reviewLocked(employeeId, period)) return { error: "أُرسل التقييم ولا يمكن طلب آراء جديدة" };
  const ids = [...new Set(fd.getAll("raterId").map(String).filter(Boolean))].filter((id) => id !== e.userId && id !== user.id);
  if (!ids.length) return { error: "اختر زميلاً واحداً على الأقل (غير الموظف نفسه وغيرك)" };
  const valid = await db.user.findMany({ where: { id: { in: ids }, active: true, employee: { status: { not: "TERMINATED" } } }, select: { id: true } });
  if (valid.length !== ids.length) return { error: "أحد الزملاء المختارين غير متاح" };
  const existing = await db.peerFeedback.findMany({ where: { employeeId, period }, select: { raterId: true } });
  const fresh = ids.filter((id) => !existing.some((x) => x.raterId === id));
  if (!fresh.length) return { error: "طُلب رأي هؤلاء الزملاء من قبل" };
  if (existing.length + fresh.length > PEER_MAX) return { error: `الحد الأقصى ${PEER_MAX} زملاء لكل موظف في الفترة` };
  await db.peerFeedback.createMany({ data: fresh.map((raterId) => ({ employeeId, period, raterId, requestedById: user.id })) });
  await notify({ to: fresh, actorId: user.id, kind: "HR", href: "/me/performance", title: `طُلب رأيك في أداء زميل (${periodLabel(period)})`, body: "رأيك يظهر لمديره مجمّعاً دون اسمك" });
  reval(employeeId);
  return { success: `أُرسل الطلب إلى ${fresh.length} ${fresh.length === 1 ? "زميل" : "زملاء"}` };
}

export async function cancelPeer(fd: FormData) {
  const user = await requireUser();
  const f = await db.peerFeedback.findUnique({ where: { id: String(fd.get("id")) } });
  if (!f || f.status !== "REQUESTED") return;
  if (f.requestedById !== user.id && !can(user, "employees", "MANAGE")) return;
  await db.peerFeedback.delete({ where: { id: f.id } });
  reval(f.employeeId);
}

export async function submitPeer(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const f = await db.peerFeedback.findUnique({ where: { id: String(fd.get("id")) } });
  if (!f || f.raterId !== user.id) return { error: "غير متاح" };
  if (f.status !== "REQUESTED") return { error: "أُرسل هذا الرأي من قبل" };
  if (await reviewLocked(f.employeeId, f.period)) return { error: "اكتمل تقييم الزميل، فلم يعد الرأي مطلوباً" };
  const decline = fd.get("decline") === "1";
  if (decline) {
    await db.peerFeedback.update({ where: { id: f.id }, data: { status: "DECLINED", submittedAt: new Date() } });
    reval(f.employeeId);
    return { success: "تم تسجيل اعتذارك" };
  }
  const scores: Record<string, number> = {};
  for (const k of PEER_KEYS) {
    const v = Number(fd.get(`p_${k}`));
    if (!(v >= 1 && v <= 5)) return { error: `يرجى تقييم معيار «${CRITERIA.find((c) => c.key === k)!.label}»` };
    scores[k] = v;
  }
  await db.peerFeedback.update({ where: { id: f.id }, data: { status: "SUBMITTED", scores, comment: txt(fd, "comment", 1000), submittedAt: new Date() } });
  reval(f.employeeId);
  return { success: "شكراً، وصل رأيك ✅" };
}

// ——— خطة التطوير ———
async function reviewAccess(reviewId: string) {
  const user = await requireUser();
  const r = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { employee: { include: { manager: { select: { userId: true } } } } } });
  if (!r) return null;
  const manager = canReview(user, r.employee) || can(user, "employees", "MANAGE");
  return { user, r, manager, owner: user.employeeId === r.employeeId };
}

export async function addDevAction(_p: FormState, fd: FormData): Promise<FormState> {
  const a = await reviewAccess(String(fd.get("reviewId")));
  if (!a?.manager) return { error: "ليست لديك صلاحية على هذا التقييم" };
  const title = txt(fd, "title", 300);
  if (!title || title.length < 3) return { error: "اكتب بند التطوير" };
  const dueDate = day(fd, "dueDate");
  const n = await db.devAction.count({ where: { reviewId: a.r.id } });
  if (n >= 15) return { error: "الحد الأقصى 15 بنداً لكل تقييم" };
  await db.devAction.create({ data: { reviewId: a.r.id, title, dueDate } });
  if (a.r.status !== "DRAFT" && a.r.employee.userId)
    await notify({ to: [a.r.employee.userId], actorId: a.user.id, kind: "HR", href: "/me/performance", title: "أُضيف بند جديد إلى خطة تطويرك", body: title });
  reval(a.r.employeeId);
  return { success: "تمت الإضافة" };
}

export async function toggleDevAction(fd: FormData) {
  const d = await db.devAction.findUnique({ where: { id: String(fd.get("id")) } });
  if (!d) return;
  const a = await reviewAccess(d.reviewId);
  if (!a || !(a.manager || (a.owner && a.r.status !== "DRAFT"))) return;
  await db.devAction.update({ where: { id: d.id }, data: { doneAt: d.doneAt ? null : new Date() } });
  if (!d.doneAt && a.owner && a.r.employee.manager?.userId)
    await notify({ to: [a.r.employee.manager.userId], actorId: a.user.id, kind: "HR", href: `/employees/performance/review?employee=${a.r.employeeId}&period=${a.r.period}`, title: `بند منجز في خطة تطوير ${a.user.name}`, body: d.title });
  reval(a.r.employeeId);
}

export async function deleteDevAction(fd: FormData) {
  const d = await db.devAction.findUnique({ where: { id: String(fd.get("id")) } });
  if (!d) return;
  const a = await reviewAccess(d.reviewId);
  if (!a?.manager) return;
  await db.devAction.delete({ where: { id: d.id } });
  reval(a.r.employeeId);
}
