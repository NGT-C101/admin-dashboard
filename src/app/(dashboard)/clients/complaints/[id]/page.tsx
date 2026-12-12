import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import {
  COMPLAINT_SEVERITY_LABELS, COMPLAINT_SEVERITY_STYLES, COMPLAINT_STATUS_LABELS, COMPLAINT_STATUS_STYLES, complaintCode,
} from "@/lib/client-service-labels";
import { db } from "@/lib/db";
import { dateInputValue, formatDate, formatDateTime, txNumber } from "@/lib/format";
import { riyadhToday } from "@/lib/time";
import { deleteComplaint, updateComplaint } from "../../complaint-actions";
import FawziComplaintCard from "@/components/FawziComplaintCard";
import { whatsappLink } from "@/lib/clients";
import { fawziOn } from "@/lib/fawzi-settings";

export default async function ComplaintPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSection("clients");
  const { id } = await params;
  const c = await db.clientComplaint.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, name: true, phone: true } }, transaction: { select: { id: true, number: true, title: true } },
      assignee: { select: { name: true } }, createdBy: { select: { name: true } },
    },
  });
  if (!c) notFound();
  const [company, users] = await Promise.all([
    c.companyId ? db.company.findUnique({ where: { id: c.companyId }, select: { id: true, name: true } }) : null,
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const late = c.status !== "RESOLVED" && c.dueAt && c.dueAt < riyadhToday();
  const info: [string, React.ReactNode][] = [
    ["العميل", <Link key="c" href={`/clients/directory/${c.client.id}`} className="link">{c.client.name}</Link>],
    ["الشركة", company && <Link key="co" href={`/clients/companies/${company.id}`} className="link">{company.name}</Link>],
    ["المعاملة", c.transaction && <Link key="t" href={`/requests/all/${c.transaction.id}`} className="link">{txNumber(c.transaction.number)} — {c.transaction.title}</Link>],
    ["وردت عبر", c.channel],
    ["المسؤول", c.assignee?.name ?? "غير مسند"],
    ["موعد الحل", c.dueAt && <span key="d" className={late ? "font-semibold text-rose-600" : ""}>{formatDate(c.dueAt)}{late && " (متأخرة)"}</span>],
    ["سجّلها", `${c.createdBy.name} — ${formatDateTime(c.createdAt)}`],
    ["تاريخ الحل", c.resolvedAt && formatDateTime(c.resolvedAt)],
  ];

  return (
    <div className="space-y-6">
      <PageHeader title={c.subject} crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "الشكاوى", href: "/clients/complaints" }, { label: complaintCode(c.number) }]}
        actions={<div className="flex flex-wrap gap-2">
          <Badge className={COMPLAINT_SEVERITY_STYLES[c.severity]}>أهمية {COMPLAINT_SEVERITY_LABELS[c.severity]}</Badge>
          <Badge className={COMPLAINT_STATUS_STYLES[c.status]}>{COMPLAINT_STATUS_LABELS[c.status]}</Badge>
        </div>} />
      <div className="card space-y-4 p-5">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {info.map(([l, v]) => <div key={l}><dt className="text-xs text-neutral-500">{l}</dt><dd className="font-medium">{v || "—"}</dd></div>)}
        </dl>
        {c.details && <p className="whitespace-pre-line border-t border-neutral-100 pt-4 text-sm text-neutral-700">{c.details}</p>}
        {c.resolution && <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800"><b>الحل:</b> <span className="whitespace-pre-line">{c.resolution}</span></div>}
      </div>
      {(await fawziOn()) && <FawziComplaintCard id={c.id} waBase={whatsappLink(c.client.phone)} />}
      {can(user, "clients", "EDIT") && (
        <div className="card space-y-3 p-5">
          <h2 className="font-semibold">تحديث المعالجة</h2>
          <ActionForm action={updateComplaint} submitLabel="حفظ" resetOnSuccess={false}>
            <input type="hidden" name="id" value={c.id} />
            <FieldGrid>
              <Field label="الحالة">
                <select name="status" defaultValue={c.status} className="input">
                  {Object.entries(COMPLAINT_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </Field>
              <Field label="الأهمية">
                <select name="severity" defaultValue={c.severity} className="input">
                  {Object.entries(COMPLAINT_SEVERITY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </Field>
              <Field label="المسؤول">
                <select name="assigneeId" defaultValue={c.assigneeId ?? ""} className="input">
                  <option value="">غير مسند</option>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </Field>
              <Field label="موعد الحل"><DateField name="dueAt" defaultValue={dateInputValue(c.dueAt)} /></Field>
              <Field label="ما تم لحل الشكوى (مطلوب عند الإغلاق)" wide>
                <textarea name="resolution" rows={3} maxLength={3000} defaultValue={c.resolution ?? ""} className="input" />
              </Field>
            </FieldGrid>
          </ActionForm>
        </div>
      )}
      {can(user, "clients", "MANAGE") && (
        <ConfirmForm action={deleteComplaint} fields={{ id: c.id }} confirm={`حذف الشكوى ${complaintCode(c.number)} نهائياً؟`} label="حذف الشكوى" />
      )}
    </div>
  );
}
