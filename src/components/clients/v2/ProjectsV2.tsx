// تبويب المشاريع: يعرض «رحلة المستثمر» لكل شركة كمشروع (تقدّم، مراحل، الخطوة التالية) + مسار المشروع
import Link from "next/link";
import { BriefcaseBusiness, Building2, CalendarDays, Check, ChevronLeft, Circle, Flag, MoreHorizontal, Pencil, Plus, RefreshCw, Search, Workflow } from "lucide-react";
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
  const CHIP = { active: ["ok", "قيد التنفيذ"], planned: ["info", "مخطط"], done: ["ok", "مكتمل"] } as const;

  // مسار المشروع: أربع محطات من مراحل المشروع المحوري
  const path = focus ? (() => {
    const pct = focus.sum.pct;
    const steps = ["التخطيط", "التنفيذ", "المراجعة", "الإغلاق"];
    const cur = focus.state === "done" ? 4 : focus.state === "planned" ? 0 : pct >= 85 ? 2 : 1;
    return steps.map((t, i) => ({ t, done: i < cur, current: i === cur }));
  })() : [];

  const search = (
    <form action={base} className="flex items-center gap-2">
      <input type="hidden" name="tab" value="projects" />
      <label className="cl-field">
        <Search size={16} aria-hidden="true" />
        <input name="pq" defaultValue={q} placeholder="ابحث في المشاريع" aria-label="ابحث في المشاريع" />
      </label>
    </form>
  );

  // كما في الصورة: لوح فضي واحد يضم العنوان وبطاقات المشاريع ومسار المشروع
  return (
    <Glass className="space-y-5 p-4 sm:p-6">
      <SectionHead icon={BriefcaseBusiness} title="المشاريع" sub="إدارة ومتابعة مشاريع شركات العميل وخطوات تنفيذها (رحلة المستثمر)"
        actions={<>{search}<Link href={`${base}?tab=journey`} className="cl-btn-gold"><Plus size={16} aria-hidden="true" /> مشروع جديد</Link></>} />

      {projects.length === 0 ? (
        <div className="cl-tile p-8 text-center">
          <p className="cl-muted text-sm">لا توجد مشاريع بعد. ابدأ رحلة المستثمر لإحدى شركات العميل من «مشروع جديد».</p>
        </div>
      ) : (
        <>
          <ul className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shown.length === 0 && <li className="cl-tile p-6 text-center md:col-span-2 xl:col-span-3"><p className="cl-muted text-sm">لا توجد نتائج مطابقة</p></li>}
            {shown.map((p) => {
              const [tone, label] = CHIP[p.state];
              const StateIcon = p.state === "planned" ? CalendarDays : p.state === "done" ? Check : RefreshCw;
              return (
                <li key={p.id} className="cl-tile flex min-w-0 flex-col gap-4 p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <Ico icon={Building2} size={56} />
                    <div className="min-w-0 flex-1">
                      <h3 className="cl-card-title line-clamp-2 text-base" title={p.name}>{p.name}</h3>
                      <p className="cl-muted text-xs">رحلة المستثمر · {p.sum.done} من {p.sum.total} مراحل</p>
                    </div>
                    <Chip tone={tone}><StateIcon size={14} aria-hidden="true" />{label}</Chip>
                  </div>
                  <div className="flex items-center gap-3 rounded-xl bg-white/70 px-3 py-2">
                    <div className="cl-bar is-green flex-1" role="progressbar" aria-valuenow={p.sum.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`إنجاز ${p.name}`}><i style={{ width: `${p.sum.pct}%` }} /></div>
                    <span className="shrink-0 text-sm font-extrabold" dir="ltr">{p.sum.pct} %</span>
                  </div>
                  <ul className="space-y-2 text-sm">
                    {p.stages.slice(0, 6).map((s) => (
                      <li key={s.id} className={`flex items-center gap-2 ${s.eff.status === "SKIPPED" ? "opacity-50 line-through" : ""}`}>
                        {s.eff.status === "DONE"
                          ? <span className="cl-done grid size-5 shrink-0 place-items-center rounded-full"><Check size={13} strokeWidth={3} aria-label="مكتملة" /></span>
                          : <Circle size={20} className={`shrink-0 ${s.eff.status === "IN_PROGRESS" ? "text-[var(--id-gold-deep)]" : "text-[#9aa3b5]"}`} aria-label={s.eff.status === "IN_PROGRESS" ? "جارية" : "لم تبدأ"} />}
                        <span className="min-w-0 flex-1 truncate font-semibold">{s.title}</span>
                        {s.eff.doneAt && <span className="cl-muted shrink-0 text-xs">{formatDate(s.eff.doneAt)}</span>}
                      </li>
                    ))}
                    {p.stages.length > 6 && <li className="cl-muted text-xs">+ {p.stages.length - 6} مراحل أخرى</li>}
                  </ul>
                  <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-[var(--id-ink)]/10 pt-3">
                    <Link href={`${base}?tab=journey&co=${p.id}`} className="cl-pill">الخطوة التالية <ChevronLeft size={15} aria-hidden="true" /></Link>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-bold">{p.next ? p.next.title : "اكتملت جميع المراحل"}</p>
                      {p.next?.dueAt && <p className="cl-muted text-[11px]">الموعد المستهدف {formatDate(p.next.dueAt)}</p>}
                    </div>
                    <Link href={`${base}?tab=journey&co=${p.id}`} className="cl-icon-btn" aria-label={`تعديل رحلة ${p.name}`}><Pencil size={16} /></Link>
                    <Link href={`/clients/companies/${p.id}`} className="cl-icon-btn" aria-label={`ملف ${p.name}`}><MoreHorizontal size={18} /></Link>
                  </div>
                </li>
              );
            })}
          </ul>

          {focus && (
            <div className="cl-tile flex flex-col gap-5 p-4 sm:p-5 lg:flex-row lg:items-center">
              <div className="flex shrink-0 items-start gap-2 lg:w-56">
                <Workflow size={26} strokeWidth={1.7} className="cl-gold-ic shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h3 className="cl-card-title text-base">مسار المشروع</h3>
                  <p className="cl-muted truncate text-xs">المراحل الرئيسية لتنفيذ المشروع · {focus.name}</p>
                </div>
              </div>
              <ol className="grid flex-1 grid-cols-4 gap-1">
                {path.map((s, i) => (
                  <li key={s.t} className="relative flex flex-col items-center gap-1.5 text-center">
                    {i < path.length - 1 && <span className={`absolute top-4 h-0.5 w-full ${s.done ? "bg-[var(--id-gold)]" : "bg-[#d6dbe6]"}`} style={{ insetInlineStart: "50%" }} aria-hidden="true" />}
                    <span className={`relative grid size-8 place-items-center rounded-full ${s.done ? "cl-done" : s.current ? "border-2 border-[var(--id-gold)] bg-[var(--id-gold-hi)] text-[var(--id-gold-ink)] shadow-[0_0_0_5px_rgba(201,164,92,0.25)]" : "border-2 border-[#d6dbe6] bg-white text-[#9aa3b5]"}`}>
                      {s.done ? <Check size={16} strokeWidth={3} aria-hidden="true" /> : i === path.length - 1 ? <Flag size={14} aria-hidden="true" /> : <span className="size-2.5 rounded-full bg-current opacity-60" />}
                    </span>
                    <p className="text-sm font-extrabold">{s.t}</p>
                    {s.current ? <span className="cl-pill !px-2.5 !py-0.5 !text-[11px]">المرحلة الحالية</span>
                      : <p className="cl-muted text-xs">{s.done ? "تم الانتهاء" : "قريباً"}</p>}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </>
      )}
    </Glass>
  );
}
