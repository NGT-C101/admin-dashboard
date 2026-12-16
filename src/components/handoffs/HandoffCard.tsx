// بطاقة «الإسناد بين الإدارات» في صفحة المعاملة: الإسنادات المفتوحة والسابقة + نموذج إسناد جديد
import Link from "next/link";
import { Network } from "lucide-react";
import type { HandoffKind, HandoffStatus } from "@prisma/client";
import HandoffForm from "@/components/handoffs/HandoffForm";
import Badge from "@/components/ui/Badge";
import { formatDate } from "@/lib/format";
import { type DirSection, HANDOFF_KIND_LABELS, HANDOFF_STATUS_LABELS, HANDOFF_STATUS_STYLES, handoffNumber } from "@/lib/handoff-labels";

export type CardHandoff = {
  id: string; number: number; kind: HandoffKind; status: HandoffStatus; task: string | null; result: string | null; dueDate: Date | null;
  createdAt: Date; section: { name: string }; unit: { name: string } | null; assignee: { name: string } | null; createdBy: { name: string };
};

export default function HandoffCard({ txId, handoffs, sections, canCreate, canTransfer, assigneeId, today }: {
  txId: string; handoffs: CardHandoff[]; sections: DirSection[] | null;
  canCreate: boolean; canTransfer: boolean; assigneeId: string | null; today: Date;
}) {
  if (!canCreate && handoffs.length === 0) return null;
  const open = handoffs.filter((h) => h.status === "OPEN");
  const past = handoffs.filter((h) => h.status !== "OPEN");
  const Row = ({ h }: { h: CardHandoff }) => (
    <li className="rounded-xl border border-neutral-200 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/handoffs/${h.id}`} className="link font-semibold" dir="ltr">{handoffNumber(h.number)}</Link>
        <span className="text-xs text-neutral-500">{HANDOFF_KIND_LABELS[h.kind]}</span>
        <Badge className={`ms-auto ${HANDOFF_STATUS_STYLES[h.status]}`}>{HANDOFF_STATUS_LABELS[h.status]}</Badge>
      </div>
      <div className="mt-1 font-semibold">{h.section.name}{h.unit && ` / ${h.unit.name}`}</div>
      <div className="text-xs text-neutral-600">{h.assignee ? `لدى ${h.assignee.name}` : "في وارد الإدارة — لم يُستلم بعد"} · من {h.createdBy.name}</div>
      {h.task && <div className="mt-1 line-clamp-2 whitespace-pre-line text-neutral-700">{h.task}</div>}
      {h.status === "OPEN" && h.dueDate && (
        <div className={`mt-1 text-xs ${h.dueDate < today ? "font-semibold text-rose-700" : "text-neutral-500"}`}>{h.dueDate < today ? "متأخر — " : ""}الموعد: {formatDate(h.dueDate)}</div>
      )}
      {h.result && <div className="mt-1 line-clamp-2 text-xs text-neutral-600">النتيجة: {h.result}</div>}
    </li>
  );
  return (
    <div className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><Network size={16} aria-hidden="true" /> الإسناد بين الإدارات</h2>
      {handoffs.length === 0 && <div className="mt-2 text-sm text-neutral-500">حوّل المعاملة لإدارة أخرى، أو اطلب منها مهمة (فاتورة، خطاب، تفعيل حساب…) والمعاملة تبقى معك.</div>}
      {open.length > 0 && <ul className="mt-3 space-y-2">{open.map((h) => <Row key={h.id} h={h} />)}</ul>}
      {past.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer select-none text-xs font-medium text-neutral-600">الإسنادات السابقة ({past.length})</summary>
          <ul className="mt-2 space-y-2">{past.map((h) => <Row key={h.id} h={h} />)}</ul>
        </details>
      )}
      {canCreate && sections && (
        <details className="mt-3 border-t border-neutral-100 pt-3">
          <summary className="cursor-pointer select-none text-sm font-medium">+ إسناد لإدارة</summary>
          <HandoffForm txId={txId} sections={sections} canTransfer={canTransfer} assigneeId={assigneeId} />
        </details>
      )}
    </div>
  );
}
