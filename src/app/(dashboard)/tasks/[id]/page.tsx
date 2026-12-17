// صفحة المهمة: التفاصيل، قائمة التحقق، الإنجاز وإعادة الفتح، والتعديل والإلغاء والحذف لمنشئها
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import TaskFields from "@/components/tasks/TaskFields";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, txNumber } from "@/lib/format";
import { assignableUsers, canEditTask, canSeeTask, canWorkTask } from "@/lib/task-center";
import { BUCKET_LABELS, PRIORITY_LABELS, PRIORITY_STYLES, REPEAT_LABELS, STATUS_LABELS, bucketOf, parseChecklist, taskNumber } from "@/lib/tasks";
import { riyadhToday } from "@/lib/time";
import { cancelTask, completeTask, deleteTask, reopenTask, toggleCheck, updateTask } from "../actions";

export const metadata = { title: "مهمة" };

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const t = await db.task.findUnique({
    where: { id },
    include: {
      assignee: { select: { name: true } }, createdBy: { select: { name: true } }, doneBy: { select: { name: true } },
      client: { select: { id: true, name: true } }, transaction: { select: { id: true, number: true, title: true } },
    },
  });
  if (!t) notFound();
  if (!(await canSeeTask(user, t))) redirect("/tasks");
  const edit = canEditTask(user, t), work = canWorkTask(user, t);
  const today = riyadhToday();
  const list = parseChecklist(t.checklist);
  const b = t.status === "OPEN" ? bucketOf(t.dueAt, today) : null;
  const seeClients = can(user, "clients"), seeTx = can(user, "requests");
  const users = edit ? await assignableUsers() : [];

  return (
    <div className="space-y-6">
      <PageHeader title={t.title} subtitle={`${taskNumber(t.number)} · ${STATUS_LABELS[t.status]}`}
        crumbs={[{ label: "مهامي", href: "/tasks" }, { label: taskNumber(t.number) }]}
        actions={work && t.status === "OPEN"
          ? <ActionForm action={completeTask} submitLabel="إنجاز المهمة" resetOnSuccess={false}><input type="hidden" name="id" value={t.id} /></ActionForm>
          : work && t.status === "DONE" ? <ActionForm action={reopenTask} submitLabel="إعادة فتح" resetOnSuccess={false}><input type="hidden" name="id" value={t.id} /></ActionForm> : undefined} />

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Info k="المكلّف" v={t.assignee.name} sub={t.createdById !== t.assigneeId ? `أسندها ${t.createdBy.name}` : "مهمة شخصية"} />
        <Info k="الموعد" v={t.dueAt ? formatDate(t.dueAt) : "بلا موعد"} sub={b ? BUCKET_LABELS[b] : undefined} tone={b === "overdue" ? "text-rose-700" : undefined} />
        <Info k="الأولوية" v={<span className={`rounded-full px-2 py-0.5 text-sm ring-1 ${PRIORITY_STYLES[t.priority]}`}>{PRIORITY_LABELS[t.priority]}</span>} sub={REPEAT_LABELS[t.repeat]} />
        <Info k="الحالة" v={STATUS_LABELS[t.status]} sub={t.doneAt ? `${formatDateTime(t.doneAt)}${t.doneBy ? ` · ${t.doneBy.name}` : ""}` : `أُنشئت ${formatDate(t.createdAt)}`} />
      </div>

      {(t.notes || t.transaction || t.client) && (
        <section className="card space-y-2 p-5 text-sm">
          {t.notes && <p className="whitespace-pre-line">{t.notes}</p>}
          {t.transaction && <p>المعاملة: {seeTx ? <Link href={`/requests/all/${t.transaction.id}`} prefetch={false} className="link">{txNumber(t.transaction.number)} — {t.transaction.title}</Link> : txNumber(t.transaction.number)}</p>}
          {t.client && <p>العميل: {seeClients ? <Link href={`/clients/directory/${t.client.id}`} prefetch={false} className="link">{t.client.name}</Link> : t.client.name}</p>}
        </section>
      )}

      {list.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-3 text-base font-bold">قائمة التحقق <span className="text-sm font-normal text-neutral-500">{list.filter((x) => x.d).length}/{list.length}</span></h2>
          <ul className="space-y-2">
            {list.map((c, i) => (
              <li key={i} className="flex items-center justify-between gap-3 rounded-lg bg-neutral-50 px-3 py-2 text-sm ring-1 ring-neutral-100">
                <span className={c.d ? "text-neutral-400 line-through" : ""}>{c.t}</span>
                {work && t.status === "OPEN" && (
                  <ActionForm action={toggleCheck} submitLabel={c.d ? "تراجع" : "تم"} resetOnSuccess={false} tone="success">
                    <input type="hidden" name="id" value={t.id} /><input type="hidden" name="i" value={i} />
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {edit && t.status !== "CANCELLED" && (
        <Collapsible label="تعديل المهمة">
          <ActionForm action={updateTask} submitLabel="حفظ التعديلات" resetOnSuccess={false}>
            <input type="hidden" name="id" value={t.id} />
            <TaskFields task={t} users={users} meId={user.id} txNum={t.transaction?.number} canLinkTx={seeTx} />
          </ActionForm>
        </Collapsible>
      )}
      {edit && (
        <div className="flex flex-wrap gap-3">
          {t.status === "OPEN" && <ActionForm action={cancelTask} submitLabel="إلغاء المهمة" confirm="إلغاء هذه المهمة؟" resetOnSuccess={false}><input type="hidden" name="id" value={t.id} /></ActionForm>}
          <ActionForm action={deleteTask} submitLabel="حذف المهمة نهائياً" confirm="حذف المهمة نهائياً؟" resetOnSuccess={false}><input type="hidden" name="id" value={t.id} /></ActionForm>
        </div>
      )}
    </div>
  );
}

function Info({ k, v, sub, tone }: { k: string; v: React.ReactNode; sub?: string; tone?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-neutral-500">{k}</div>
      <div className={`mt-1 font-bold ${tone ?? ""}`}>{v}</div>
      {sub && <div className="mt-0.5 text-xs text-neutral-500">{sub}</div>}
    </div>
  );
}
