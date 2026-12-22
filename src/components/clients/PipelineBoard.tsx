"use client";

// لوحة مسار المبيعات: أعمدة المراحل المفتوحة + سحب وإفلات (والكسب/الخسارة في الشريط السفلي)
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarClock, Hourglass, ThumbsDown, Trophy } from "lucide-react";
import type { DealStage } from "@prisma/client";
import { flashLanded, liftForDrag } from "@/lib/drag-lift";
import { celebrate } from "@/lib/celebrate";
import { dragDeal } from "@/app/(dashboard)/clients/deal-actions";
import { DEAL_STAGE_HINTS, DEAL_STAGE_LABELS, OPEN_STAGES, STAGE_ACCENT, STAGE_PROBABILITY, STALE_DAYS, dealCode } from "@/lib/deals";

export type BoardDeal = {
  id: string; number: number; title: string; stage: DealStage; client: string; value: number | null;
  owner: string | null; nextStep: string | null; nextStepAt: string | null; stageDays: number; overdue: boolean;
};
const sar = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n);

export default function PipelineBoard({ deals: initial, canEdit }: { deals: BoardDeal[]; canEdit: boolean }) {
  const [deals, setDeals] = useState(initial);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const drop = (to: DealStage | "LOST") => {
    const id = drag; setDrag(null); setOver(null);
    if (!id) return;
    const d = deals.find((x) => x.id === id);
    if (!d || d.stage === to) return;
    if (to === "LOST") { router.push(`/clients/pipeline/${id}?lose=1`); return; }
    if (to === "WON" && !window.confirm(`تسجيل كسب الصفقة «${d.title}»؟`)) return;
    const prev = deals;
    setDeals(to === "WON" ? deals.filter((x) => x.id !== id) : deals.map((x) => (x.id === id ? { ...x, stage: to, stageDays: 0 } : x)));
    start(async () => {
      const r = await dragDeal(id, to);
      if ("error" in r && r.error) { setDeals(prev); setErr(r.error); return; }
      setErr(null);
      if (to === "WON") celebrate();
      if (to === "WON") router.push(`/clients/pipeline/${id}?won=1`); else { router.refresh(); flashLanded(id); }
    });
  };
  const zone = (key: string, to: DealStage | "LOST") => canEdit ? {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(key); },
    onDragLeave: () => setOver((o) => (o === key ? null : o)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); drop(to); },
  } : {};

  return (
    <div className={`space-y-3 ${pending ? "opacity-80" : ""}`}>
      {err && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{err}</p>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {OPEN_STAGES.map((s) => {
          const list = deals.filter((d) => d.stage === s);
          const total = list.reduce((n, d) => n + (d.value ?? 0), 0);
          return (
            <section key={s} {...zone(s, s)} className={`cl-lane flex min-h-48 flex-col rounded-2xl border bg-white/[.03] transition ${over === s ? "is-over border-gold-500 bg-gold-500/10" : "border-neutral-200"}`}>
              <header className="border-b border-neutral-200 p-3" style={{ borderTop: `3px solid ${STAGE_ACCENT[s]}`, borderRadius: "1rem 1rem 0 0" }}>
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold">{DEAL_STAGE_LABELS[s]}</h2>
                  <span className="rounded-full bg-neutral-100 px-2 text-xs text-neutral-600">{list.length}</span>
                  <span className="ms-auto text-xs text-neutral-500">{Math.round(STAGE_PROBABILITY[s] * 100)}%</span>
                </div>
                <p className="text-[11px] text-neutral-500">{DEAL_STAGE_HINTS[s]}{total > 0 && <> · <b className="text-neutral-700">{sar(total)} ر.س</b></>}</p>
              </header>
              <ul className="flex-1 space-y-2 p-2">
                {list.map((d) => (
                  <li key={d.id} data-drag-id={d.id} draggable={canEdit} onDragStart={(e) => { liftForDrag(e.currentTarget); setDrag(d.id); }} onDragEnd={() => { setDrag(null); setOver(null); }}
                    className={`rounded-xl border border-neutral-200 bg-white p-3 shadow-sm ${canEdit ? "cursor-grab active:cursor-grabbing" : ""} ${drag === d.id ? "fx-drag-src" : ""}`}>
                    <Link href={`/clients/pipeline/${d.id}`} className="block space-y-1" draggable={false}>
                      <div className="flex items-start gap-2">
                        <span dir="ltr" className="text-[11px] text-neutral-400">{dealCode(d.number)}</span>
                        {d.value != null && <span className="ms-auto text-xs font-semibold text-emerald-700">{sar(d.value)} ر.س</span>}
                      </div>
                      <div className="text-sm font-semibold leading-snug">{d.title}</div>
                      <div className="text-xs text-neutral-500">{d.client}{d.owner && ` · ${d.owner}`}</div>
                      {d.nextStep && (
                        <div className={`flex items-center gap-1 text-[11px] ${d.overdue ? "text-rose-600 font-semibold" : "text-neutral-500"}`}>
                          <CalendarClock size={12} /> {d.nextStep}{d.nextStepAt && ` · ${d.nextStepAt}`}
                        </div>
                      )}
                      {d.stageDays >= STALE_DAYS && <div className="flex items-center gap-1 text-[11px] text-amber-600"><Hourglass size={12} /> بلا تحريك منذ {d.stageDays} يوماً</div>}
                    </Link>
                  </li>
                ))}
                {list.length === 0 && <li className="p-4 text-center text-xs text-neutral-400">لا توجد صفقات</li>}
              </ul>
            </section>
          );
        })}
      </div>
      {canEdit && (
        <div className={`grid grid-cols-2 gap-3 transition ${drag ? "opacity-100" : "opacity-60"}`}>
          <div {...zone("WON", "WON")} className={`flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-4 text-sm font-semibold text-emerald-600 ${over === "WON" ? "border-emerald-500 bg-emerald-500/10" : "border-emerald-300"}`}>
            <Trophy size={18} /> أفلت هنا عند الكسب
          </div>
          <div {...zone("LOST", "LOST")} className={`flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-4 text-sm font-semibold text-rose-600 ${over === "LOST" ? "border-rose-500 bg-rose-500/10" : "border-rose-300"}`}>
            <ThumbsDown size={18} /> أفلت هنا عند الخسارة
          </div>
        </div>
      )}
    </div>
  );
}
