// «جواز المعاملة»: بطاقة هوية المعاملة أعلى صفحتها — العميل، الجهة، المسؤول، الأولوية، التواريخ، القيمة، الإنجاز، والعداد
import Link from "next/link";
import { AlarmClock, CalendarClock, CalendarDays, CheckCircle2, Flag, Hash, Hourglass, Landmark, Layers, PauseCircle, User, Users, Wallet } from "lucide-react";
import CopyText from "@/components/clients/CopyText";
import GovLogo from "@/components/clients/GovLogo";
import { BRAND } from "@/lib/brand";
import { formatDate, formatSAR } from "@/lib/format";
import type { GovKey } from "@/lib/gov-logos";
import { initials } from "@/lib/hr";
import type { Countdown } from "@/lib/tx-countdown";
import { daysAr } from "@/lib/tx-workflow";

type Props = {
  number: string; title: string; stage: { name: string; kind: string }; priority: { label: string; key: "NORMAL" | "HIGH" | "URGENT" };
  client: { id: string; name: string; logo: string | null }; company: { id: string; name: string };
  gov: { key: GovKey | null; name: string | null }; dept: string | null; service: string | null;
  assignee: string | null; awaitingAccept: boolean; createdAt: Date; dueDate: Date | null; slaDays: number | null;
  fee: number | null; progress: number; currentStep?: string | null; countdown: Countdown; flags: React.ReactNode; actions: React.ReactNode;
};

const PRIO_TONE = { URGENT: "text-[#ff9a9d]", HIGH: "text-[#f5b48f]", NORMAL: "text-[#d6dde8]" } as const;
const CD_TONE: Record<Countdown["state"], { box: string; Icon: typeof AlarmClock }> = {
  left: { box: "border-[var(--id-gold)]/50 bg-[var(--id-gold)]/10 text-[var(--id-gold-hi)]", Icon: Hourglass },
  today: { box: "border-[#d28e05]/60 bg-[#d28e05]/12 text-[#f0cf80]", Icon: AlarmClock },
  late: { box: "border-[#e76624]/60 bg-[#e76624]/12 text-[#f5b48f]", Icon: AlarmClock },
  waiting: { box: "border-[#d28e05]/50 bg-[#d28e05]/10 text-[#f0cf80]", Icon: PauseCircle },
  done: { box: "border-[#00a888]/60 bg-[#00a888]/12 text-[#7fe0c8]", Icon: CheckCircle2 },
  cancelled: { box: "border-white/20 bg-white/5 text-[#b8c4ce]", Icon: PauseCircle },
  none: { box: "border-white/20 bg-white/5 text-[#b8c4ce]", Icon: CalendarClock },
};
const STAGE_TONE = { OPEN: "border-[#00a888]/60 bg-[#00a888]/15 text-[#7fe0c8]", DONE: "border-[#00a888]/60 bg-[#00a888]/25 text-[#bff0e3]", CANCELLED: "border-rose-400/50 bg-rose-500/15 text-rose-300" } as const;

function Tile({ icon: Icon, label, wide, children }: { icon: typeof Hash; label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex min-w-0 items-start gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-2.5 sm:gap-2.5 sm:p-3 ${wide ? "col-span-2 sm:col-span-1" : ""}`}>
      <Icon size={18} className="mt-0.5 hidden shrink-0 text-[var(--id-gold-hi)] sm:block" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-[11.5px] text-[var(--id-text-3)]">{label}</p>
        <div className="truncate text-sm font-bold text-[#eef2f1] sm:text-[15px]">{children}</div>
      </div>
    </div>
  );
}

export default function TxPassport(p: Props) {
  const cd = CD_TONE[p.countdown.state];
  return (
    <section className="nx shell-dark overflow-hidden rounded-[22px] border border-[var(--id-gold)]/45 bg-[var(--id-navy-900)] text-[#eef2f1] shadow-[0_14px_40px_rgba(0,0,0,0.35)]" aria-label="جواز المعاملة">
      {/* الشريط العلوي */}
      <div className="relative flex flex-wrap items-center gap-3 border-b border-[var(--id-gold)]/25 bg-gradient-to-l from-[var(--id-navy-800)] to-[var(--id-navy-900)] px-4 py-3 sm:px-5">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-[var(--id-gold-hi)]"><Layers size={20} aria-hidden="true" /> جواز المعاملة</h2>
        <span className="hidden text-xs tracking-[0.3em] text-[var(--id-gold)]/80 sm:inline" dir="ltr">TRANSACTION PASSPORT</span>
        <div className="ms-auto flex flex-wrap items-center gap-2">{p.actions}</div>
      </div>

      <div className="relative grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-start gap-3">
            <h1 className="min-w-0 flex-1 text-2xl font-extrabold leading-snug sm:text-[27px]">{p.title}</h1>
            <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold ${STAGE_TONE[p.stage.kind as keyof typeof STAGE_TONE] ?? STAGE_TONE.OPEN}`}>
              <span className="size-2 rounded-full bg-current" aria-hidden="true" />{p.stage.name}
            </span>
          </div>
          {p.flags && <div className="flex flex-wrap items-center gap-1.5">{p.flags}</div>}

          <div className="grid grid-cols-2 gap-2 sm:gap-2.5 xl:grid-cols-3">
            <Tile icon={Hash} label="رقم المعاملة" wide><span className="inline-flex items-center gap-1" dir="ltr"><span className="nx-num">{p.number}</span><CopyText text={p.number} label="نسخ" /></span></Tile>
            <div className="col-span-2 flex min-w-0 items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-2.5 sm:col-span-1 sm:p-3">
              <Landmark size={18} className="shrink-0 text-[var(--id-gold-hi)]" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] text-[var(--id-text-3)]">الجهة الحكومية</p>
                <p className="truncate text-[15px] font-bold">{p.gov.name ?? "—"}</p>
              </div>
              {p.gov.name && <GovLogo gov={p.gov.key} size={34} />}
            </div>
            <Tile icon={Users} label="العميل" wide><Link href={`/clients/directory/${p.client.id}`} className="hover:underline">{p.client.name}</Link></Tile>
            <Tile icon={Layers} label="القسم / الخدمة">{p.dept ?? p.service ?? "—"}{p.dept && p.service && <span className="block truncate text-xs font-normal text-[var(--id-text-3)]">{p.service}</span>}</Tile>
            <Tile icon={User} label="الموظف المسؤول">{p.assignee ?? "بلا مسؤول"}{p.awaitingAccept && <span className="block text-xs font-normal text-[#f0cf80]">بانتظار الاستلام بتعهد</span>}</Tile>
            <Tile icon={Flag} label="الأولوية"><span className={PRIO_TONE[p.priority.key]}>{p.priority.label}</span></Tile>
            <Tile icon={CalendarDays} label="تاريخ البدء"><span className="nx-num">{formatDate(p.createdAt)}</span></Tile>
            <Tile icon={CalendarClock} label={p.slaDays ? "المدة المستهدفة" : "الموعد المستهدف"}>
              {p.slaDays ? daysAr(p.slaDays) : p.dueDate ? <span className="nx-num">{formatDate(p.dueDate)}</span> : "—"}
              {p.slaDays && p.dueDate && <span className="nx-num block text-xs font-normal text-[var(--id-text-3)]">حتى {formatDate(p.dueDate)}</span>}
            </Tile>
            {p.fee != null && <Tile icon={Wallet} label="قيمة الخدمة"><span className="nx-num">{formatSAR(p.fee)}</span></Tile>}
          </div>

          {/* الإنجاز والعداد */}
          <div className="grid gap-2.5 md:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
              <div className="flex items-center justify-between text-sm"><span className="font-semibold">نسبة الإنجاز</span><span className="nx-num text-2xl font-bold text-[#00c9a0]">{p.progress}%</span></div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-[repeating-linear-gradient(135deg,#00a888_0_10px,#13c39f_10px_20px)]" style={{ width: `${p.progress}%` }} />
              </div>
              {p.currentStep && <p className="mt-1.5 truncate text-xs text-[#b8c4ce]">الخطوة الحالية: <span className="font-semibold text-[#eef2f1]">{p.currentStep}</span></p>}
            </div>
            <div className={`rounded-xl border p-3 ${cd.box}`} role="status">
              <div className="flex items-center gap-2"><cd.Icon size={20} aria-hidden="true" /><span className="text-lg font-extrabold">{p.countdown.label}</span></div>
              {p.countdown.elapsedPct != null && p.countdown.state !== "done" && (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10" title={`انقضى ${p.countdown.elapsedPct}% من المدة حتى الموعد`}>
                  <div className="h-full rounded-full bg-current opacity-80" style={{ width: `${p.countdown.elapsedPct}%` }} />
                </div>
              )}
              {p.countdown.hint && <p className="mt-1 text-xs opacity-90">{p.countdown.hint}</p>}
            </div>
          </div>
        </div>

        {/* لوحة العميل الذهبية */}
        <div className="relative hidden overflow-hidden rounded-2xl tx-side border border-[var(--id-gold)]/70 bg-gradient-to-b from-[var(--id-ivory-hi)] via-[var(--id-ivory)] to-[var(--id-ivory-2)] p-4 text-center text-[var(--id-ink)] shadow-[inset_0_0_0_5px_rgba(var(--id-gold-rgb),0.14)] lg:flex lg:flex-col lg:items-center lg:justify-center">
          <div className="relative grid size-28 place-items-center overflow-hidden rounded-full border-2 border-[var(--id-gold-hi)] bg-[image:var(--id-gold-grad)] shadow-[0_10px_24px_rgba(var(--id-gold-deep-rgb),0.35)]">
            {p.client.logo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={p.client.logo} alt={p.client.name} className="size-full bg-white object-contain p-2" />
              : <span className="text-[40px] font-bold text-[var(--id-gold-on)]" style={{ fontFamily: "var(--font-display)" }} aria-hidden="true">{initials(p.client.name)}</span>}
          </div>
          <p className="relative mt-3 text-lg font-extrabold text-[var(--id-ink)]">{p.client.name}</p>
          <Link href={`/clients/companies/${p.company.id}`} className="relative text-xs text-[var(--id-muted)] hover:underline">{p.company.name}</Link>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND.logoOnLight} alt={BRAND.short} className="relative mt-4 h-7 w-auto" />
        </div>
      </div>
    </section>
  );
}
