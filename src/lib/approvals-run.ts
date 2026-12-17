import "server-only";
// تذكير يومي (أيام العمل) لكل من لديه طلبات تنتظر قراره أكثر من 48 ساعة — نص عام بلا أسماء أو مبالغ
import type { CurrentUser } from "./auth";
import { countText } from "./hr";
import { db } from "./db";
import { isLate } from "./approvals";
import { myApprovals } from "./approvals-server";
import { notify } from "./notifications";
import { dateKey } from "./time";

export async function approvalDigest(today: Date, once: (key: string) => Promise<boolean>, now = new Date()) {
  const dow = today.getUTCDay(); // تاريخ الرياض كمنتصف ليل UTC
  if (dow === 5 || dow === 6) return 0; // الجمعة والسبت
  const users = await db.user.findMany({
    where: { active: true },
    select: { id: true, name: true, email: true, role: true, mustChangePassword: true, permissions: { select: { section: true, level: true } }, employee: { select: { id: true } } },
  });
  let sent = 0;
  for (const u of users) {
    const cu: CurrentUser = {
      id: u.id, name: u.name, email: u.email, role: u.role, mustChangePassword: u.mustChangePassword, sid: null, twoFactor: false,
      isAdmin: u.role === "ADMIN", perms: Object.fromEntries(u.permissions.map((p) => [p.section, p.level])), employeeId: u.employee?.id ?? null,
    };
    const late = (await myApprovals(cu)).filter((i) => isLate(i.since, now)).length;
    if (!late) continue;
    if (!(await once(`appr-late:${u.id}:${dateKey(today)}`))) continue;
    await notify({ to: [u.id], kind: "TASK", href: "/approvals", title: "طلبات تنتظر قرارك", body: `بانتظار قرارك منذ أكثر من يومين: ${countText(late, ["طلب واحد", "طلبان", "طلبات", "طلباً"])}` });
    sent++;
  }
  return sent;
}
