import Link from "next/link";
import { Building2, CalendarDays, ClipboardList, Layers, Layers3, Network, UserRound } from "lucide-react";
import type { Prisma } from "@prisma/client";
import StageBadge from "@/components/ui/StageBadge";
import Badge from "@/components/ui/Badge";
import { ConfidentialBadge, OverdueBadge } from "@/components/ui/TxFlags";
import { stageColor } from "@/lib/stage-colors";
import { stageHex } from "@/lib/stage-icons";
import { txNumber } from "@/lib/format";
import DueDate from "@/components/ui/DueDate";
import InlineTitle from "@/components/vis/InlineEdit";
import { PRIORITY_LABELS, PRIORITY_STYLES } from "@/lib/transactions";
import { daysSince, stuckLevel } from "@/lib/tx-workflow";
import { StepsProgress, StuckBadge, WaitingBadge } from "@/components/TxWorkflow";

// شارات سير العمل الموحّدة للقائمة ولوحة المتابعة: بانتظار العميل، التعثر، تقدّم الخطوات
export function TxFlowFlags({ t }: { t: TxRow }) {
  const open = t.stage.kind === "OPEN";
  return (
    <>
      {open && t.waitingSince && <> <WaitingBadge since={t.waitingSince} /></>}
      {stuckLevel(t) > 0 && <> <StuckBadge days={daysSince(t.stageChangedAt)} /></>}
      {t.steps.length > 0 && <> <StepsProgress done={t.steps.filter((x) => x.doneAt).length} total={t.steps.length} /></>}
      {t.parent && <> <span className="whitespace-nowrap align-middle text-[11px] text-neutral-500">فرعية من <span dir="ltr">{txNumber(t.parent.number)}</span></span></>}
      {t._count.children > 0 && <> <span className="whitespace-nowrap rounded-full bg-indigo-50 px-1.5 py-0.5 align-middle text-[11px] text-indigo-700 ring-1 ring-indigo-200">معاملة أم · {t._count.children} فرعية</span></>}
    </>
  );
}

export const TX_INCLUDE = {
  company: { select: { id: true, name: true, client: { select: { id: true, name: true, archivedAt: true } } } },
  stage: true,
  serviceType: { select: { name: true } },
  govEntity: { select: { name: true } },
  assignee: { select: { name: true } },
  steps: { select: { doneAt: true } },
  parent: { select: { number: true } },
  _count: { select: { children: true } },
} satisfies Prisma.TransactionInclude;

export type TxRow = Prisma.TransactionGetPayload<{ include: typeof TX_INCLUDE }>;

export function isOverdue(t: Pick<TxRow, "dueDate" | "stage"> & { waitingSince?: Date | null }) {
  // المعاملة بانتظار العميل لا تُحتسب متأخرة
  return !!t.dueDate && t.stage.kind === "OPEN" && !t.waitingSince && t.dueDate < new Date();
}

// selectForm: معرّف نموذج الإجراءات الجماعية — يُظهر عمود اختيار مرتبطاً به
export default function TransactionsTable({ transactions, showCompany, newIds, selectForm, canEdit }: { transactions: TxRow[]; showCompany?: boolean; newIds?: Set<string>; selectForm?: string; canEdit?: boolean }) {
  return (
    <div className="card overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            {selectForm && <th className="w-8 print:hidden"><span className="sr-only">تحديد</span></th>}
            {/* الأيقونات تظهر داخل قسم المعاملات فقط (.tx-zone .th-ic) */}
            <th className="tx-h-no"><ClipboardList size={15} aria-hidden="true" className="th-ic hidden" /> الرقم</th>
            <th className="tx-h-title"><Layers size={15} aria-hidden="true" className="th-ic hidden" /> المعاملة</th>
            {showCompany && <th className="tx-h-company"><Building2 size={15} aria-hidden="true" className="th-ic hidden" /> الشركة</th>}
            <th className="tx-h-entity"><Network size={15} aria-hidden="true" className="th-ic hidden" /> الجهة</th>
            <th className="tx-h-stage"><Layers3 size={15} aria-hidden="true" className="th-ic hidden" /> المرحلة</th>
            <th className="tx-h-person"><UserRound size={15} aria-hidden="true" className="th-ic hidden" /> المسؤول</th>
            <th className="tx-h-due"><CalendarDays size={15} aria-hidden="true" className="th-ic hidden" /> الموعد</th>
          </tr>
        </thead>
        <tbody>
          {transactions.map((t) => (
            // خط جانبي بلون المرحلة، وإطار أحمر للمتأخرة
            <tr key={t.id} className={isOverdue(t) ? "outline-2 outline-red-500 -outline-offset-2" : ""}>
              {selectForm && (
                <td className="rt-sel print:hidden">
                  <input type="checkbox" name="ids" value={t.id} form={selectForm} className="size-4 accent-brand-600" aria-label={`تحديد ${txNumber(t.number)}`} />
                </td>
              )}
              <td dir="ltr" className="rt-head text-right whitespace-nowrap" style={{ borderRight: `4px solid ${stageColor(t.stage).solid}`, ["--st" as string]: stageHex(t.stage, stageColor(t.stage).solid) }}>
                <Link href={`/requests/all/${t.id}`} className="link">{txNumber(t.number)}</Link>
              </td>
              <td className="rt-head">
                {newIds?.has(t.id) && <span className="ml-1.5 rounded-full bg-brand-600 px-1.5 py-0.5 text-[10px] font-bold text-white align-middle">جديد</span>}
                {canEdit
                  ? <InlineTitle id={t.id} value={t.title}><Link href={`/requests/all/${t.id}`} className="tx-t hover:underline">{t.title}</Link></InlineTitle>
                  : <Link href={`/requests/all/${t.id}`} className="tx-t hover:underline">{t.title}</Link>}
                {t.confidential && <> <ConfidentialBadge /></>}
                {isOverdue(t) && <> <OverdueBadge due={t.dueDate!} /></>}
                {t.priority !== "NORMAL" && <> <Badge className={PRIORITY_STYLES[t.priority]}>{PRIORITY_LABELS[t.priority]}</Badge></>}
                <TxFlowFlags t={t} />
                {t.serviceType && <div className="text-xs text-neutral-500">{t.serviceType.name}</div>}
              </td>
              {showCompany && (
                <td>
                  <Link href={`/clients/companies/${t.company.id}`} className="tx-co hover:underline">{t.company.name}</Link>
                  <div className="text-xs text-neutral-500">{t.company.client.name}{t.company.client.archivedAt && <span className="ms-1.5 rounded-full bg-rose-50 px-1.5 text-[11px] font-semibold text-rose-700" title="العميل مؤرشف ولا يظهر في قائمة العملاء إلا بخيار «المؤرشفون»">مؤرشف</span>}</div>
                </td>
              )}
              <td className="text-neutral-600">{t.govEntity?.name ?? "—"}</td>
              <td><StageBadge name={t.stage.name} kind={t.stage.kind} color={t.stage.color} /></td>
              <td>
                {t.assignee?.name ?? <span className="text-neutral-400">غير محدد</span>}
                {t.assignee && !t.acceptedAt && t.stage.kind === "OPEN" && <div className="text-xs text-amber-700">بانتظار الاستلام</div>}
              </td>
              <td className={`tx-d whitespace-nowrap ${isOverdue(t) ? "is-late text-red-600 font-semibold" : ""}`}>
                <DueDate date={t.dueDate} open={t.stage.kind === "OPEN" && !t.waitingSince} />
              </td>
            </tr>
          ))}
          {transactions.length === 0 && (
            <tr><td colSpan={8} className="text-center text-neutral-500 py-10">لا توجد معاملات</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
