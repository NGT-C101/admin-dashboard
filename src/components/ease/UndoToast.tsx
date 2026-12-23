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
  // عدّاد ثوانٍ واضح بجانب «تراجع»
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!job) return;
    const end = Date.now() + UNDO_MS;
    setLeft(Math.ceil(UNDO_MS / 1000));
    const iv = window.setInterval(() => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 250);
    return () => clearInterval(iv);
  }, [job]);
  // اختصار: Ctrl/⌘+Z يتراجع أثناء المهلة
  useEffect(() => {
    if (!job) return;
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !(e.target as HTMLElement)?.closest?.("input, textarea, [contenteditable]")) { e.preventDefault(); undo(); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [job]);
  if (!job) return null;
  return (
    <div key={job.id} role="status" className="undo-toast">
      <Trash2 size={17} className="shrink-0 text-rose-300" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{job.label}</span>
      <button type="button" onClick={undo} className="undo-btn"><RotateCcw size={15} aria-hidden="true" /> تراجع <span className="undo-sec nx-num" aria-label={`${left} ثوانٍ متبقية`}>{left}</span></button>
      <span className="undo-bar" style={{ animationDuration: `${UNDO_MS}ms` }} aria-hidden="true" />
    </div>
  );
}
