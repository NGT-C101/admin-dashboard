import "server-only";
// برنامج الإحالة: الرصد اليومي للمكافآت المستحقة (تُنشأ «بانتظار الاعتماد» ويُبلَّغ الحسابات ومدير حساب العميل المُحيل)
import { Prisma } from "@prisma/client";
import { baseDb } from "./db";
import { notify, sectionUsers } from "./notifications";
import { findDueRewards, getReferralPolicy } from "./referrals";

export async function runReferralRewards() {
  const policy = await getReferralPolicy(baseDb);
  const due = await findDueRewards(baseDb, policy);
  let created = 0;
  const accounts = due.length ? await sectionUsers("accounts", "MANAGE") : [];
  for (const d of due) {
    try {
      await baseDb.referralReward.create({
        data: { referrerId: d.referrerId, referredId: d.referredId, amount: new Prisma.Decimal(d.amount.toFixed(2)), basis: d.basis },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // أُنشئت من قبل
      throw e;
    }
    created++;
    await notify({
      to: [...accounts, d.managerId], kind: "CLIENT", href: "/clients/referrals",
      title: "مكافأة إحالة مستحقة بانتظار الاعتماد",
      body: `${d.referrerName} — أحال ${d.referredName}`,
    });
  }
  return created;
}
