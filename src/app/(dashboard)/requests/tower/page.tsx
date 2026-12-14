// برج مراقبة المعاملات: صورة واحدة لحالة كل المعاملات، والإنجاز، والتنبيهات، ورادار التعثر، وضغط العمل على الفريق
import Link from "next/link";
import { AlertTriangle, Bell, CalendarDays, CheckCircle2, Clock, FileClock, Info, Layers, PauseCircle, RefreshCw, Target, Users } from "lucide-react";
import GetSelect from "@/components/tower/GetSelect";
import MonthlyLine from "@/components/tower/MonthlyLine";
import PressureHeat from "@/components/tower/PressureHeat";
import RiskRadar from "@/components/tower/RiskRadar";
import StatusDonut from "@/components/tower/StatusDonut";
import { requireSection } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { logoUrl } from "@/lib/crm";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { initials } from "@/lib/hr";
import { DAY_MS, GREGORIAN_MONTHS, riyadhToday } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";
import { TOWER_STATUS, type TowerStatus, towerData } from "@/lib/tx-tower";

export const metadata = { title: "برج مراقبة المعاملات" };

const PERIODS: [string, string][] = [["all", "كل الفترات"], ["month", "هذا الشهر"], ["90", "آخر 90 يوماً"], ["year", "هذه السنة"]];
const ICONS: Record<TowerStatus | "total", typeof Layers> = { total: Layers, active: RefreshCw, done: CheckCircle2, overdue: Clock, waiting: Users, stalled: PauseCircle };
// ترتيب البطاقات كما في التصميم (الإجمالي أولاً)
const TILE_ORDER: (TowerStatus | "total")[] = ["total", "active", "done", "overdue", "waiting", "stalled"];
const TILE_TONE: Record<TowerStatus | "total", string> = {
  total: "border-[#c9a45c]/50 from-[#3a3020]/70",
  active: "border-[#338ced]/50 from-[#12304f]/80",
  done: "border-[#00a888]/50 from-[#0d3a33]/80",
  overdue: "border-[#e76624]/50 from-[#45231a]/80",
  waiting: "border-[#d28e05]/50 from-[#3d2e0f]/80",
  stalled: "border-[#e24d8b]/50 from-[#43182c]/80",
};
const ALERT_TONE = {
  red: "border-[#e76624]/50 bg-[#e76624]/10 text-[#f5b48f]",
  gold: "border-[#d28e05]/50 bg-[#d28e05]/10 text-[#f0cf80]",
  blue: "border-[#338ced]/50 bg-[#338ced]/10 text-[#9cc7f5]",
} as const;
const ALERT_ICON = { red: AlertTriangle, gold: FileClock, blue: Info } as const;
const fmt = (d: Date) => `${d.getUTCDate()} ${GREGORIAN_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;

function range(p: string, today: Date): { from: Date | null; to: Date | null } {
  if (p === "month") return { from: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)), to: today };
  if (p === "90") return { from: new Date(today.getTime() - 89 * DAY_MS), to: today };
  if (p === "year") return { from: new Date(Date.UTC(today.getUTCFullYear(), 0, 1)), to: today };
  return { from: null, to: null };
}

export default async function TowerPage({ searchParams }: { searchParams: Promise<{ client?: string; p?: string }> }) {
  const user = await requireSection("requests");
  const sp = await searchParams;
  const p = PERIODS.some(([k]) => k === sp.p) ? sp.p! : "all";
  const today = riyadhToday();
  const { from, to } = range(p, today);

  const clients = await db.client.findMany({
    where: { archivedAt: null, companies: { some: { transactions: { some: visibleTxWhere(user) } } } },
    orderBy: { name: "asc" }, take: 500, select: { id: true, name: true, number: true, logoKey: true, logoUpdatedAt: true },
  });
  const client = clients.find((c) => c.id === sp.client) ?? null;
  const d = await towerData(visibleTxWhere(user), { clientId: client?.id, from, to });
  const logo = client ? logoUrl("client", client) : null;
  const keep = { client: client?.id, p: p === "all" ? undefined : p };
  const tiles = TILE_ORDER.map((k) => {
    const s = TOWER_STATUS.find((x) => x.key === k);
    const n = k === "total" ? d.total : d.counts[k];
    return { k, label: k === "total" ? "إجمالي المعاملات" : s!.label, n, pct: d.total ? Math.round((n / d.total) * 1000) / 10 : 0 };
  });
  const listHref = (k: TowerStatus | "total") => {
    const q = new URLSearchParams({ ...(client ? { client: client.id } : {}), ...(k === "total" ? { status: "all" } : k === "active" ? { status: "open" } : k === "done" ? { status: "closed" } : { status: k }) });
    return `/requests/all?${q}`;
  };

  return (
    <div className="nx space-y-4">
      {/* الرأس: العنوان، العميل، والفترة */}
      <header className="relative overflow-hidden rounded-[22px] border border-[#c9a45c]/30 bg-[#0d1b2a] text-[#eef2f1] shadow-[0_14px_40px_rgba(0,0,0,0.35)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BRAND.skyline} alt="" aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 h-full w-full object-cover object-left-bottom opacity-80 sm:w-[60%] [mask-image:linear-gradient(to_left,transparent,black_45%)]" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#0d1b2a] via-[#0d1b2a]/85 to-[#0d1b2a]/20" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-l from-transparent via-[#e7cf95] to-transparent" />
        <div className="relative flex flex-wrap items-center gap-4 p-4 sm:p-5">
          <span className="grid size-14 shrink-0 place-items-center rounded-full border border-[#c9a45c]/60 text-[#e7cf95] shadow-[0_0_0_5px_rgba(201,164,92,0.08)]"><Target size={28} aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <nav className="mb-0.5 text-xs text-[#b8c4ce]"><Link href="/requests/all" className="hover:underline">المعاملات</Link> ‹ برج المراقبة</nav>
            <h1 className="text-2xl font-extrabold sm:text-[28px]">برج مراقبة المعاملات</h1>
            <p className="text-sm text-[#b8c4ce]" dir="ltr" style={{ textAlign: "right" }}>NGT · Transaction Control Tower</p>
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
            <GetSelect name="client" value={client?.id ?? ""} label="العميل" keep={{ p: keep.p }} className="min-w-0 flex-1 sm:w-60 sm:flex-none"
              options={[["", "كل العملاء"], ...clients.map((c): [string, string] => [c.id, c.name])]} />
            <GetSelect name="p" value={p} label="الفترة" keep={{ client: keep.client }} className="w-40" options={PERIODS} />
          </div>
        </div>
        {(from || client) && (
          <p className="relative flex flex-wrap items-center gap-2 border-t border-white/10 px-5 py-2 text-xs text-[#b8c4ce]">
            <CalendarDays size={14} aria-hidden="true" />
            {from ? <>المعاملات المفتوحة من <b className="nx-num text-[#eef2f1]">{fmt(from)}</b> إلى <b className="nx-num text-[#eef2f1]">{fmt(to!)}</b></> : "كل الفترات"}
            {client && <> · العميل: <b className="text-[#e7cf95]">{client.name}</b></>}
            <Link href="/requests/tower" className="ms-auto text-[#e7cf95] hover:underline">إزالة الفلاتر</Link>
          </p>
        )}
      </header>

      {/* المؤشرات */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => {
          const Icon = ICONS[t.k];
          const color = t.k === "total" ? "#e7cf95" : TOWER_STATUS.find((s) => s.key === t.k)!.color;
          return (
            <Link key={t.k} href={listHref(t.k)} className={`group rounded-2xl border bg-gradient-to-b to-[#101820] p-3.5 text-[#eef2f1] transition hover:brightness-110 ${TILE_TONE[t.k]}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{t.label}</span>
                <Icon size={22} style={{ color }} aria-hidden="true" />
              </div>
              <p className="nx-num mt-1 text-[32px] font-bold leading-tight">{t.n}</p>
              <p className="text-xs text-[#b8c4ce]">{t.k === "total" ? "100%" : <><span className="nx-num">{t.pct}%</span> من الإجمالي</>}</p>
            </Link>
          );
        })}
      </div>
      {d.cancelled > 0 && <p className="text-xs nx-muted">لا يشمل الإجمالي {d.cancelled} معاملة ملغاة. «متوقفة» = جارية بلا أي تحديث منذ 14 يوماً.</p>}

      {/* الرسوم */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="nx-card">
          <h2 className="nx-h mb-3">معدل الإنجاز حسب القسم</h2>
          {d.depts.length === 0 ? <p className="nx-muted py-6 text-center text-sm">لا توجد معاملات.</p> : (
            <ul className="space-y-3.5">
              {d.depts.map((x) => (
                <li key={x.name} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_3rem] items-center gap-3 text-sm" title={`${x.name}: ${x.done} من ${x.n} مكتملة`}>
                  <span className="truncate">{x.name}</span>
                  <span className="h-2 rounded-full bg-[var(--nx-line)]"><span className="block h-full rounded-full bg-[#338ced]" style={{ width: `${x.pct}%` }} /></span>
                  <span className="nx-num text-end font-semibold">{x.pct}%</span>
                </li>
              ))}
            </ul>
          )}
          <p className="nx-label mt-3">النسبة = المكتملة من معاملات القسم. يُضبط القسم لكل خدمة من <Link href="/requests/services" className="nx-link">مسارات الخدمات ومددها</Link>.</p>
        </section>
        <section className="nx-card">
          <h2 className="nx-h">معدل الإنجاز الشهري</h2>
          <p className="nx-label mb-2">نسبة المعاملات المنجزة في موعدها من منجزات كل شهر</p>
          <MonthlyLine months={d.months} />
        </section>
        <section className="nx-card">
          <h2 className="nx-h mb-3">توزيع المعاملات حسب الحالة</h2>
          <StatusDonut total={d.total} slices={TOWER_STATUS.map((s) => ({ ...s, n: d.counts[s.key] }))} />
        </section>
      </div>

      {/* التنبيهات وأحدث المعاملات */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,2.15fr)]">
        <section className="nx-card">
          <h2 className="nx-h mb-3 flex items-center gap-2"><Bell size={18} className="text-[#e7cf95]" aria-hidden="true" /> تنبيهات تشغيلية</h2>
          {d.alerts.length === 0 ? <p className="nx-muted py-6 text-center text-sm">لا توجد تنبيهات الآن ✅</p> : (
            <ul className="space-y-2">
              {d.alerts.map((a) => {
                const Icon = ALERT_ICON[a.tone as keyof typeof ALERT_ICON];
                return (
                  <li key={a.text}>
                    <Link href={a.href} className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm font-semibold hover:brightness-110 ${ALERT_TONE[a.tone as keyof typeof ALERT_TONE]}`}>
                      <Icon size={18} className="shrink-0" aria-hidden="true" />
                      <span><span className="nx-num">{a.n}</span> {a.n === 1 ? "معاملة" : a.n === 2 ? "معاملتان" : a.n <= 10 ? "معاملات" : "معاملة"} {a.text}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="nx-card">
          <div className="mb-2 flex items-center gap-2"><h2 className="nx-h">أحدث المعاملات</h2><Link href={listHref("total")} className="nx-link ms-auto">عرض الكل</Link></div>
          {d.latest.length === 0 ? <p className="nx-muted py-6 text-center text-sm">لا توجد معاملات.</p> : (
            <div className="overflow-x-auto">
              <table className="nx-table">
                <thead><tr><th>رقم المعاملة</th><th>المعاملة</th><th>القسم</th><th>الحالة</th><th>الإنجاز</th><th>الموعد المستهدف</th></tr></thead>
                <tbody>
                  {d.latest.map(({ t, status, dept, progress }) => {
                    const s = TOWER_STATUS.find((x) => x.key === status)!;
                    return (
                      <tr key={t.id}>
                        <td><Link href={`/requests/all/${t.id}`} className="nx-num hover:underline" dir="ltr">{txNumber(t.number)}</Link></td>
                        <td className="max-w-40 truncate xl:max-w-48"><Link href={`/requests/all/${t.id}`} className="hover:underline">{t.title}</Link></td>
                        <td className="nx-muted max-w-28 truncate">{dept}</td>
                        <td><span className="nx-stage border" style={{ borderColor: `${s.color}80`, background: `${s.color}22`, color: "var(--nx-fg)" }}>{s.label}</span></td>
                        <td>
                          <span className="flex items-center gap-2">
                            <span className="nx-num w-9 text-end">{progress}%</span>
                            <span className="h-1.5 w-12 rounded-full bg-[var(--nx-line)]"><span className="block h-full rounded-full" style={{ width: `${progress}%`, background: s.color }} /></span>
                          </span>
                        </td>
                        <td className="nx-num">{t.dueDate ? formatDate(t.dueDate) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* رادار التعثر وخريطة الضغط */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <section className="nx-card">
          <h2 className="nx-h">رادار التعثر</h2>
          <p className="nx-label mb-1">نسبة المعاملات الجارية ({d.openCount}) المتأثرة بكل سبب من أسباب خطر التأخير</p>
          {d.openCount === 0 ? <p className="nx-muted py-6 text-center text-sm">لا توجد معاملات جارية.</p> : <RiskRadar axes={d.radar} open={d.openCount} />}
          <Link href="/requests/risk" className="nx-link">قائمة المعاملات في خطر وأسباب كل منها</Link>
        </section>
        <section className="nx-card">
          <h2 className="nx-h">خريطة الضغط التشغيلي</h2>
          <p className="nx-label mb-2">المواعيد المستهدفة المستحقة على كل موظف خلال 14 يوماً، مع الحمل الجاري والمتأخر</p>
          <PressureHeat days={d.heat.days} rows={d.heat.rows} />
        </section>
      </div>
    </div>
  );
}
