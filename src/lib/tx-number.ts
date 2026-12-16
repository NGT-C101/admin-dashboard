// رقم المعاملة التالي: عدّاد لكل سنة ميلادية بتوقيت الرياض، يبدأ من 00001 أول كل سنة
import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { TX_YEAR_BASE, parseTxRef } from "@/lib/format";

const riyadhYear = (now = new Date()) => Number(new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: "Asia/Riyadh" }).format(now));

export async function nextTxNumber(): Promise<number> {
  const year = riyadhYear();
  // زيادة ذرّية: تمنع تكرار الرقم مع الإنشاء المتزامن
  const rows = await db.$queryRaw<{ last: number }[]>`
    INSERT INTO "TxCounter" ("year", "last") VALUES (${year}, 1)
    ON CONFLICT ("year") DO UPDATE SET "last" = "TxCounter"."last" + 1
    RETURNING "last"`;
  const seq = Number(rows[0].last);
  if (seq >= TX_YEAR_BASE) throw new Error("تجاوز الحد الأقصى لعدد المعاملات في السنة");
  return year * TX_YEAR_BASE + seq;
}

/** شرط البحث عن معاملة برقمها المكتوب بأي صيغة، أو null */
export function txRefWhere(raw: string): Prisma.TransactionWhereInput | null {
  const r = parseTxRef(raw);
  if (!r) return null;
  if (r.number) return { number: r.number };
  if (r.legacy) return { legacyNumber: r.legacy };
  return { OR: [{ number: riyadhYear() * TX_YEAR_BASE + r.seq! }, { legacyNumber: r.seq! }] };
}
