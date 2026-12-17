import "server-only";
// تنبيهات العهدة النقدية اليومية: نقدية منخفضة، ومصروفات معلّقة طويلاً دون اعتماد (مرة أسبوعياً لكل عهدة)
import { db } from "./db";
import { notify, sectionUsers } from "./notifications";
import { LOW_BALANCE_PCT, fundBalances, fundSums } from "./petty";
import { DAY_MS } from "./time";

export async function pettyAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  const funds = await db.pettyFund.findMany({ where: { active: true }, select: { id: true, name: true, limit: true, custodianId: true } });
  if (!funds.length) return 0;
  const sums = await fundSums(db, funds.map((f) => f.id));
  const week = Math.floor(today.getTime() / (7 * DAY_MS));
  const accounts = await sectionUsers("accounts", "MANAGE");
  let n = 0;
  for (const f of funds) {
    const b = fundBalances(Number(f.limit), sums.get(f.id)!);
    if (b.low && (sums.get(f.id)!.funded > 0)) { // عهدة لم تُغذَّ بعد لا تُنبَّه
      if (await once(`petty-low:${f.id}:${week}`)) {
        await notify({ to: [f.custodianId], kind: "ACCOUNTS", href: "/me/petty-cash", title: `نقدية عهدتك «${f.name}» أقل من ${LOW_BALANCE_PCT}% من السقف`, body: "سجّل المصروفات المتبقية بإيصالاتها ليُعتمد تعويض العهدة" });
        await notify({ to: accounts, kind: "ACCOUNTS", href: `/accounts/petty-cash/${f.id}`, title: `العهدة النقدية «${f.name}» تحتاج تعويضاً`, body: `النقدية لدى الأمين أقل من ${LOW_BALANCE_PCT}% من السقف` });
        n++;
      }
    }
  }
  const stale = await db.pettySpend.groupBy({ by: ["fundId"], where: { status: "PENDING", createdAt: { lt: new Date(today.getTime() - 7 * DAY_MS) } }, _count: true });
  for (const s of stale) {
    const f = funds.find((x) => x.id === s.fundId);
    if (!f || !(await once(`petty-stale:${f.id}:${week}`))) continue;
    await notify({ to: accounts, kind: "ACCOUNTS", href: `/accounts/petty-cash/${f.id}`, title: `مصروفات عهدة معلّقة منذ أكثر من أسبوع — «${f.name}»`, body: `${s._count} مصروف بانتظار الاعتماد` });
    n++;
  }
  return n;
}
