// تبويب المشاريع: يعرض «رحلة المستثمر» لكل شركة كمشروع (تقدّم، مراحل، الخطوة التالية) + مسار المشروع
import Link from "next/link";
import { BriefcaseBusiness, Building2, Check, Circle, Pencil, Plus, Search } from "lucide-react";
import { db } from "@/lib/db";
import { effectiveStage, journeySummary } from "@/lib/journey";
import { formatDate } from "@/lib/format";
import { Chip, Glass, Ico, SectionHead } from "./ui";

export default async function ProjectsV2({ clientId, base, q = "" }: { clientId: string; base: string; q?: string }) {
  const companies = await db.company.findMany({
    where: { clientId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, name: true,
      journey: {
        orderBy: { order: "asc" },
        select: { id: true, title: true, status: true, dueAt: true, doneAt: true, transaction: { select: { stage: { select: { kind: true } }, stageChangedAt: true } } },
      },
    },
  });
  const projects = companies.filter((c) => c.journey.length > 0).map((c) => {
    const stages = c.journey.map((s) => ({ ...s, eff: effectiveStage(s) }));
    const sum = journeySummary(stages.map((s) => s.eff.status));
    const next = stages.find((s) => s.eff.status === "IN_PROGRESS") ?? stages.find((s) => s.eff.status === "PENDING");
    const started = stages.some((s) => s.eff.status !== "PENDING" && s.eff.status !== "SKIPPED");
    const state: "done" | "active" | "planned" = sum.total > 0 && sum.done === sum.total ? "done" : started ? "active" : "planned";
    return { ...c, stages, sum, next, state };
  });
  const needle = q.trim().toLowerCase();
  const shown = projects.filter((p) => !needle || `${p.name} ${p.stages.map((s) => s.title).join(" ")}`.toLowerCase().includes(needle));
  const focus = shown.find((p) => p.state === "active") ?? shown[0];
  const CHIP = { active: ["warn", "قيد التنفيذ"], planned: ["info", "مخطط"], done: ["ok", "مكتمل"] } as const;

  // مسار المشروع: أربع محطات من مراحل المشروع المحوري
  const path = focus ? (() => {
    const pct = focus.sum.pct;
    const steps = ["التخطيط", "التنفيذ", "المراجعة", "الإغلاق"];
    const cur = focus.state === "done" ? 4 : focus.state === "planned" ? 0 : pct >= 85 ? 2 : 1;
    return steps.map((t, i) => ({ t, done: i < cur, current: i === cur }));
  })() : [];

  return (
    <div className="space-y-5">
      <SectionHead icon={BriefcaseBusiness} title="المشاريع" sub="مشاريع شركات العميل ومراحل تنفيذها (رحلة المستثمر)"
        actions={
          <>
            <form action={base} className="flex items-center gap-2">
              <input type="hidden" name="tab" value="projects" />
              <label className="cl-field">
                <Search size={16} aria-hidden="true" />
                <input name="pq" defaultValue={q} placeholder="ابحث في المشاريع" aria-label="ابحث في المشاريع" />
              </label>
            </form>
            <Link href={`${base}?tab=journey`} className="cl-btn-gold"><Plus size={16} aria-hidden="true" /> مشروع جديد</Link>
          </>
        } />

      {projects.length === 0 ? (
        <Glass className="p-8 text-center">
          <p className="cl-muted text-sm">لا توجد مشاريع بعد. ابدأ رحلة المستثمر لإحدى شركات العميل من «مشروع جديد».</p>
        </Glass>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
          <ul className="grid min-w-0 gap-4 lg:grid-cols-2">
            {shown.length === 0 && <Glass as="li" className="p-6 text-center lg:col-span-2"><p className="cl-muted text-sm">لا توجد نتائج مطابقة</p></Glass>}
            {shown.map((p) => {
              const [tone, label] = CHIP[p.state];
              return (
                <Glass as="li" key={p.id} className="flex min-w-0 flex-col gap-4 p-5">
                  <div className="flex items-start gap-3">
                    <Ico icon={Building2} size={48} />
                    <div className="min-w-0 flex-1">
                      <h3 className="cl-card-title line-clamp-2 text-base" title={p.name}>{p.name}</h3>
                      <p className="cl-muted text-xs">رحلة المستثمر · {p.sum.done} من {p.sum.total} مراحل</p>
                    </div>
                    <Chip tone={tone}>{label}</Chip>
                  </div>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs font-bold"><span className="cl-muted">نسبة الإنجاز</span><span>{p.sum.pct}%</span></div>
                    <div className="cl-bar" role="progressbar" aria-valuenow={p.sum.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`إنجاز ${p.name}`}><i style={{ width: `${p.sum.pct}%` }} /></div>
                  </div>
                  <ul className="space-y-1.5 text-sm">
                    {p.stages.slice(0, 6).map((s) => (
                      <li key={s.id} className={`flex items-center gap-2 ${s.eff.status === "SKIPPED" ? "opacity-50 line-through" : ""}`}>
                        {s.eff.status === "DONE"
                          ? <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#c9a45c] text-white"><Check size={13} strokeWidth={3} aria-label="مكتملة" /></span>
                          : <Circle size={18} className={`shrink-0 ${s.eff.status === "IN_PROGRESS" ? "text-[#b8862f]" : "text-[#9aa3b5]"}`} aria-label={s.eff.status === "IN_PROGRESS" ? "جارية" : "لم تبدأ"} />}
                        <span className="min-w-0 flex-1 truncate">{s.title}</span>
                        {s.eff.doneAt && <span className="cl-muted shrink-0 text-xs">{formatDate(s.eff.doneAt)}</span>}
                      </li>
                    ))}
                    {p.stages.length > 6 && <li className="cl-muted text-xs">+ {p.stages.length - 6} مراحل أخرى</li>}
                  </ul>
                  <div className="cl-tile mt-auto flex items-center gap-3 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="cl-muted text-xs">الخطوة التالية</p>
                      <p className="truncate text-sm font-bold">{p.next ? p.next.title : "اكتملت جميع المراحل"}</p>
                      {p.next?.dueAt && <p className="cl-muted text-xs">الموعد المستهدف {formatDate(p.next.dueAt)}</p>}
                    </div>
                    <Link href={`${base}?tab=journey&co=${p.id}`} className="cl-icon-btn" aria-label={`فتح رحلة ${p.name}`}><Pencil size={16} /></Link>
                  </div>
                </Glass>
              );
            })}
          </ul>

          {focus && (
            <Glass className="h-fit p-5">
              <h3 className="cl-card-title text-base">مسار المشروع</h3>
              <p className="cl-muted mb-4 truncate text-xs">{focus.name}</p>
              <ol className="relative space-y-5 ps-1">
                {path.map((s, i) => (
                  <li key={s.t} className="relative flex items-start gap-3">
                    {i < path.length - 1 && <span className={`absolute start-[15px] top-8 h-[calc(100%-4px)] w-0.5 ${s.done ? "bg-[#c9a45c]" : "bg-[#d6dbe6]"}`} aria-hidden="true" />}
                    <span className={`relative grid size-8 shrink-0 place-items-center rounded-full border-2 ${s.done ? "border-[#c9a45c] bg-[#c9a45c] text-white" : s.current ? "border-[#c9a45c] bg-white text-[#b8862f] shadow-[0_0_0_4px_rgba(201,164,92,0.2)]" : "border-[#d6dbe6] bg-white text-[#9aa3b5]"}`}>
                      {s.done ? <Check size={15} strokeWidth={3} aria-hidden="true" /> : <span className="text-xs font-bold">{i + 1}</span>}
                    </span>
                    <div className="pt-1">
                      <p className={`text-sm font-bold ${s.current ? "text-[#8a5a07]" : ""}`}>{s.t}</p>
                      {s.current && <p className="cl-muted text-xs">المرحلة الحالية</p>}
                      {s.done && <p className="cl-muted text-xs">مكتملة</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </Glass>
          )}
        </div>
      )}
    </div>
  );
}
