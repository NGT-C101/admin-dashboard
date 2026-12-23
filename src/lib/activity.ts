import "server-only";
import { db } from "./db";
import type { Prisma } from "@prisma/client";

const dayOf = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" });

/** عدد المعاملات المنجزة في كل يوم (بتوقيت الرياض) خلال آخر سنة — لخريطة نشاط السنة.
 *  where: قيد إضافي على المعاملة (مثلاً المسؤول عنها) */
export async function yearDoneActivity(txWhere: Prisma.TransactionWhereInput = {}) {
  const since = new Date(Date.now() - 372 * 86_400_000);
  const rows = await db.transactionEvent.findMany({
    where: { createdAt: { gte: since }, stage: { kind: "DONE" }, transaction: txWhere },
    select: { createdAt: true, transactionId: true },
    take: 50_000,
  });
  const seen = new Set<string>();
  const counts: Record<string, number> = {};
  for (const r of rows) {
    const k = dayOf.format(r.createdAt);
    const once = `${r.transactionId}|${k}`; // المعاملة تُحسب مرة واحدة في اليوم
    if (seen.has(once)) continue;
    seen.add(once);
    counts[k] = (counts[k] ?? 0) + 1;
  }
  return counts;
}
