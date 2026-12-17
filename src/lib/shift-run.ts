import "server-only";
// تذكيرات الورديات: نقص التغطية في الأيام الثلاثة القادمة، وطلبات تبديل معلّقة، وإغلاق الطلبات التي مضى يومها
import { attApprovers } from "./attendance-requests";
import { db } from "./db";
import { formatDate } from "./format";
import { notify, sectionUsers } from "./notifications";
import { coverage } from "./shifts";
import { DAY_MS, dateKey } from "./time";

export async function shiftAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  let sent = 0;
  // 1) نقص التغطية (اليوم + 3 أيام) — فقط إذا كان هناك جدول لتلك الأيام
  const shifts = await db.shift.findMany({ where: { active: true, minStaff: { gt: 0 } }, select: { id: true, name: true, minStaff: true } });
  if (shifts.length) {
    const days = Array.from({ length: 4 }, (_, i) => new Date(today.getTime() + i * DAY_MS));
    const assigns = await db.shiftAssignment.findMany({ where: { date: { gte: days[0], lte: days[3] }, employee: { status: { not: "TERMINATED" } } }, select: { date: true, shiftId: true } });
    const planned = new Set(assigns.map((a) => dateKey(a.date)));
    const short = coverage(assigns, shifts, days.filter((d) => planned.has(dateKey(d)))).short;
    const fresh = [];
    for (const s of short) if (await once(`shift-short:${s.shift.id}:${dateKey(s.day)}`)) fresh.push(s);
    if (fresh.length) {
      const to = await sectionUsers("attendance", "EDIT");
      const first = fresh[0];
      await notify({ to, kind: "ATTENDANCE", href: `/attendance/shifts?week=${dateKey(first.day)}`,
        title: fresh.length === 1 ? `نقص في تغطية وردية ${first.shift.name} يوم ${formatDate(first.day)}` : `نقص في تغطية الورديات خلال الأيام القادمة (${fresh.length})`,
        body: fresh.slice(0, 4).map((s) => `${s.shift.name} ${formatDate(s.day)}: ${s.have} من ${s.need}`).join("، ") });
      sent++;
    }
  }
  // 2) طلبات تبديل مضى يومها دون حسم ← إلغاء تلقائي
  await db.shiftSwap.updateMany({ where: { status: { in: ["PENDING_PEER", "PENDING_APPROVAL"] }, date: { lte: today } }, data: { status: "CANCELLED", decisionNote: "أُغلق تلقائياً لمضي اليوم المطلوب" } });
  // 3) طلبات معلّقة منذ يوم أو أكثر
  const dayAgo = new Date(Date.now() - DAY_MS);
  const waiting = await db.shiftSwap.findMany({
    where: { OR: [{ status: "PENDING_PEER", createdAt: { lt: dayAgo } }, { status: "PENDING_APPROVAL", peerAt: { lt: dayAgo } }] },
    select: { id: true, status: true, date: true, requesterId: true, peer: { select: { userId: true } } },
  });
  for (const s of waiting) {
    if (s.status === "PENDING_PEER") {
      if (!s.peer.userId || !(await once(`swap-peer:${s.id}`))) continue;
      await notify({ to: [s.peer.userId], kind: "ATTENDANCE", href: "/me/shifts", title: `تذكير: طلب تبديل وردية ليوم ${formatDate(s.date)} بانتظار ردك` });
    } else {
      if (!(await once(`swap-appr:${s.id}`))) continue;
      const to = await attApprovers(s.requesterId);
      if (!to.length) continue;
      await notify({ to, kind: "ATTENDANCE", href: "/attendance/shifts#swaps", title: `تذكير: طلب تبديل وردية ليوم ${formatDate(s.date)} بانتظار الاعتماد` });
    }
    sent++;
  }
  return sent;
}
