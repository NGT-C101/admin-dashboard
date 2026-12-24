// تبويب «صحة المنشأة»: مؤشرات الامتثال + الرادار الحكومي بخمسة محاور + ما يحتاج إجراء + تقويم الاستحقاقات
import Link from "next/link";
import { AlertOctagon, AlertTriangle, BellRing, CalendarClock, FilePlus2, HeartPulse, RefreshCw, ShieldCheck, Users } from "lucide-react";
import GovRadar from "@/components/clients/GovRadar";
import { ScoreRing } from "@/components/clients/ComplianceSection";
import { type CurrentUser, can } from "@/lib/auth";
import { AXES, type HealthItem, LEVEL_COLORS, LEVEL_LABELS, type Level, RED_DAYS, YELLOW_DAYS, companyHealth } from "@/lib/company-health";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { riyadhToday } from "@/lib/time";

const CHIP: Record<Level, string> = {
  green: "border-emerald-400/40 bg-emerald-500/10 text-emerald-300",
  yellow: "border-amber-400/50 bg-amber-500/10 text-amber-200",
  red: "border-rose-400/50 bg-rose-500/10 text-rose-300",
  gray: "border-white/15 bg-white/5 text-[#b8c4ce]",
};
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const daysWord = (n: number) => (n === 1 ? "يوم" : n >= 3 && n <= 10 ? "أيام" : "يوماً");

function whenText(i: HealthItem) {
  if (i.state === "missing") return "غير مسجّل";
  if (i.days == null) return i.note ?? "بلا تاريخ انتهاء";
  if (i.days < 0) return `منتهٍ منذ ${-i.days} ${daysWord(-i.days)}`;
  if (i.days === 0) return "ينتهي اليوم";
  return `ينتهي خلال ${i.days} ${daysWord(i.days)}`;
}

export default async function HealthTab({ companyId, user }: { companyId: string; user: CurrentUser }) {
  const co = await db.company.findUnique({
    where: { id: companyId },
    include: {
      compliance: true,
      workers: { where: { status: { in: ["ACTIVE", "VACATION"] } }, select: { iqamaExpiry: true, workPermitExpiry: true, insuranceExpiry: true } },
    },
  });
  if (!co) return null;
  const today = riyadhToday();
  const h = companyHealth(co, co.compliance, co.workers, today);
  const edit = can(user, "clients", "EDIT");
  const tx = can(user, "requests", "EDIT");
  const editHref = (i: HealthItem) => (i.editKey ? `/clients/companies/${co.id}?tab=compliance&edit=${i.editKey}` : `/clients/companies/${co.id}?tab=workers`);
  const txHref = (i: HealthItem) => {
    const q = new URLSearchParams({
      companyId: co.id,
      title: `تجديد ${i.title}`,
      description: i.expiryDate ? `${i.title}${i.number ? ` رقم ${i.number}` : ""}: ينتهي ${formatDate(i.expiryDate)}` : `استخراج/تحديث ${i.title}`,
      ...(i.recordId ? { complianceId: i.recordId } : {}),
    });
    return `/requests/all/new?${q}`;
  };
  const maxMonth = Math.max(1, ...h.months.map((m) => m.count));

  const kpis = [
    { label: "التزامات قادمة", hint: `خلال ${YELLOW_DAYS} يوماً`, value: h.upcoming, icon: CalendarClock, tone: "text-[var(--id-gold-hi)]" },
    { label: "تنبيهات", hint: "كل ما ليس سليماً", value: h.alerts, icon: BellRing, tone: "text-amber-200" },
    { label: "تنبيه عالي", hint: `منتهٍ أو أقل من ${RED_DAYS} يوماً`, value: h.high, icon: AlertTriangle, tone: "text-rose-300" },
    { label: "مخالفات", hint: "بنود ووثائق منتهية", value: h.violations, icon: AlertOctagon, tone: "text-rose-400" },
  ];

  return (
    <div className="nx space-y-4">
      <section className="nx-card space-y-4 border-[var(--id-gold)]/25 bg-[#0f1c2b]">
        <div className="flex flex-wrap items-center gap-3">
          <HeartPulse size={22} className="text-[var(--id-gold-hi)]" aria-hidden="true" />
          <div>
            <h2 className="nx-h">صحة المنشأة</h2>
            <p className="text-xs text-[#9fb0bd]">وضع {co.name} أمام الجهات الحكومية، محسوب من الالتزامات النظامية ووثائق العمالة</p>
          </div>
          {edit && <Link href={`/clients/companies/${co.id}?tab=compliance`} className="ms-auto inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-xs text-[#dbe4ea] hover:bg-white/5"><ShieldCheck size={14} /> إدارة الالتزامات</Link>}
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="flex items-center gap-3 rounded-2xl border border-[var(--id-gold)]/30 bg-gradient-to-b from-[#16273a] to-[#101e2d] p-3 col-span-2 lg:col-span-1">
            <ScoreRing score={h.score} size="sm" dark />
            <div><div className="text-sm font-semibold text-white">مؤشر الامتثال</div><div className="text-[11px] text-[#9fb0bd]">{h.items.filter((i) => i.state !== "na").length} بنداً مع وثائق العمالة</div></div>
          </div>
          {kpis.map((k) => (
            <div key={k.label} className="rounded-2xl border border-white/10 bg-gradient-to-b from-[#16273a] to-[#101e2d] p-3">
              <div className="flex items-center justify-between"><span className="text-sm text-[#dbe4ea]">{k.label}</span><k.icon size={18} className={k.tone} aria-hidden="true" /></div>
              <div className={`nx-num mt-1 text-2xl font-bold ${k.value ? k.tone : "text-[#7d8f9c]"}`}>{k.value}</div>
              <div className="text-[11px] text-[#9fb0bd]">{k.hint}</div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section className="nx-card border-[var(--id-gold)]/25 bg-[#0f1c2b]">
          <h3 className="nx-h text-base">الرادار الحكومي</h3>
          <GovRadar axes={h.axes} />
          <ul className="mt-1 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-[#b8c4ce]">
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: LEVEL_COLORS.green }} /> سليم</li>
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: LEVEL_COLORS.yellow }} /> أقل من {YELLOW_DAYS} يوماً</li>
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: LEVEL_COLORS.red }} /> منتهٍ أو أقل من {RED_DAYS} يوماً</li>
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: LEVEL_COLORS.gray }} /> غير مسجّل</li>
          </ul>
        </section>

        <section className="nx-card space-y-2 border-[var(--id-gold)]/25 bg-[#0f1c2b]">
          <h3 className="nx-h text-base">المحاور</h3>
          {h.axes.map((a) => (
            <details key={a.key} className="group rounded-xl border border-white/10 bg-white/[0.03]">
              <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
                <span className="size-3 shrink-0 rounded-full" style={{ background: LEVEL_COLORS[a.level] }} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><b className="text-sm text-white">{a.label}</b><span className={`rounded-full border px-2 py-0.5 text-[10px] ${CHIP[a.level]}`}>{a.items.length ? LEVEL_LABELS[a.level] : "لا بنود"}</span></div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-white/10"><div className="h-1.5 rounded-full" style={{ width: `${Math.max(2, a.score ?? 0)}%`, background: LEVEL_COLORS[a.level] }} /></div>
                </div>
                <b className="nx-num w-12 text-end text-sm" style={{ color: LEVEL_COLORS[a.level] }}>{a.score == null ? "—" : `${a.score}%`}</b>
              </summary>
              <div className="border-t border-white/10 px-3 py-2">
                <p className="mb-1.5 text-[11px] text-[#9fb0bd]">{AXES.find((x) => x.key === a.key)!.hint}</p>
                {a.items.length ? (
                  <ul className="divide-y divide-white/5 text-xs">
                    {a.items.map((i) => (
                      <li key={i.key} className="flex flex-wrap items-center gap-2 py-1.5">
                        <span className="size-2 rounded-full" style={{ background: LEVEL_COLORS[i.level] }} aria-hidden="true" />
                        <span className="text-[#dbe4ea]">{i.title}</span>
                        {i.workers && <Users size={12} className="text-[#9fb0bd]" aria-label="وثائق العمالة" />}
                        <span className="ms-auto text-[#9fb0bd]">{i.workers ? i.note : whenText(i)}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-xs text-[#9fb0bd]">كل بنود هذا المحور «لا ينطبق».</p>}
              </div>
            </details>
          ))}
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <section className="nx-card border-[var(--id-gold)]/25 bg-[#0f1c2b]">
          <h3 className="nx-h mb-2 text-base">ما يحتاج إجراء <span className="text-sm font-normal text-[#9fb0bd]">({h.actions.length})</span></h3>
          {h.actions.length ? (
            <ul className="space-y-2">
              {h.actions.slice(0, 12).map((i) => (
                <li key={i.key} className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border p-3 ${CHIP[i.level]}`}>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white">{i.title}</div>
                    <div className="text-xs">{AXES.find((x) => x.key === i.axis)!.label} · {i.workers ? i.note : whenText(i)}</div>
                  </div>
                  <div className="flex gap-2">
                    {edit && <Link href={editHref(i)} className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-xs text-[#dbe4ea] hover:bg-white/5"><RefreshCw size={13} /> {i.workers ? "العمالة" : "تحديث"}</Link>}
                    {tx && !i.workers && i.state !== "missing" && i.key !== "WAGE_PROTECTION" && <Link href={txHref(i)} className="inline-flex items-center gap-1 rounded-lg border border-[var(--id-gold)]/50 px-2.5 py-1 text-xs text-[var(--id-gold-hi)] hover:bg-[var(--id-gold)]/10"><FilePlus2 size={13} /> معاملة تجديد</Link>}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="rounded-xl bg-emerald-500/10 p-4 text-center text-sm text-emerald-300">كل الالتزامات سليمة. لا يوجد ما يحتاج إجراء الآن.</p>}
        </section>

        <section className="nx-card border-[var(--id-gold)]/25 bg-[#0f1c2b]">
          <h3 className="nx-h text-base">تقويم الاستحقاقات</h3>
          <p className="mb-3 text-[11px] text-[#9fb0bd]">عدد ما ينتهي في كل شهر من الاثني عشر شهراً القادمة</p>
          <ol className="grid grid-cols-6 gap-2">
            {h.months.map((m) => (
              <li key={m.start.toISOString()} className="flex flex-col items-center gap-1" title={`${MONTHS[m.start.getUTCMonth()]} ${m.start.getUTCFullYear()}: ${m.count}`}>
                <div className="flex h-16 w-full items-end justify-center rounded-lg bg-white/[0.04] p-1">
                  <div className="w-full rounded-md" style={{ height: m.count ? `${Math.max(14, (m.count / maxMonth) * 100)}%` : "3px", background: m.level ? LEVEL_COLORS[m.level] : "rgba(255,255,255,.12)" }} />
                </div>
                <span className={`nx-num text-xs ${m.count ? "font-bold text-white" : "text-[#6f818e]"}`}>{m.count}</span>
                <span className="text-[10px] text-[#9fb0bd]">{MONTHS[m.start.getUTCMonth()]}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
