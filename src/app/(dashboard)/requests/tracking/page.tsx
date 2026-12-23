// لوحة المتابعة (Kanban): كل مرحلة عمود ومعه المكتملة حديثاً، بالسحب والإفلات على الكمبيوتر و«نقل إلى» على الجوال
import Link from "next/link";
import { BarChart3, Building2, CalendarDays, CheckCircle2, ChevronsUp, ClipboardList, Clock, Columns3, Filter, Flag, Layers, Layers3, Network, Sheet, Trash2, Plus, Search, SignalMedium, Sparkles, UserRound, Users, Zap } from "lucide-react";
import type { Prisma, TxPriority } from "@prisma/client";
import EmployeeAvatar, { photoUrl } from "@/components/EmployeeAvatar";
import GovLogo from "@/components/clients/GovLogo";
import GetSelect from "@/components/tower/GetSelect";
import { BoardDnd, DragCard, DropColumn, MoveSelect } from "@/components/BoardDnd";
import { StuckBadge, WaitingBadge } from "@/components/TxWorkflow";
import { ConfidentialBadge } from "@/components/ui/TxFlags";
import { can, requireSection } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { logoUrl } from "@/lib/crm";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import DueDate from "@/components/ui/DueDate";
import { entityGov } from "@/lib/gov-logos";
import { initials } from "@/lib/hr";
import { stageColor } from "@/lib/stage-colors";
import { stageHex, stageIcon } from "@/lib/stage-icons";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { PRIORITY_LABELS, visibleTxWhere } from "@/lib/transactions";
import { txProgress } from "@/lib/tx-tower";
import { daysSince, stuckLevel } from "@/lib/tx-workflow";
import { txRefWhere } from "@/lib/tx-number";

export const metadata = { title: "لوحة المتابعة" };

const PRIO: Record<TxPriority, { cls: string; Icon: typeof Zap }> = {
  URGENT: { cls: "border-[#e5484d]/60 bg-[#e5484d]/15 text-[#ff9a9d]", Icon: Zap },
  HIGH: { cls: "border-[#e76624]/60 bg-[#e76624]/15 text-[#f5b48f]", Icon: ChevronsUp },
  NORMAL: { cls: "border-[#c9a45c]/50 bg-[#c9a45c]/12 text-[#f0d08a]", Icon: SignalMedium },
};
const DONE_DAYS = 14;
// عناوين جدول القائمة: لكل عمود أيقونة ولون من globals.css (.tx-h-*) — الترتيب ثابت
const HEADS = [
  { k: "no", label: "رقم المعاملة", Icon: ClipboardList },
  { k: "title", label: "المعاملة", Icon: Layers },
  { k: "company", label: "الشركة", Icon: Building2 },
  { k: "entity", label: "الجهة", Icon: Network },
  { k: "stage", label: "المرحلة", Icon: Layers3 },
  { k: "prio", label: "الأولوية", Icon: Flag },
  { k: "person", label: "المسؤول", Icon: UserRound },
  { k: "pct", label: "الإنجاز", Icon: BarChart3 },
  { k: "due", label: "الموعد", Icon: CalendarDays },
] as const;
// المتأخرة: جارية تجاوزت موعدها وليست بانتظار العميل
const isOverdue = (t: { dueDate: Date | null; waitingSince: Date | null; stage: { kind: string } }) => !!t.dueDate && t.stage.kind === "OPEN" && !t.waitingSince && t.dueDate < new Date();

type SP = { mine?: string; q?: string; client?: string; priority?: string; entity?: string; assignee?: string; view?: string; empty?: string };

export default async function TrackingPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("requests");
  const sp = await searchParams;
  const edit = can(user, "requests", "EDIT");
  const view = sp.view === "list" ? "list" : "board";
  const q = sp.q?.trim().slice(0, 80) ?? "";
  const tw = q ? txRefWhere(q) : null;
  const priority = ["URGENT", "HIGH", "NORMAL"].includes(sp.priority ?? "") ? (sp.priority as TxPriority) : undefined;

  const filters: Prisma.TransactionWhereInput[] = [
    visibleTxWhere(user),
    sp.mine ? { assigneeId: user.id } : sp.assignee ? { assigneeId: sp.assignee } : {},
    sp.client ? { company: { clientId: sp.client } } : {},
    priority ? { priority } : {},
    sp.entity ? { govEntityId: sp.entity } : {},
    q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { company: { name: { contains: q, mode: "insensitive" } } }, ...(tw ? [tw] : [])] } : {},
  ];
  const where: Prisma.TransactionWhereInput = { AND: filters };
  const today = riyadhToday();
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));

  const [stages, txs, doneStage, clients, entities, people, doneMonth] = await Promise.all([
    db.stage.findMany({ where: { kind: "OPEN" }, orderBy: { order: "asc" } }),
    db.transaction.findMany({
      where: { AND: [where, { OR: [{ stage: { kind: "OPEN" } }, { stage: { kind: "DONE" }, stageChangedAt: { gte: new Date(Date.now() - DONE_DAYS * DAY_MS) } }] }] },
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }], take: 1500,
      select: {
        id: true, number: true, title: true, priority: true, dueDate: true, confidential: true, waitingSince: true, stageChangedAt: true, acceptedAt: true, stageId: true, createdAt: true,
        stage: { select: { kind: true, order: true, maxDays: true, name: true } },
        company: { select: { name: true } }, govEntity: { select: { name: true } }, steps: { select: { doneAt: true } },
        assignee: { select: { name: true, employee: { select: { id: true, photoKey: true, photoUpdatedAt: true } } } },
      },
    }),
    db.stage.findFirst({ where: { kind: "DONE", active: true }, orderBy: { order: "asc" } }),
    db.client.findMany({ where: { archivedAt: null, companies: { some: { transactions: { some: visibleTxWhere(user) } } } }, orderBy: { name: "asc" }, take: 500, select: { id: true, name: true, logoKey: true, logoUpdatedAt: true } }),
    db.govEntity.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.user.findMany({ where: { active: true, assignedTransactions: { some: { stage: { kind: "OPEN" } } } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.transaction.count({ where: { AND: [where, { stage: { kind: "DONE" }, stageChangedAt: { gte: monthStart } }] } }),
  ]);
  const client = clients.find((c) => c.id === sp.client) ?? null;
  const logo = client ? logoUrl("client", client) : null;
  const openOrders = stages.filter((s) => s.active).map((s) => s.order);
  const open = txs.filter((t) => t.stage.kind === "OPEN");
  const done = txs.filter((t) => t.stage.kind === "DONE").sort((a, b) => b.stageChangedAt.getTime() - a.stageChangedAt.getTime()).slice(0, 30);
  const firstStage = stages.find((s) => s.active);
  const overdue = open.filter((t) => isOverdue(t)).length;
  const kpis = [
    { label: "الجارية", n: open.length, Icon: Layers, color: "#e7cf95" },
    { label: "جديدة", n: open.filter((t) => t.stageId === firstStage?.id).length, Icon: Plus, color: "#c9a45c" },
    { label: "متأخرة", n: overdue, Icon: Clock, color: "#e76624" },
    { label: "بانتظار العميل", n: open.filter((t) => t.waitingSince).length, Icon: Users, color: "#d28e05" },
    { label: "مكتملة هذا الشهر", n: doneMonth, Icon: CheckCircle2, color: "#00a888" },
  ];
  const cols = stages.filter((s) => s.active || open.some((t) => t.stageId === s.id))
    .map((s) => ({ s, list: open.filter((t) => t.stageId === s.id) }))
    .filter((c) => !sp.empty || c.list.length);
  const totals = new Map((await db.transaction.groupBy({ by: ["stageId"], where: { stageId: { in: stages.filter((s) => s.wipLimit).map((s) => s.id) } }, _count: true })).map((g) => [g.stageId, g._count]));
  const moveTargets = [...stages.filter((s) => s.active), ...(doneStage ? [doneStage] : [])].map((s) => ({ id: s.id, name: s.name }));

  const keep = { mine: sp.mine, q: q || undefined, client: sp.client, priority: sp.priority, entity: sp.entity, assignee: sp.assignee, view: view === "list" ? "list" : undefined, empty: sp.empty };
  const href = (o: Partial<SP>) => {
    const p = new URLSearchParams(Object.entries({ ...keep, ...o }).filter((e): e is [string, string] => !!e[1]));
    const s = p.toString();
    return `/requests/tracking${s ? `?${s}` : ""}`;
  };
  const filtered = !!(sp.mine || q || sp.client || sp.priority || sp.entity || sp.assignee);
  const filterCount = [sp.priority, sp.entity, sp.assignee, sp.empty].filter(Boolean).length;

  type T = (typeof txs)[number];
  const Card = ({ t, color }: { t: T; color: string }) => {
    const late = t.stage.kind === "OPEN" && isOverdue(t);
    const stuck = t.stage.kind === "OPEN" && stuckLevel(t) > 0;
    const pct = txProgress(t, openOrders);
    const P = PRIO[t.priority];
    const emp = t.assignee?.employee;
    return (
      <Link href={`/requests/all/${t.id}`}
        className={`block rounded-2xl border bg-[var(--nx-card-2)] p-3 text-[var(--nx-fg)] shadow-[0_6px_16px_rgba(0,0,0,0.18)] transition hover:border-[#c9a45c]/70 ${late ? "border-[#e76624]/70" : stuck ? "border-[#d28e05]/60" : "border-[var(--nx-line)]"} ${t.waitingSince ? "opacity-80" : ""}`}>
        <div className="flex items-center justify-between gap-2">
          {t.stage.kind === "DONE"
            ? <span className="inline-flex items-center gap-1 rounded-md border border-[#00a888]/60 bg-[#00a888]/15 px-1.5 py-0.5 text-[11px] font-semibold text-[#7fe0c8]"><CheckCircle2 size={12} aria-hidden="true" /> مكتملة</span>
            : <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${P.cls}`}><P.Icon size={12} aria-hidden="true" /> {PRIORITY_LABELS[t.priority]}</span>}
          <span className="nx-num text-xs text-[var(--nx-muted)]" dir="ltr">{txNumber(t.number)}</span>
        </div>
        <div className="mt-2 flex items-start gap-2.5">
          <GovLogo gov={entityGov(t.govEntity?.name)} size={34} />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold leading-snug">{t.title}</p>
            <p className="truncate text-xs text-[var(--nx-muted)]">{t.govEntity?.name ?? t.company.name}</p>
          </div>
        </div>
        {(t.confidential || t.waitingSince || stuck) && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {t.confidential && <ConfidentialBadge />}
            {t.waitingSince && t.stage.kind === "OPEN" && <WaitingBadge since={t.waitingSince} />}
            {stuck && <StuckBadge days={daysSince(t.stageChangedAt)} />}
          </div>
        )}
        <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
          <span className="flex min-w-0 items-center gap-1.5">
            {t.assignee ? <EmployeeAvatar name={t.assignee.name} size="sm" photo={emp ? photoUrl(emp) : null} /> : <span className="grid size-8 place-items-center rounded-full border border-dashed border-[var(--nx-line)] text-[var(--nx-faint)]">؟</span>}
            <span className="min-w-0">
              <span className="block truncate font-semibold">{t.assignee?.name ?? "بلا مسؤول"}</span>
              {t.assignee && !t.acceptedAt && t.stage.kind === "OPEN" && <span className="block text-[10.5px] text-[#f0cf80]">بانتظار الاستلام</span>}
            </span>
          </span>
          <span className={`flex shrink-0 items-center gap-1 ${late ? "font-bold text-[#f5b48f]" : "text-[var(--nx-muted)]"}`}>
            {t.stage.kind === "DONE" ? <CheckCircle2 size={13} className="text-[#00a888]" aria-hidden="true" /> : <CalendarDays size={13} aria-hidden="true" />}
            <span className="nx-num">{t.stage.kind === "DONE" ? formatDate(t.stageChangedAt) : t.dueDate ? formatDate(t.dueDate) : "—"}</span>
          </span>
        </div>
        {t.stage.kind === "OPEN" && t.dueDate && (() => {
          // شريط الموعد: كم استُهلك من المدة بين فتح المعاملة وموعدها (أخضر ← ذهبي ← برتقالي)
          const span = Math.max(1, t.dueDate.getTime() - t.createdAt.getTime());
          const used = Math.max(0, Math.min(100, ((Date.now() - t.createdAt.getTime()) / span) * 100));
          const tone = late ? "late" : used >= 75 ? "near" : "ok";
          return <span className={`kb-due kb-due-${tone}`} title={late ? "تجاوزت موعدها" : `استُهلك ${Math.round(used)}% من المدة حتى الموعد`}><i style={{ width: `${late ? 100 : used}%` }} /></span>;
        })()}
        <div className="mt-2.5 flex items-center gap-2">
          <span className="nx-num w-9 text-xs font-bold">{pct}%</span>
          <span className="h-1.5 flex-1 rounded-full bg-[var(--nx-line)]"><span className="block h-full rounded-full" style={{ width: `${pct}%`, background: color }} /></span>
        </div>
      </Link>
    );
  };

  return (
    <div className="nx space-y-4">
      <header className="shell-dark relative overflow-hidden rounded-[22px] border border-[#c9a45c]/30 bg-[#0d1b2a] text-[#eef2f1] shadow-[0_14px_40px_rgba(0,0,0,0.35)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BRAND.skyline} alt="" aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 h-full w-full object-cover object-left-bottom opacity-80 sm:w-[60%] [mask-image:linear-gradient(to_left,transparent,black_45%)]" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#0d1b2a] via-[#0d1b2a]/85 to-[#0d1b2a]/20" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-l from-transparent via-[#e7cf95] to-transparent" />
        <div className="relative flex flex-wrap items-center gap-4 p-4 sm:p-5">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl border border-[#c9a45c]/60 text-[#e7cf95]"><Columns3 size={28} aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <nav className="mb-0.5 text-xs text-[#b8c4ce]"><Link href="/requests/all" className="hover:underline">المعاملات</Link> ‹ لوحة المتابعة</nav>
            <h1 className="text-2xl font-extrabold sm:text-[28px]">لوحة إدارة المعاملات</h1>
            <p className="text-sm text-[#b8c4ce]">{client ? client.name : "كل العملاء"} · بالسحب والإفلات بين المراحل</p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
            {client && (
              <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-[#c9a45c]/50 bg-[#13243a]">
                {logo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={logo} alt={client.name} className="size-full bg-white object-contain p-1" />
                  : <span className="text-lg font-bold text-[#e7cf95]">{initials(client.name)}</span>}
              </span>
            )}
            <GetSelect name="client" value={client?.id ?? ""} label="العميل" keep={{ ...keep, client: undefined }} className="min-w-0 flex-1 sm:w-64 sm:flex-none"
              options={[["", "كل العملاء"], ...clients.map((c): [string, string] => [c.id, c.name])]} />
          </div>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {kpis.map((k) => (
          <div key={k.label} className="flex items-center gap-3 rounded-2xl border border-[var(--nx-line)] bg-[var(--nx-card)] p-3.5 last:col-span-2 sm:last:col-span-1">
            <span className="grid size-11 shrink-0 place-items-center rounded-full" style={{ background: `${k.color}22`, color: k.color }}><k.Icon size={22} aria-hidden="true" /></span>
            <span className="min-w-0">
              <span className="block truncate text-sm text-[var(--nx-muted)]">{k.label}</span>
              <span className="nx-num block text-[26px] font-bold leading-tight" style={{ color: k.color === "#e7cf95" ? "var(--nx-fg)" : k.color }}>{k.n}</span>
            </span>
          </div>
        ))}
      </div>

      <div className={view === "list" ? "tx-shell" : "contents"}>
      {/* شريط الأدوات */}
      <div className="tx-toolbar">
        {edit && <Link href={`/requests/all/new${client ? `?clientId=${client.id}` : ""}`} className="tx-btn-gold"><Plus size={18} aria-hidden="true" /> معاملة جديدة</Link>}
        <form method="get" className="tx-search">
          {Object.entries(keep).filter(([k, v]) => v && k !== "q").map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <Search size={18} className="shrink-0" aria-hidden="true" />
          <input name="q" defaultValue={q} placeholder="بحث في المعاملات: العنوان، الشركة، أو الرقم…" aria-label="بحث في المعاملات" />
        </form>
        <span className="tx-toggle" role="group" aria-label="طريقة العرض">
          <Link href={href({ view: undefined })} aria-label="عرض اللوحة" aria-current={view === "board" ? "page" : undefined}
            className={view === "board" ? "on" : ""}><Columns3 size={18} /></Link>
          <Link href={href({ view: "list" })} aria-label="عرض القائمة" aria-current={view === "list" ? "page" : undefined}
            className={view === "list" ? "on" : ""}><Sheet size={18} /></Link>
        </span>
        <Link href={href({ mine: sp.mine ? undefined : "1", assignee: undefined })} className={`tx-chip ${sp.mine ? "on" : ""}`}>معاملاتي فقط</Link>
        <details className="relative">
          <summary className="tx-chip cursor-pointer list-none"><Filter size={17} aria-hidden="true" /> تصفية{filterCount ? ` (${filterCount})` : ""}</summary>
          <form method="get" className="fixed inset-x-3 top-24 z-40 grid gap-2 rounded-2xl border border-[var(--nx-line)] bg-[var(--nx-card)] p-4 shadow-2xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-auto sm:mt-2 sm:w-80">
            {Object.entries(keep).filter(([k, v]) => v && ["mine", "q", "client", "view"].includes(k)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <label className="text-xs text-[var(--nx-muted)]">الأولوية
              <select name="priority" defaultValue={sp.priority ?? ""} className="input mt-1"><option value="">الكل</option>{(["URGENT", "HIGH", "NORMAL"] as const).map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}</select>
            </label>
            <label className="text-xs text-[var(--nx-muted)]">الجهة الحكومية
              <select name="entity" defaultValue={sp.entity ?? ""} className="input mt-1"><option value="">الكل</option>{entities.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
            </label>
            {!sp.mine && (
              <label className="text-xs text-[var(--nx-muted)]">الموظف المسؤول
                <select name="assignee" defaultValue={sp.assignee ?? ""} className="input mt-1"><option value="">الكل</option>{people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
              </label>
            )}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="empty" value="1" defaultChecked={!!sp.empty} /> إخفاء المراحل الفارغة</label>
            <div className="flex gap-2"><button className="btn-primary flex-1">تطبيق</button><Link href={href({ priority: undefined, entity: undefined, assignee: undefined, empty: undefined })} className="btn-secondary">مسح</Link></div>
          </form>
        </details>
        {filtered
          ? <Link href="/requests/tracking" className="tx-clear"><Trash2 size={17} aria-hidden="true" /> إزالة كل الفلاتر</Link>
          : <span className="tx-clear is-off" aria-disabled="true" title="لا توجد فلاتر مطبّقة"><Trash2 size={17} aria-hidden="true" /> إزالة كل الفلاتر</span>}
      </div>

      {view === "list" ? (
        <section className="tx-grid-card">
          {txs.length === 0 ? <p className="nx-muted py-8 text-center text-sm">لا توجد معاملات مطابقة.</p> : (
            <div className="tx-grid-wrap">
              <table className="tx-grid">
                <thead>
                  <tr>
                    {HEADS.filter((h) => !(client && h.k === "company")).map(({ k, label, Icon }) => (
                      <th key={k} scope="col" className={`tx-h-${k}`}><span className="inline-flex items-center gap-1"><Icon size={15} aria-hidden="true" />{label}</span></th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...open, ...done].map((t) => {
                    const c = stageHex(t.stage, stageColor(stages.find((s) => s.id === t.stageId) ?? doneStage ?? { kind: "DONE" as const }).solid);
                    const SIcon = stageIcon(t.stage);
                    const pct = txProgress(t, openOrders);
                    const late = t.stage.kind === "OPEN" && isOverdue(t);
                    return (
                      <tr key={t.id}>
                        <td><Link href={`/requests/all/${t.id}`} className="tx-no nx-num" dir="ltr">{txNumber(t.number)}</Link></td>
                        <td className="tx-title"><Link href={`/requests/all/${t.id}`}>{t.title}</Link></td>
                        {!client && <td className="tx-company">{t.company.name}</td>}
                        <td className="tx-entity">{t.govEntity?.name ?? "—"}</td>
                        <td><span className="tx-stage" style={{ borderColor: c, background: `linear-gradient(180deg, ${c}a6, ${c}5c)`, boxShadow: `0 0 14px ${c}55, inset 0 1px 0 ${c}80` }}>{t.stage.name}<SIcon size={16} aria-hidden="true" className="tx-stage-ic" /></span></td>
                        <td className={`tx-prio tx-prio-${t.priority.toLowerCase()}`}>{t.stage.kind === "OPEN" ? PRIORITY_LABELS[t.priority] : "—"}</td>
                        <td className="tx-person">{t.assignee?.name ?? "—"}</td>
                        <td>
                          <span className="flex items-center gap-2" role="img" aria-label={`نسبة الإنجاز ${pct}%`}>
                            <span className="nx-num w-9 text-end font-semibold">{pct}%</span>
                            <span className="tx-bar" dir="ltr"><span style={{ width: `${Math.max(pct, pct ? 6 : 0)}%`, background: c, boxShadow: `0 0 8px ${c}99` }} /></span>
                          </span>
                        </td>
                        <td className={`tx-due nx-num ${late ? "is-late" : ""}`}>{t.stage.kind === "DONE" ? formatDate(t.stageChangedAt) : <DueDate date={t.dueDate} open={t.stage.kind === "OPEN"} />}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <BoardDnd enabled={edit}>
          <div className="flex gap-3 overflow-x-auto pb-4">
            {cols.map(({ s, list }) => {
              const c = stageHex(s, stageColor(s).solid);
              const total = totals.get(s.id) ?? 0;
              return (
                <DropColumn key={s.id} stageId={s.id} className="flex w-72 shrink-0 flex-col rounded-2xl border border-[var(--nx-line)] bg-[var(--nx-card)] p-2.5">
                  <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5" style={{ borderColor: `${c}88`, background: `linear-gradient(180deg, ${c}33, ${c}10)`, boxShadow: `inset 0 -3px 0 ${c}` }}>
                    <h2 className="flex min-w-0 items-center gap-2 text-[15px] font-bold"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: c }} /><span className="truncate">{s.name}</span></h2>
                    {s.wipLimit ? (
                      <span title={`حد العمل الجاري: ${s.wipLimit} معاملة${total > s.wipLimit ? " — تجاوزت المرحلة حدها، يُفضَّل إنهاء معاملات قبل سحب المزيد" : ""}`}
                        className={`nx-num shrink-0 rounded-full px-2 py-0.5 text-xs ${total > s.wipLimit ? "bg-red-600 font-semibold text-white" : total === s.wipLimit ? "bg-amber-400 text-navy-950" : "bg-black/25"}`}>
                        {total} من {s.wipLimit}
                      </span>
                    ) : <span className="nx-num grid min-w-7 shrink-0 place-items-center rounded-full bg-black/25 px-2 py-0.5 text-xs font-bold">{list.length}</span>}
                  </div>
                  <div className="space-y-2.5">
                    {list.map((t) => (
                      <div key={t.id}>
                        <DragCard id={t.id}><Card t={t} color={c} /></DragCard>
                        <MoveSelect id={t.id} current={t.stageId} stages={moveTargets} />
                      </div>
                    ))}
                    {list.length === 0 && <p className="rounded-xl border border-dashed border-[var(--nx-line)] py-6 text-center text-xs text-[var(--nx-faint)]">لا معاملات</p>}
                  </div>
                </DropColumn>
              );
            })}
            {doneStage && (
              <DropColumn stageId={doneStage.id} className="flex w-72 shrink-0 flex-col rounded-2xl border border-[var(--nx-line)] bg-[var(--nx-card)] p-2.5">
                <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#00a888]/60 px-3 py-2.5" style={{ background: "linear-gradient(180deg, #00a88833, #00a88810)", boxShadow: "inset 0 -3px 0 #00a888" }}>
                  <h2 className="flex items-center gap-2 text-[15px] font-bold"><CheckCircle2 size={17} className="text-[#00a888]" aria-hidden="true" /> مكتملة <span className="text-xs font-normal text-[var(--nx-muted)]">(آخر {DONE_DAYS} يوماً)</span></h2>
                  <span className="nx-num grid min-w-7 place-items-center rounded-full bg-black/25 px-2 py-0.5 text-xs font-bold">{done.length}</span>
                </div>
                <div className="space-y-2.5">
                  {done.map((t) => <Card key={t.id} t={t} color="#00a888" />)}
                  {done.length === 0 && <p className="rounded-xl border border-dashed border-[var(--nx-line)] py-6 text-center text-xs text-[var(--nx-faint)]">لا مكتملات حديثة</p>}
                </div>
              </DropColumn>
            )}
          </div>
        </BoardDnd>
      )}
      </div>
      {overdue > 0 && view === "board" && <p className="flex items-center gap-1.5 text-xs nx-muted"><Sparkles size={13} aria-hidden="true" /> البطاقة بإطار برتقالي متأخرة عن موعدها، وبإطار ذهبي متعثرة في مرحلتها.</p>}
    </div>
  );
}
