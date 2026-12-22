"use client";

// شريط «تم الحذف — تراجع» أسفل الشاشة: الحذف يتم فعلاً بعد ٥ ثوانٍ إن لم يُضغط «تراجع»
import { useEffect, useRef, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { UNDO_MS, type UndoJob } from "@/lib/undo";

export default function UndoToast() {
  const [job, setJob] = useState<UndoJob | null>(null);
  const timer = useRef<number>(0);
  const cur = useRef<UndoJob | null>(null);

  useEffect(() => {
    const flush = () => {
      const j = cur.current;
      cur.current = null;
      clearTimeout(timer.current);
      if (j) j.run();
    };
    const onJob = (e: Event) => {
      flush(); // حذف سابق ما زال ينتظر: يُنفَّذ الآن
      const j = (e as CustomEvent<UndoJob>).detail;
      cur.current = j;
      setJob(j);
      timer.current = window.setTimeout(() => { flush(); setJob(null); }, UNDO_MS);
    };
    // إغلاق الصفحة أثناء المهلة: تحذير، لأن الحذف لن يتم
    const onLeave = (e: BeforeUnloadEvent) => { if (cur.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("ngt:undoable", onJob);
    window.addEventListener("beforeunload", onLeave);
    return () => { window.removeEventListener("ngt:undoable", onJob); window.removeEventListener("beforeunload", onLeave); };
  }, []);

  const undo = () => { clearTimeout(timer.current); cur.current = null; setJob(null); };
  if (!job) return null;
  return (
    <div key={job.id} role="status" className="undo-toast">
      <Trash2 size={17} className="shrink-0 text-rose-300" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{job.label}</span>
      <button type="button" onClick={undo} className="undo-btn"><RotateCcw size={15} aria-hidden="true" /> تراجع</button>
      <span className="undo-bar" style={{ animationDuration: `${UNDO_MS}ms` }} aria-hidden="true" />
    </div>
  );
}
