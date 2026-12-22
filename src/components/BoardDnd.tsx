"use client";

// السحب والإفلات في لوحة المتابعة: اسحب البطاقة إلى عمود مرحلة أخرى لنقلها (مع احترام شروط المراحل)
import { createContext, useContext, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { flashLanded, liftForDrag } from "@/lib/drag-lift";
import { celebrate } from "@/lib/celebrate";
import { moveTxStage } from "@/app/(dashboard)/requests/workflow-actions";

type Ctx = { enabled: boolean; dragging: string | null; setDragging: (v: string | null) => void; drop: (stageId: string) => void; move: (id: string, stageId: string) => void; pending: boolean };
const C = createContext<Ctx>({ enabled: false, dragging: null, setDragging: () => {}, drop: () => {}, move: () => {}, pending: false });

export function BoardDnd({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const move = (id: string, stageId: string) =>
    start(async () => {
      const r = await moveTxStage(id, stageId);
      setMsg(r.error || r.ok ? r : null);
      if (r.done) celebrate();
      if (r.ok) { router.refresh(); setTimeout(() => flashLanded(id), 500); }
    });
  const drop = (stageId: string) => {
    const id = dragging;
    setDragging(null);
    if (id) move(id, stageId);
  };
  return (
    <C.Provider value={{ enabled, dragging, setDragging, drop, move, pending }}>
      {enabled && <p className="hidden text-xs text-[var(--nx-muted,#8a96a3)] lg:block">اسحب البطاقة إلى عمود آخر لنقل المعاملة إلى تلك المرحلة. على الجوال استخدم «نقل إلى» أسفل البطاقة.</p>}
      {msg && (
        <p role={msg.error ? "alert" : "status"} className={`rounded-xl border p-3 text-sm font-semibold ${msg.error ? "border-rose-400/50 bg-rose-500/10 text-rose-300" : "border-emerald-400/50 bg-emerald-500/10 text-emerald-300"}`}>
          {msg.error ?? msg.ok} <button type="button" onClick={() => setMsg(null)} className="ms-2 text-xs font-normal opacity-70 hover:underline">إخفاء</button>
        </p>
      )}
      <div className={pending ? "pointer-events-none opacity-70" : ""}>{children}</div>
    </C.Provider>
  );
}

export function DropColumn({ stageId, className, children }: { stageId: string; className?: string; children: React.ReactNode }) {
  const { enabled, dragging, drop } = useContext(C);
  const [over, setOver] = useState(false);
  if (!enabled) return <div className={className}>{children}</div>;
  return (
    <div
      data-stage={stageId}
      className={`${className ?? ""} fx-drop ${over && dragging ? "is-over ring-2 ring-gold-500" : ""}`}
      onDragOver={(e) => { if (dragging) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); drop(stageId); }}
    >
      {children}
    </div>
  );
}

export function DragCard({ id, children }: { id: string; children: React.ReactNode }) {
  const { enabled, dragging, setDragging } = useContext(C);
  if (!enabled) return <>{children}</>;
  return (
    <div
      draggable
      data-drag-id={id}
      onDragStart={(e) => { liftForDrag(e.currentTarget); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", id); setDragging(id); }}
      onDragEnd={() => setDragging(null)}
      className={`cursor-grab active:cursor-grabbing ${dragging === id ? "fx-drag-src" : ""}`}
    >
      {children}
    </div>
  );
}

// نقل بدون سحب (الجوال واللمس): قائمة «نقل إلى» أسفل البطاقة
export function MoveSelect({ id, current, stages }: { id: string; current: string; stages: { id: string; name: string }[] }) {
  const { enabled, move } = useContext(C);
  if (!enabled) return null;
  return (
    <select aria-label="نقل المعاملة إلى مرحلة" value="" onChange={(e) => e.target.value && move(id, e.target.value)}
      className="mt-1.5 w-full rounded-lg border border-[var(--nx-line,#3a4244)] bg-transparent px-2 py-1 text-xs text-[var(--nx-muted,#8a96a3)] lg:hidden">
      <option value="">نقل إلى…</option>
      {stages.filter((s) => s.id !== current).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}
