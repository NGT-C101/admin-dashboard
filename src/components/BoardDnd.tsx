"use client";

// السحب والإفلات في لوحة المتابعة: اسحب البطاقة إلى عمود مرحلة أخرى لنقلها (مع احترام شروط المراحل)
import { createContext, useContext, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { moveTxStage } from "@/app/(dashboard)/requests/workflow-actions";

type Ctx = { enabled: boolean; dragging: string | null; setDragging: (v: string | null) => void; drop: (stageId: string) => void; pending: boolean };
const C = createContext<Ctx>({ enabled: false, dragging: null, setDragging: () => {}, drop: () => {}, pending: false });

export function BoardDnd({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const drop = (stageId: string) => {
    const id = dragging;
    setDragging(null);
    if (!id) return;
    start(async () => {
      const r = await moveTxStage(id, stageId);
      setMsg(r.error || r.ok ? r : null);
      if (r.ok) router.refresh();
    });
  };
  return (
    <C.Provider value={{ enabled, dragging, setDragging, drop, pending }}>
      {enabled && <p className="hidden text-xs text-navy-200 lg:block">اسحب البطاقة إلى عمود آخر لنقل المعاملة إلى تلك المرحلة.</p>}
      {msg && (
        <p role={msg.error ? "alert" : "status"} className={`card p-3 text-sm font-semibold ${msg.error ? "text-rose-700" : "text-emerald-700"}`}>
          {msg.error ?? msg.ok} <button type="button" onClick={() => setMsg(null)} className="ms-2 text-xs font-normal text-neutral-500 hover:underline">إخفاء</button>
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
      className={`${className ?? ""} ${over && dragging ? "ring-2 ring-gold-500" : ""}`}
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
      onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", id); setDragging(id); }}
      onDragEnd={() => setDragging(null)}
      className={`cursor-grab active:cursor-grabbing ${dragging === id ? "opacity-40" : ""}`}
    >
      {children}
    </div>
  );
}
