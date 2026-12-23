// صندوق الموافقات: يجمع كل قرار ينتظر المستخدم بشروط الطوابير نفسها التي تعرضها صفحات الأقسام
// القرار نفسه يبقى في صفحة القسم (لا تُكرَّر منطق الاعتماد هنا)
import "server-only";
import type { Prisma } from "@prisma/client";
import { advanceNumber, advanceQueueWhere } from "./advances";
import { pendingAttWhere } from "./attendance-requests";
import { can, type CurrentUser } from "./auth";
import { db } from "./db";
import { canDecideViolations, decisionQueueWhere, violationNumber } from "./discipline";
import { txNumber } from "./format";
import { HR_TYPE_LABELS } from "./hr-requests";
import { LEAVE_TYPE_LABELS, pendingForWhere } from "./leave";
import { myQueueWhere } from "./letters";
import { pettyNumber } from "./petty";
import { proofNumber } from "./portal";
import { purchaseNumber, purchaseQueueWhere } from "./purchases";
import { supplyRequestNumber } from "./office";
import { riyadhToday } from "./time";
import { awaitingAcceptanceWhere, decidableExtensionsWhere } from "./transactions";
import type { ApprovalItem } from "./approvals";
import { DEL_KIND_LABELS, canApprovePerm, type DelKind } from "./deletion";

const TAKE = 100; // سقف لكل نوع — الصفحة تحيل لقسمه عند الزيادة
const pad = (p: string, n: number) => `${p}-${String(n).padStart(4, "0")}`;

// طلبات تبديل الورديات بانتظار اعتمادي: مدير مقدّم الطلب، أو صاحب التعديل على الحضور (لا أعتمد طلباً أنا طرف فيه)
function swapQueueWhere(user: CurrentUser): Prisma.ShiftSwapWhereInput {
  const notMine: Prisma.ShiftSwapWhereInput = user.employeeId ? { requesterId: { not: user.employeeId }, peerId: { not: user.employeeId } } : {};
  const base = { status: "PENDING_APPROVAL" as const, ...notMine };
  return can(user, "attendance", "EDIT") ? base : { ...base, requester: { manager: { userId: user.id } } };
}

type Ctx = { user: CurrentUser; today: Date };
type Source = { enabled: (c: Ctx) => boolean; count: (c: Ctx) => Promise<number>; list: (c: Ctx) => Promise<ApprovalItem[]> };

// طلبات الحذف: لمن يملك الصلاحية المطلوبة وليس هو مقدّم الطلب
async function deletionQueue(user: CurrentUser) {
  const rows = await db.deletionRequest.findMany({ where: { status: "PENDING", requestedById: { not: user.id } }, orderBy: { createdAt: "asc" }, take: TAKE });
  return rows.filter((r) => canApprovePerm(user, r.perm));
}

const SOURCES: Source[] = [
  {
    enabled: () => true,
    count: async ({ user }) => (await deletionQueue(user)).length,
    list: async ({ user }) => (await deletionQueue(user)).map((r) => ({
      key: `deletion:${r.id}`, kind: "deletion", ref: DEL_KIND_LABELS[r.kind as DelKind] ?? "حذف", title: r.label,
      who: r.requestedBy, since: r.createdAt, href: "/approvals/deletions",
    })),
  },
  {
    enabled: () => true,
    count: ({ user }) => db.leaveRequest.count({ where: pendingForWhere(user) }),
    list: async ({ user }) => (await db.leaveRequest.findMany({
      where: pendingForWhere(user), take: TAKE, orderBy: { createdAt: "asc" },
      select: { id: true, number: true, kind: true, type: true, createdAt: true, employee: { select: { fullName: true } } },
    })).map((r) => ({
      key: `leave:${r.id}`, kind: "leave", ref: pad("LV", r.number),
      title: r.kind === "PERMISSION" ? "استئذان" : r.type ? LEAVE_TYPE_LABELS[r.type] : "إجازة",
      who: r.employee.fullName, since: r.createdAt, href: "/employees/leaves",
    })),
  },
  {
    enabled: () => true,
    count: async ({ user }) => {
      const w = pendingAttWhere(user);
      const [a, b, c] = await Promise.all([
        db.attendanceCorrection.count({ where: w as Prisma.AttendanceCorrectionWhereInput }),
        db.attendanceMission.count({ where: w as Prisma.AttendanceMissionWhereInput }),
        db.overtimeRequest.count({ where: w as Prisma.OvertimeRequestWhereInput }),
      ]);
      return a + b + c;
    },
    list: async ({ user }) => {
      const w = pendingAttWhere(user);
      const sel = { id: true, number: true, createdAt: true, employee: { select: { fullName: true } } } as const;
      const [a, b, c] = await Promise.all([
        db.attendanceCorrection.findMany({ where: w as Prisma.AttendanceCorrectionWhereInput, take: TAKE, select: sel }),
        db.attendanceMission.findMany({ where: w as Prisma.AttendanceMissionWhereInput, take: TAKE, select: sel }),
        db.overtimeRequest.findMany({ where: w as Prisma.OvertimeRequestWhereInput, take: TAKE, select: sel }),
      ]);
      const map = (rows: typeof a, k: string, p: string, title: string): ApprovalItem[] =>
        rows.map((r) => ({ key: `attendance:${k}:${r.id}`, kind: "attendance", ref: pad(p, r.number), title, who: r.employee.fullName, since: r.createdAt, href: "/attendance/requests" }));
      return [...map(a, "c", "AC", "تصحيح بصمة"), ...map(b, "m", "MS", "مهمة عمل خارجية"), ...map(c, "o", "OT", "عمل إضافي")];
    },
  },
  {
    enabled: () => true,
    count: ({ user }) => db.salaryAdvance.count({ where: advanceQueueWhere(user) }),
    list: async ({ user }) => (await db.salaryAdvance.findMany({
      where: advanceQueueWhere(user), take: TAKE, orderBy: { createdAt: "asc" },
      select: { id: true, number: true, status: true, createdAt: true, employee: { select: { fullName: true } } },
    })).map((r) => ({
      key: `advance:${r.id}`, kind: "advance", ref: advanceNumber(r.number),
      title: r.status === "PENDING_MANAGER" ? "بانتظار موافقة المدير المباشر" : "بانتظار اعتماد الموارد البشرية",
      who: r.employee.fullName, since: r.createdAt, href: `/employees/advances/${r.id}`,
    })),
  },
  {
    enabled: ({ user }) => can(user, "employees", "EDIT"),
    count: ({ user }) => db.hrRequest.count({ where: hrWhere(user) }),
    list: async ({ user }) => (await db.hrRequest.findMany({
      where: hrWhere(user), take: TAKE, orderBy: { createdAt: "asc" },
      select: { id: true, number: true, type: true, createdAt: true, employee: { select: { fullName: true } } },
    })).map((r) => ({
      key: `hr:${r.id}`, kind: "hr", ref: pad("HR", r.number), title: HR_TYPE_LABELS[r.type],
      who: r.employee.fullName, since: r.createdAt, href: `/employees/requests/${r.id}`,
    })),
  },
  {
    enabled: ({ user }) => canDecideViolations(user),
    count: ({ today }) => db.violation.count({ where: decisionQueueWhere(today) }),
    list: async ({ today }) => (await db.violation.findMany({
      where: decisionQueueWhere(today), take: TAKE, orderBy: { createdAt: "asc" },
      select: { id: true, number: true, status: true, repliedAt: true, replyDeadline: true, employee: { select: { fullName: true } } },
    })).map((r) => ({
      key: `violation:${r.id}`, kind: "violation", ref: violationNumber(r.number),
      title: r.status === "REPLIED" ? "ردّ الموظف وبانتظار القرار" : "انتهت مهلة الرد",
      who: r.employee.fullName, since: r.repliedAt ?? r.replyDeadline, href: `/employees/discipline/${r.id}`,
    })),
  },
  {
    enabled: ({ user }) => can(user, "employees", "MANAGE"),
    count: () => db.payrollRun.count({ where: { status: "DRAFT" } }),
    list: async () => (await db.payrollRun.findMany({ where: { status: "DRAFT" }, select: { id: true, month: true, createdAt: true } }))
      .map((r) => ({ key: `payroll:${r.id}`, kind: "payroll", ref: r.month, title: "بانتظار الاعتماد", who: null, since: r.createdAt, href: `/employees/payroll/${r.id}` })),
  },
  {
    enabled: () => true,
    count: ({ user }) => db.shiftSwap.count({ where: swapQueueWhere(user) }),
    list: async ({ user }) => (await db.shiftSwap.findMany({
      where: swapQueueWhere(user), take: TAKE,
      select: { id: true, number: true, createdAt: true, peerAt: true, requester: { select: { fullName: true } } },
    })).map((r) => ({
      key: `swap:${r.id}`, kind: "swap", ref: pad("SW", r.number), title: "وافق الزميل وبانتظار الاعتماد",
      who: r.requester.fullName, since: r.peerAt ?? r.createdAt, href: "/attendance/shifts",
    })),
  },
  {
    enabled: ({ user }) => !!user.employeeId,
    count: ({ user }) => db.shiftSwap.count({ where: { peerId: user.employeeId!, status: "PENDING_PEER" } }),
    list: async ({ user }) => (await db.shiftSwap.findMany({
      where: { peerId: user.employeeId!, status: "PENDING_PEER" }, take: TAKE,
      select: { id: true, number: true, createdAt: true, requester: { select: { fullName: true } } },
    })).map((r) => ({ key: `swapPeer:${r.id}`, kind: "swapPeer", ref: pad("SW", r.number), title: "يطلب زميل التبديل معك", who: r.requester.fullName, since: r.createdAt, href: "/me/shifts" })),
  },
  {
    enabled: () => true,
    count: ({ user }) => db.purchaseRequest.count({ where: purchaseQueueWhere(user) }),
    list: async ({ user }) => (await db.purchaseRequest.findMany({
      where: purchaseQueueWhere(user), take: TAKE, orderBy: { createdAt: "asc" },
      select: { id: true, number: true, status: true, title: true, createdAt: true, managerAt: true, updatedAt: true, requestedBy: { select: { name: true } } },
    })).map((r) => ({
      key: `purchase:${r.id}`, kind: "purchase", ref: purchaseNumber(r.number),
      title: r.status === "PENDING_MANAGER" ? "بانتظار موافقة المدير المباشر" : r.status === "PENDING_APPROVAL" ? "بانتظار اعتماد الشؤون الإدارية" : "معتمد وبانتظار الشراء",
      who: r.requestedBy.name,
      since: r.status === "PENDING_MANAGER" ? r.createdAt : r.status === "PENDING_APPROVAL" ? (r.managerAt ?? r.createdAt) : r.updatedAt,
      href: `/admin-affairs/procurement/${r.id}`,
    })),
  },
  {
    enabled: ({ user }) => can(user, "admin-affairs", "EDIT"),
    count: () => db.supplyRequest.count({ where: { status: "PENDING" } }),
    list: async () => (await db.supplyRequest.findMany({
      where: { status: "PENDING" }, take: TAKE, orderBy: { createdAt: "asc" },
      select: { id: true, number: true, createdAt: true, requester: { select: { name: true } } },
    })).map((r) => ({ key: `supply:${r.id}`, kind: "supply", ref: supplyRequestNumber(r.number), title: "بانتظار الصرف", who: r.requester.name, since: r.createdAt, href: "/admin-affairs/supplies" })),
  },
  {
    enabled: ({ user }) => can(user, "admin-affairs"),
    count: ({ user }) => db.letter.count({ where: myQueueWhere(user) }),
    list: async ({ user }) => (await db.letter.findMany({
      where: myQueueWhere(user), take: TAKE, orderBy: { updatedAt: "asc" },
      select: { id: true, status: true, updatedAt: true, createdBy: { select: { name: true } } },
    })).map((r) => ({
      key: `letter:${r.id}`, kind: "letter", ref: "مسودة",
      title: r.status === "IN_REVIEW" ? "بانتظار المراجعة" : "رُوجع وبانتظار الاعتماد",
      who: r.createdBy.name, since: r.updatedAt, href: `/admin-affairs/correspondence/${r.id}`,
    })),
  },
  {
    enabled: ({ user }) => can(user, "requests"),
    count: ({ user }) => db.extensionRequest.count({ where: decidableExtensionsWhere(user) }),
    list: async ({ user }) => (await db.extensionRequest.findMany({
      where: decidableExtensionsWhere(user), take: TAKE, orderBy: { createdAt: "asc" },
      select: { id: true, createdAt: true, requestedBy: { select: { name: true } }, transaction: { select: { id: true, number: true } } },
    })).map((r) => ({
      key: `extension:${r.id}`, kind: "extension", ref: txNumber(r.transaction.number), title: "طلب تمديد الموعد",
      who: r.requestedBy.name, since: r.createdAt, href: `/requests/all/${r.transaction.id}`,
    })),
  },
  {
    enabled: ({ user }) => can(user, "requests"),
    count: ({ user }) => db.transaction.count({ where: awaitingAcceptanceWhere(user.id) }),
    list: async ({ user }) => (await db.transaction.findMany({
      where: awaitingAcceptanceWhere(user.id), take: TAKE,
      select: { id: true, number: true, updatedAt: true },
    })).map((r) => ({
      key: `accept:${r.id}`, kind: "accept", ref: txNumber(r.number), title: "مسندة إليك وبانتظار استلامك بتعهد",
      who: null, since: r.updatedAt, href: `/requests/all/${r.id}`,
    })),
  },
  {
    enabled: ({ user }) => can(user, "accounts", "EDIT"),
    count: () => db.pettySpend.count({ where: { status: "PENDING" } }),
    list: async () => (await db.pettySpend.findMany({
      where: { status: "PENDING" }, take: TAKE, orderBy: { createdAt: "asc" },
      select: { id: true, number: true, fundId: true, createdAt: true, createdBy: { select: { name: true } } },
    })).map((r) => ({ key: `petty:${r.id}`, kind: "petty", ref: pettyNumber(r.number), title: "بانتظار اعتماد الحسابات", who: r.createdBy.name, since: r.createdAt, href: `/accounts/petty-cash/${r.fundId}` })),
  },
  {
    enabled: ({ user }) => can(user, "accounts", "EDIT"),
    count: () => db.paymentProof.count({ where: { status: "PENDING" } }),
    list: async () => (await db.paymentProof.findMany({ where: { status: "PENDING" }, take: TAKE, orderBy: { createdAt: "asc" }, select: { id: true, number: true, createdAt: true } }))
      .map((r) => ({ key: `proof:${r.id}`, kind: "proof", ref: proofNumber(r.number), title: "بانتظار المطابقة والقبول", who: null, since: r.createdAt, href: "/accounts/proofs" })),
  },
  {
    enabled: ({ user }) => can(user, "clients", "EDIT"),
    count: () => db.referralReward.count({ where: { status: "PENDING" } }),
    list: async () => (await db.referralReward.findMany({ where: { status: "PENDING" }, take: TAKE, orderBy: { createdAt: "asc" }, select: { id: true, createdAt: true } }))
      .map((r) => ({ key: `referral:${r.id}`, kind: "referral", ref: "مستحقة", title: "بانتظار الاعتماد", who: null, since: r.createdAt, href: "/clients/referrals" })),
  },
  {
    enabled: ({ user }) => can(user, "pr", "MANAGE"),
    count: () => db.prContent.count({ where: { status: "IN_REVIEW" } }),
    list: async () => (await db.prContent.findMany({
      where: { status: "IN_REVIEW" }, take: TAKE, orderBy: { updatedAt: "asc" },
      select: { id: true, title: true, updatedAt: true, assignee: { select: { name: true } } },
    })).map((r) => ({ key: `content:${r.id}`, kind: "content", ref: "مراجعة", title: r.title, who: r.assignee?.name ?? null, since: r.updatedAt, href: `/pr/campaigns/content/${r.id}` })),
  },
];

function hrWhere(user: CurrentUser): Prisma.HrRequestWhereInput {
  return { status: "PENDING", ...(user.employeeId ? { employeeId: { not: user.employeeId } } : {}) };
}

const ctx = (user: CurrentUser): Ctx => ({ user, today: riyadhToday() });

export async function myApprovals(user: CurrentUser): Promise<ApprovalItem[]> {
  const c = ctx(user);
  return (await Promise.all(SOURCES.filter((s) => s.enabled(c)).map((s) => s.list(c)))).flat();
}

export async function approvalCount(user: CurrentUser): Promise<number> {
  const c = ctx(user);
  return (await Promise.all(SOURCES.filter((s) => s.enabled(c)).map((s) => s.count(c)))).reduce((a, b) => a + b, 0);
}
