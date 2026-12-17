// مركز المهام: كل ما ينتظرني من كل الأقسام في قائمة واحدة بالاستحقاق، ومهامي العامة، وما أسندته لغيري، وفريقي
import Link from "next/link";
import { AlarmClock, CalendarCheck, CalendarDays, Send } from "lucide-react";
import TaskFields from "@/components/tasks/TaskFields";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { TASK_SELECT, assignableUsers, myItems, taskItem, teamSummary } from "@/lib/task-center";
import { BUCKET_LABELS, BUCKET_ORDER, PRIORITY_LABELS, PRIORITY_STYLES, SOURCE_LABELS, SOURCE_ORDER, STATUS_LABELS, bucketOf, groupItems, taskNumber, type Item, type Source } from "@/lib/tasks";
import { riyadhToday } from "@/lib/time";
import { completeTask, createTask } from "./actions";

export const metadata = { title: "مهامي" };
export const dynamic = "force-dynamic";

const TABS = [
  { k: "mine", label: "ما ينتظرني" },
  { k: "sent", label: "أسندتُها لغيري" },
  { k: "team", label: "فريقي" },
  { k: "done", label: "المنجزة" },
] as const;
type Tab = (typeof TABS)[number]["k"];
const BUCKET_TONE = { overdue: "text-rose-700", today: "text-amber-700", week: "text-navy-800", later: "text-neutral-600", none: "text-neutral-500" } as const;

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ tab?: string; src?: string; new?: string; tx?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = riyadhToday();
  const team = await teamSummary(user, today);
  const tabs = TABS.filter((t) => t.k !== "team" || team.length);
  const tab: Tab = tabs.some((t) => t.k === sp.tab) ? (sp.tab as Tab) : "mine";
  const [items, users, sentOpen] = await Promise.all([
    myItems(user),
    assignableUsers(),
    db.task.count({ where: { createdById: user.id, assigneeId: { not: user.id }, status: "OPEN" } }),
  ]);
  const late = items.filter((i) => bucketOf(i.due, today) === "overdue").length;
  const now = items.filter((i) => bucketOf(i.due, today) === "today").length;
  const week = items.filter((i) => bucketOf(i.due, today) === "week").length;
  const q = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams(Object.entries({ tab: tab === "mine" ? undefined : tab, src: sp.src, ...p }).filter(([, v]) => v) as [string, string][]);
    const s = u.toString();
    return s ? `?${s}` : "?";
  };

  return (
    <div className="space-y-6">
      <PageHeader title="مهامي" subtitle="كل ما ينتظرك من الأقسام في مكان واحد: مهامك، ومعاملاتك، ومتابعات العملاء، والإسناد، والصفقات، وغيرها"
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "مهامي" }]} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi label="متأخرة" value={late} tone={late ? "text-rose-300" : "text-white"} icon={AlarmClock} />
        <Kpi label="اليوم" value={now} tone={now ? "text-gold-300" : "text-white"} icon={CalendarCheck} />
        <Kpi label="خلال 7 أيام" value={week} icon={CalendarDays} />
        <Kpi label="أسندتُها ولم تُنجز" value={sentOpen} icon={Send} />
      </div>

      <Collapsible label="مهمة جديدة" defaultOpen={sp.new === "1"}>
        <ActionForm action={createTask} submitLabel="إضافة المهمة">
          <TaskFields users={users} meId={user.id} canLinkTx={can(user, "requests")} txRef={sp.tx?.slice(0, 40)} />
        </ActionForm>
      </Collapsible>

      <nav className="flex flex-wrap gap-1 text-sm" aria-label="عرض المهام">
        {tabs.map((t) => (
          <Link key={t.k} href={q({ tab: t.k === "mine" ? undefined : t.k, src: undefined })} prefetch={false} aria-current={tab === t.k ? "page" : undefined}
            className={`rounded-full px-4 py-1.5 ${tab === t.k ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`}>{t.label}</Link>
        ))}
      </nav>

      {tab === "mine" && <Mine items={items} today={today} src={sp.src as Source | undefined} q={q} />}
      {tab === "sent" && <Sent userId={user.id} today={today} />}
      {tab === "team" && <Team rows={team} />}
      {tab === "done" && <Done userId={user.id} />}
    </div>
  );
}

function Mine({ items, today, src, q }: { items: Item[]; today: Date; src?: Source; q: (p: Record<string, string | undefined>) => string }) {
  const counts = new Map<Source, number>();
  for (const i of items) counts.set(i.source, (counts.get(i.source) ?? 0) + 1);
  const shown = src ? items.filter((i) => i.source === src) : items;
  const groups = groupItems(shown, today);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1 text-xs">
        <Link href={q({ src: undefined })} prefetch={false} className={`rounded-full px-3 py-1 ${!src ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`}>الكل ({items.length})</Link>
        {SOURCE_ORDER.filter((s) => counts.get(s)).map((s) => (
          <Link key={s} href={q({ src: s })} prefetch={false} className={`rounded-full px-3 py-1 ${src === s ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`}>{SOURCE_LABELS[s]} ({counts.get(s)})</Link>
        ))}
      </div>
      {shown.length === 0 && <p className="card p-6 text-center text-sm text-neutral-500">لا شيء ينتظرك الآن.</p>}
      {BUCKET_ORDER.map((b) => {
        const rows = groups.get(b)!;
        if (!rows.length) return null;
        const cap = b === "none" ? 40 : 150;
        return (
          <section key={b} className="card overflow-hidden" aria-label={BUCKET_LABELS[b]}>
            <h2 className={`flex items-center gap-2 px-5 pt-4 text-base font-bold ${BUCKET_TONE[b]}`}>{BUCKET_LABELS[b]} <span className="rounded-full bg-neutral-100 px-2 text-xs text-neutral-600">{rows.length}</span></h2>
            <ul className="divide-y divide-neutral-100 px-2 py-2">
              {rows.slice(0, cap).map((i) => <Row key={i.key} i={i} late={b === "overdue"} />)}
            </ul>
            {rows.length > cap && <p className="px-5 pb-3 text-xs text-neutral-500">يُعرض أول {cap} — صفِّ بالمصدر لرؤية الباقي.</p>}
          </section>
        );
      })}
    </div>
  );
}

function Row({ i, late }: { i: Item; late: boolean }) {
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <span className="w-24 shrink-0 text-[11px] text-neutral-500">{SOURCE_LABELS[i.source]}</span>
      <span className="min-w-0 flex-1">
        <Link href={i.href} prefetch={false} className="block truncate font-medium hover:underline">{i.title}</Link>
        <span className="block truncate text-xs text-neutral-500">
          {i.sub}{i.progress ? ` · ${i.progress.done}/${i.progress.total} بنود` : ""}
        </span>
      </span>
      {i.priority && i.priority !== "NORMAL" && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ring-1 ${PRIORITY_STYLES[i.priority]}`}>{PRIORITY_LABELS[i.priority]}</span>}
      {i.due && <span className={`shrink-0 text-xs tabular-nums ${late ? "font-semibold text-rose-700" : "text-neutral-500"}`}>{formatDate(i.due)}</span>}
      {i.taskId && (
        <ActionForm action={completeTask} submitLabel="إنجاز" resetOnSuccess={false} className="shrink-0">
          <input type="hidden" name="id" value={i.taskId} />
        </ActionForm>
      )}
    </li>
  );
}

async function Sent({ userId, today }: { userId: string; today: Date }) {
  const tasks = await db.task.findMany({ where: { createdById: userId, assigneeId: { not: userId }, status: "OPEN" }, select: TASK_SELECT, orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }] });
  if (!tasks.length) return <p className="card p-6 text-center text-sm text-neutral-500">لم تُسند مهاماً مفتوحة لأحد.</p>;
  return (
    <section className="card overflow-hidden">
      <ul className="divide-y divide-neutral-100 px-2 py-2">
        {tasks.map((t) => <Row key={t.id} i={{ ...taskItem(t, userId), taskId: undefined }} late={bucketOf(t.dueAt, today) === "overdue"} />)}
      </ul>
    </section>
  );
}

function Team({ rows }: { rows: Awaited<ReturnType<typeof teamSummary>> }) {
  return (
    <section className="card overflow-x-auto">
      <table className="w-full min-w-[32rem] text-sm">
        <thead className="bg-neutral-50 text-xs text-neutral-500">
          <tr><th className="p-3 text-start">الموظف</th><th className="p-3 text-end">مهام مفتوحة</th><th className="p-3 text-end">منها متأخرة</th><th className="p-3 text-end">معاملات مفتوحة</th><th className="p-3 text-end">منها متأخرة</th></tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {rows.map((r) => (
            <tr key={r.userId}>
              <td className="p-3">{r.name}</td>
              <td className="p-3 text-end tabular-nums">{r.tasks}</td>
              <td className={`p-3 text-end tabular-nums ${r.tasksLate ? "font-semibold text-rose-700" : ""}`}>{r.tasksLate}</td>
              <td className="p-3 text-end tabular-nums">{r.txs}</td>
              <td className={`p-3 text-end tabular-nums ${r.txsLate ? "font-semibold text-rose-700" : ""}`}>{r.txsLate}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

async function Done({ userId }: { userId: string }) {
  const tasks = await db.task.findMany({
    where: { status: { in: ["DONE", "CANCELLED"] }, OR: [{ assigneeId: userId }, { createdById: userId }] },
    orderBy: { updatedAt: "desc" }, take: 50,
    select: { id: true, number: true, title: true, status: true, doneAt: true, updatedAt: true, assignee: { select: { name: true } } },
  });
  if (!tasks.length) return <p className="card p-6 text-center text-sm text-neutral-500">لا مهام منجزة بعد.</p>;
  return (
    <section className="card overflow-hidden">
      <ul className="divide-y divide-neutral-100 px-2 py-2">
        {tasks.map((t) => (
          <li key={t.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
            <span className="min-w-0 flex-1"><Link href={`/tasks/${t.id}`} prefetch={false} className="block truncate hover:underline">{t.title}</Link><span className="text-xs text-neutral-500">{taskNumber(t.number)} · {t.assignee.name}</span></span>
            <span className={`text-xs ${t.status === "DONE" ? "text-emerald-700" : "text-neutral-500"}`}>{STATUS_LABELS[t.status]} {formatDate(t.doneAt ?? t.updatedAt)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
