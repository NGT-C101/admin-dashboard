import Link from "next/link";
import { AlarmClock, CheckCircle2, Flame, MessageSquareWarning, Timer } from "lucide-react";
import ComplaintFields from "@/components/clients/ComplaintFields";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import {
  COMPLAINT_SEVERITY_LABELS, COMPLAINT_SEVERITY_STYLES, COMPLAINT_STATUS_LABELS, COMPLAINT_STATUS_STYLES, complaintCode,
} from "@/lib/client-service-labels";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { createComplaint } from "../complaint-actions";
import type { ComplaintStatus, Prisma } from "@prisma/client";

export const metadata = { title: "شكاوى العملاء" };
type SP = { s?: string; mine?: string; clientId?: string; companyId?: string; transactionId?: string; new?: string };

export default async function ComplaintsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("clients");
  const sp = await searchParams;
  const today = riyadhToday();
  const status = sp.s === "all" ? null : sp.s && sp.s in COMPLAINT_STATUS_LABELS ? (sp.s as ComplaintStatus) : "active";
  const mine = sp.mine === "1";
  const where: Prisma.ClientComplaintWhereInput = {
    ...(status === "active" ? { status: { not: "RESOLVED" } } : status ? { status } : {}),
    ...(mine ? { assigneeId: user.id } : {}),
  };
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const [rows, open, overdue, high, resolvedMonth, resolvedAll] = await Promise.all([
    db.clientComplaint.findMany({
      where, orderBy: [{ status: "asc" }, { severity: "desc" }, { dueAt: { sort: "asc", nulls: "last" } }], take: 300,
      include: { client: { select: { id: true, name: true } }, assignee: { select: { name: true } } },
    }),
    db.clientComplaint.count({ where: { status: { not: "RESOLVED" } } }),
    db.clientComplaint.count({ where: { status: { not: "RESOLVED" }, dueAt: { lt: today } } }),
    db.clientComplaint.count({ where: { status: { not: "RESOLVED" }, severity: "HIGH" } }),
    db.clientComplaint.count({ where: { status: "RESOLVED", resolvedAt: { gte: monthStart } } }),
    db.clientComplaint.findMany({ where: { status: "RESOLVED", resolvedAt: { not: null } }, select: { createdAt: true, resolvedAt: true }, orderBy: { resolvedAt: "desc" }, take: 200 }),
  ]);
  const avg = resolvedAll.length ? Math.round((resolvedAll.reduce((s, r) => s + (r.resolvedAt!.getTime() - r.createdAt.getTime()), 0) / resolvedAll.length / DAY_MS) * 10) / 10 : null;
  const edit = can(user, "clients", "EDIT");
  const opts = edit ? await Promise.all([
    db.client.findMany({ where: { archivedAt: null }, select: { id: true, name: true, companies: { select: { id: true, name: true }, orderBy: { name: "asc" } } }, orderBy: { name: "asc" } }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]) : null;
  const href = (o: Partial<SP>) => `/clients/complaints?${new URLSearchParams(Object.entries({ s: sp.s, mine: mine ? "1" : undefined, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`;

  return (
    <div className="space-y-6">
      <PageHeader title="شكاوى العملاء" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "الشكاوى" }]} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="شكاوى مفتوحة" value={open} icon={MessageSquareWarning} />
        <Kpi label="متأخرة عن موعدها" value={overdue} icon={AlarmClock} tone={overdue ? "text-rose-300" : "text-white"} />
        <Kpi label="عالية الأهمية" value={high} icon={Flame} tone={high ? "text-amber-300" : "text-white"} />
        <Kpi label="حُلّت هذا الشهر" value={resolvedMonth} icon={CheckCircle2} tone="text-emerald-300" />
        <Kpi label="متوسط مدة الحل (يوم)" value={avg ?? "—"} icon={Timer} />
      </div>

      {edit && opts && (
        <Collapsible label="تسجيل شكوى جديدة" defaultOpen={!!sp.new || !!sp.clientId}>
          <ActionForm action={createComplaint} submitLabel="تسجيل الشكوى">
            <ComplaintFields clients={opts[0]} users={opts[1]} clientId={sp.clientId} companyId={sp.companyId} transactionId={sp.transactionId} />
          </ActionForm>
        </Collapsible>
      )}

      <div className="flex flex-wrap gap-2">
        <Link href={href({ s: undefined })} className={chip(status === "active")}>غير المحلولة</Link>
        {(Object.keys(COMPLAINT_STATUS_LABELS) as ComplaintStatus[]).map((k) => <Link key={k} href={href({ s: k })} className={chip(status === k)}>{COMPLAINT_STATUS_LABELS[k]}</Link>)}
        <Link href={href({ s: "all" })} className={chip(status === null)}>الكل</Link>
        <Link href={href({ mine: mine ? undefined : "1" })} className={chip(mine)}>المسندة إليّ</Link>
      </div>

      {rows.length === 0 ? <div className="card p-8 text-center text-neutral-500">لا توجد شكاوى هنا ✅</div> : (
        <div className="card overflow-x-auto">
          <table className="table min-w-[760px]">
            <thead><tr><th>الرقم</th><th>الموضوع</th><th>العميل</th><th>الأهمية</th><th>الحالة</th><th>المسؤول</th><th>موعد الحل</th></tr></thead>
            <tbody>
              {rows.map((c) => {
                const late = c.status !== "RESOLVED" && c.dueAt && c.dueAt < today;
                return (
                  <tr key={c.id}>
                    <td dir="ltr" className="text-right"><Link href={`/clients/complaints/${c.id}`} className="link">{complaintCode(c.number)}</Link></td>
                    <td><Link href={`/clients/complaints/${c.id}`} className="font-medium hover:underline">{c.subject}</Link></td>
                    <td><Link href={`/clients/directory/${c.client.id}`} className="link">{c.client.name}</Link></td>
                    <td><Badge className={COMPLAINT_SEVERITY_STYLES[c.severity]}>{COMPLAINT_SEVERITY_LABELS[c.severity]}</Badge></td>
                    <td><Badge className={COMPLAINT_STATUS_STYLES[c.status]}>{COMPLAINT_STATUS_LABELS[c.status]}</Badge></td>
                    <td>{c.assignee?.name ?? <span className="text-rose-600">غير مسند</span>}</td>
                    <td className={late ? "font-semibold text-rose-600" : ""}>{formatDate(c.dueAt)}{late && " (متأخرة)"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
