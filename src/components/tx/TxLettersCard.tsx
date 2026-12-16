// مراسلات المعاملة: الخطابات الصادرة والواردة المرتبطة بها، مع إنشاء خطاب للجهة مرتبط بالمعاملة
import Link from "next/link";
import { Mail, Plus } from "lucide-react";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { STATUS_LABELS, letterNumber } from "@/lib/letters";

export default async function TxLettersCard({ txId, canCreate }: { txId: string; canCreate: boolean }) {
  const letters = await db.letter.findMany({
    where: { transactionId: txId, status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, take: 8,
    select: { id: true, direction: true, year: true, seq: true, status: true, subject: true, party: true, createdAt: true },
  });
  if (!letters.length && !canCreate) return null;
  return (
    <section className="card space-y-3 p-5" aria-labelledby="tx-letters-h">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="tx-letters-h" className="flex items-center gap-2 whitespace-nowrap font-semibold"><Mail size={17} aria-hidden="true" /> مراسلات المعاملة</h2>
        {canCreate && (
          <div className="ms-auto flex flex-wrap gap-1.5 [&>a]:whitespace-nowrap">
            <Link href={`/admin-affairs/correspondence/new?tx=${txId}`} className="btn-secondary !px-2.5 !py-1 !text-xs"><Plus size={13} aria-hidden="true" /> خطاب صادر</Link>
            <Link href={`/admin-affairs/correspondence/new?dir=in&tx=${txId}`} className="btn-secondary !px-2.5 !py-1 !text-xs"><Plus size={13} aria-hidden="true" /> خطاب وارد</Link>
          </div>
        )}
      </div>
      {letters.length === 0 ? <p className="text-sm text-neutral-500">لا توجد خطابات مرتبطة بهذه المعاملة.</p> : (
        <ul className="divide-y divide-neutral-100">
          {letters.map((l) => (
            <li key={l.id} className="py-2 text-sm">
              <Link href={`/admin-affairs/correspondence/${l.id}`} className="link font-medium">{l.subject}</Link>
              <div className="text-xs text-neutral-500">
                {l.direction === "INCOMING" ? "وارد من" : "صادر إلى"} {l.party} · {letterNumber(l) || STATUS_LABELS[l.status]} · {formatDate(l.createdAt)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
