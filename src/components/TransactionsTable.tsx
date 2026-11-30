import Link from "next/link";
import type { Prisma } from "@prisma/client";
import StageBadge from "@/components/ui/StageBadge";
import Badge from "@/components/ui/Badge";
import { ConfidentialBadge, OverdueBadge } from "@/components/ui/TxFlags";
import { stageColor } from "@/lib/stage-colors";
import { formatDate, txNumber } from "@/lib/format";
import { PRIORITY_LABELS, PRIORITY_STYLES } from "@/lib/transactions";

export const TX_INCLUDE = {
  company: { select: { id: true, name: true, client: { select: { id: true, name: true } } } },
  stage: true,
  serviceType: { select: { name: true } },
  govEntity: { select: { name: true } },
  assignee: { select: { name: true } },
} satisfies Prisma.TransactionInclude;

export type TxRow = Prisma.TransactionGetPayload<{ include: typeof TX_INCLUDE }>;

export function isOverdue(t: Pick<TxRow, "dueDate" | "stage">) {
  return !!t.dueDate && t.stage.kind === "OPEN" && t.dueDate < new Date();
}

export default function TransactionsTable({ transactions, showCompany, newIds }: { transactions: TxRow[]; showCompany?: boolean; newIds?: Set<string> }) {
  return (
    <div className="card overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>الرقم</th><th>المعاملة</th>{showCompany && <th>الشركة</th>}
            <th>الجهة</th><th>المرحلة</th><th>المسؤول</th><th>الموعد</th>
          </tr>
        </thead>
        <tbody>
          {transactions.map((t) => (
            // خط جانبي بلون المرحلة، وإطار أحمر للمتأخرة
            <tr key={t.id} className={isOverdue(t) ? "outline-2 outline-red-500 -outline-offset-2" : ""}>
              <td dir="ltr" className="text-right whitespace-nowrap" style={{ borderRight: `4px solid ${stageColor(t.stage).solid}` }}>
                <Link href={`/requests/all/${t.id}`} className="link">{txNumber(t.number)}</Link>
              </td>
              <td>
                {newIds?.has(t.id) && <span className="ml-1.5 rounded-full bg-brand-600 px-1.5 py-0.5 text-[10px] font-bold text-white align-middle">جديد</span>}
                <Link href={`/requests/all/${t.id}`} className="hover:underline">{t.title}</Link>
                {t.confidential && <> <ConfidentialBadge /></>}
                {isOverdue(t) && <> <OverdueBadge due={t.dueDate!} /></>}
                {t.priority !== "NORMAL" && <> <Badge className={PRIORITY_STYLES[t.priority]}>{PRIORITY_LABELS[t.priority]}</Badge></>}
                {t.serviceType && <div className="text-xs text-neutral-500">{t.serviceType.name}</div>}
              </td>
              {showCompany && (
                <td>
                  <Link href={`/clients/companies/${t.company.id}`} className="hover:underline">{t.company.name}</Link>
                  <div className="text-xs text-neutral-500">{t.company.client.name}</div>
                </td>
              )}
              <td className="text-neutral-600">{t.govEntity?.name ?? "—"}</td>
              <td><StageBadge name={t.stage.name} kind={t.stage.kind} color={t.stage.color} /></td>
              <td>
                {t.assignee?.name ?? <span className="text-neutral-400">غير محدد</span>}
                {t.assignee && !t.acceptedAt && t.stage.kind === "OPEN" && <div className="text-xs text-amber-700">بانتظار الاستلام</div>}
              </td>
              <td className={`whitespace-nowrap ${isOverdue(t) ? "text-red-600 font-semibold" : ""}`}>
                {formatDate(t.dueDate)}
              </td>
            </tr>
          ))}
          {transactions.length === 0 && (
            <tr><td colSpan={7} className="text-center text-neutral-500 py-10">لا توجد معاملات</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
