// مسار التنفيذ الذكي: خطوات عمودية بحالاتها (منجزة، جارية، مقفلة)، مدة كل خطوة وتأخرها، وتحرير المسار
import { ArrowDown, ArrowUp, Check, Lock, Route, X } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { addStep, applyServicePath, deleteStep, moveStep, toggleSequential, toggleStep } from "@/app/(dashboard)/requests/workflow-actions";
import { formatDate } from "@/lib/format";
import { pathState } from "@/lib/tx-path";
import { daysAr } from "@/lib/tx-workflow";

type Step = { id: string; order: number; title: string; description: string | null; days: number | null; doneAt: Date | null; doneBy: { name: string } | null };

const DOT = {
  done: "bg-[#00a888] text-white border-[#00a888]",
  current: "bg-[var(--id-gold)] text-[#1a1206] border-[var(--id-gold)] shadow-[0_0_0_5px_rgba(201,164,92,0.22)]",
  locked: "bg-transparent text-neutral-400 border-neutral-300",
  todo: "bg-transparent text-neutral-500 border-neutral-400",
} as const;
const STATUS = { done: "منجزة", current: "الخطوة الحالية", locked: "مقفلة", todo: "متاحة" } as const;

export default function PathStepper({ txId, steps, sequential, createdAt, open, canToggle, canEdit, servicePathCount }: {
  txId: string; steps: Step[]; sequential: boolean; createdAt: Date; open: boolean; canToggle: boolean; canEdit: boolean; servicePathCount: number;
}) {
  if (!steps.length && !canEdit) return null;
  const view = pathState(steps, { sequential, createdAt, open });
  const done = view.filter((s) => s.status === "done").length;
  const pct = steps.length ? Math.round((done / steps.length) * 100) : 0;
  const lastDoneIdx = view.map((s) => s.status).lastIndexOf("done");

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><Route size={18} className="text-[var(--id-gold)]" aria-hidden="true" /> مسار التنفيذ</h2>
        {sequential && <span className="inline-flex items-center gap-1 rounded-full border border-[var(--id-gold)]/60 px-2 py-0.5 text-[11px] font-semibold"><Lock size={11} aria-hidden="true" /> متسلسل</span>}
        {steps.length > 0 && <span className="nx-num ms-auto text-sm font-semibold">{done}/{steps.length} — {pct}%</span>}
      </div>
      {steps.length > 0 && (
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="إنجاز المسار">
          <div className="h-full rounded-full bg-[#00a888]" style={{ width: `${pct}%` }} />
        </div>
      )}

      {steps.length === 0 && (
        <div className="mt-3 text-sm text-neutral-500">
          <p>لا يوجد مسار لهذه المعاملة. أضف خطواتها هنا{servicePathCount > 0 ? "، أو انسخ مسار خدمتها." : "، أو عرّف مسار الخدمة من «مسارات الخدمات ومددها»."}</p>
          {canEdit && servicePathCount > 0 && (
            <form action={applyServicePath} className="mt-2"><input type="hidden" name="id" value={txId} />
              <button className="btn-secondary !py-1.5 !text-xs">تطبيق مسار الخدمة ({servicePathCount} خطوات)</button>
            </form>
          )}
        </div>
      )}

      <ol className="mt-4 space-y-0">
        {view.map((s, i) => {
          const last = i === view.length - 1;
          // الإنجاز متاح للخطوة الجارية/المتاحة، وإلغاؤه لآخر خطوة منجزة في المسار المتسلسل
          const togglable = canToggle && open && (s.status === "current" || s.status === "todo" || (s.status === "done" && (!sequential || i === lastDoneIdx)));
          return (
            <li key={s.id} className="relative flex gap-3 pb-5 last:pb-0">
              {!last && <span className={`absolute top-9 bottom-0 start-[17px] w-0.5 ${s.status === "done" ? "bg-[#00a888]" : "bg-neutral-200"}`} aria-hidden="true" />}
              <span className={`relative z-[1] grid size-9 shrink-0 place-items-center rounded-full border-2 text-sm font-bold ${DOT[s.status]}`} aria-hidden="true">
                {s.status === "done" ? <Check size={17} /> : s.status === "locked" ? <Lock size={14} /> : <span className="nx-num">{i + 1}</span>}
              </span>
              <div className={`min-w-0 flex-1 rounded-xl border p-3 ${s.status === "current" ? (s.late ? "border-[#e76624]/70" : "border-[var(--id-gold)]/70") : "border-neutral-200"} ${s.status === "locked" ? "opacity-70" : ""}`}>
                <div className="flex flex-wrap items-start gap-2">
                  <p className={`min-w-0 flex-1 font-semibold ${s.status === "done" ? "text-neutral-500" : ""}`}>{s.title}</p>
                  <span className="text-[11px] text-neutral-500">{STATUS[s.status]}</span>
                </div>
                {s.description && <p className="mt-1 whitespace-pre-line text-sm text-neutral-600">{s.description}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
                  {s.days && <span>المدة المستهدفة: {daysAr(s.days)}</span>}
                  {s.status === "current" && s.inDays !== null && (
                    <span className={s.late ? "font-semibold text-[#c2410c]" : ""}>جارية منذ {daysAr(s.inDays)}{s.late && ` — متأخرة ${daysAr(s.inDays - s.days!)}`}</span>
                  )}
                  {s.doneAt && <span>{s.doneBy?.name ?? "—"} — <span className="nx-num">{formatDate(s.doneAt)}</span></span>}
                  {s.status === "locked" && <span>تُفتح بعد إنجاز ما قبلها</span>}
                </div>
                {(togglable || canEdit) && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {togglable && (
                      <form action={toggleStep}><input type="hidden" name="id" value={s.id} />
                        <button className={s.doneAt ? "btn-secondary !px-2.5 !py-1 !text-xs" : "btn-primary !px-2.5 !py-1 !text-xs"}>{s.doneAt ? "إلغاء الإنجاز" : "تم إنجاز الخطوة"}</button>
                      </form>
                    )}
                    {canEdit && !s.doneAt && (
                      <>
                        {i > 0 && !view[i - 1].doneAt && <form action={moveStep}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="dir" value="up" /><button className="rounded-lg border border-neutral-200 p-1 text-neutral-500 hover:text-neutral-800" aria-label={`نقل «${s.title}» لأعلى`}><ArrowUp size={14} /></button></form>}
                        {!last && <form action={moveStep}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="dir" value="down" /><button className="rounded-lg border border-neutral-200 p-1 text-neutral-500 hover:text-neutral-800" aria-label={`نقل «${s.title}» لأسفل`}><ArrowDown size={14} /></button></form>}
                      </>
                    )}
                    {canEdit && (
                      <form action={deleteStep} className="ms-auto"><input type="hidden" name="id" value={s.id} />
                        <button className="rounded-lg p-1 text-neutral-400 hover:text-rose-600" aria-label={`حذف الخطوة: ${s.title}`}><X size={14} /></button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {canEdit && (
        <div className="mt-5 space-y-3 border-t border-neutral-100 pt-4">
          <ActionForm action={addStep} submitLabel="إضافة خطوة" className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_6rem] [&>button]:justify-self-start">
            <input type="hidden" name="id" value={txId} />
            <input name="title" required maxLength={200} placeholder="عنوان الخطوة" className="input" aria-label="عنوان الخطوة الجديدة" />
            <input name="days" type="number" min={1} max={365} placeholder="أيام" className="input" aria-label="المدة المستهدفة للخطوة بالأيام" />
            <input name="description" maxLength={300} placeholder="الوصف: ما المطلوب في هذه الخطوة (اختياري)" className="input sm:col-span-2" aria-label="وصف الخطوة" />
          </ActionForm>
          {steps.length > 1 && (
            <form action={toggleSequential} className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
              <input type="hidden" name="id" value={txId} />
              <span>{sequential ? "الخطوات تُنجز بالترتيب." : "يمكن إنجاز الخطوات بأي ترتيب."}</span>
              <button className="link">{sequential ? "إلغاء التسلسل لهذه المعاملة" : "تفعيل التسلسل"}</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
