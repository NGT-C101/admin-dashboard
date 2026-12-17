import "server-only";
// تذكيرات المستلزمات: صنف بلغ حد إعادة الطلب (مرة حتى تُضاف له كمية)، وطلب صرف معلّق منذ يومين
import { db } from "./db";
import { countText } from "./hr";
import { notify, sectionUsers } from "./notifications";
import { isLow, supplyRequestNumber } from "./office";
import { DAY_MS } from "./time";

export async function officeAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  const staff = await sectionUsers("admin-affairs", "EDIT");
  if (!staff.length) return 0;
  let sent = 0;
  const items = (await db.supplyItem.findMany({ where: { active: true, minStock: { gt: 0 } }, select: { id: true, name: true, stock: true, minStock: true, moves: { where: { qty: { gt: 0 } }, orderBy: { createdAt: "desc" }, take: 1, select: { id: true } } } })).filter(isLow);
  const fresh: string[] = [];
  for (const i of items) if (await once(`supply-low:${i.id}:${i.moves[0]?.id ?? "-"}`)) fresh.push(i.name);
  if (fresh.length) {
    await notify({ to: staff, kind: "OFFICE", href: "/admin-affairs/supplies", title: `مستلزمات بلغت حد إعادة الطلب: ${fresh.slice(0, 5).join("، ")}${fresh.length > 5 ? ` و${countText(fresh.length - 5, ["صنف آخر", "صنفان آخران", "أصناف أخرى", "صنفاً آخر"])}` : ""}` });
    sent++;
  }
  const old = await db.supplyRequest.findMany({ where: { status: "PENDING", createdAt: { lt: new Date(today.getTime() - 2 * DAY_MS) } }, select: { id: true, number: true } });
  for (const r of old) {
    if (!(await once(`supply-pend:${r.id}`))) continue;
    await notify({ to: staff, kind: "OFFICE", href: "/admin-affairs/supplies", title: `طلب المستلزمات ${supplyRequestNumber(r.number)} بانتظار الصرف منذ يومين` });
    sent++;
  }
  return sent;
}
