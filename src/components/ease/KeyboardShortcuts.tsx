"use client";

// اختصارات لوحة المفاتيح (تعمل بالعربي والإنجليزي لأنها تعتمد على موضع الزر لا الحرف):
//   /  البحث        N  معاملة جديدة        G ثم حرف  للتنقل        ?  قائمة الاختصارات
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Keyboard, X } from "lucide-react";

export type Jump = { code: string; key: string; label: string; href: string };

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export default function KeyboardShortcuts({ canAddTx, jumps }: { canAddTx: boolean; jumps: Jump[] }) {
  const router = useRouter();
  const [help, setHelp] = useState(false);
  const [gMode, setGMode] = useState(false);
  const gTimer = useRef(0);
  const dlg = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const show = () => setHelp(true);
    window.addEventListener("ngt:shortcuts", show);
    return () => window.removeEventListener("ngt:shortcuts", show);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector("dialog[open]:not(.kb-help)")) return;
      if (gMode) {
        const j = jumps.find((x) => x.code === e.code);
        setGMode(false); clearTimeout(gTimer.current);
        if (j) { e.preventDefault(); router.push(j.href); }
        return;
      }
      if (e.code === "Slash" && e.shiftKey) { e.preventDefault(); setHelp((h) => !h); return; }
      if (e.code === "Slash") { e.preventDefault(); window.dispatchEvent(new Event("ngt:search")); return; }
      if (e.code === "KeyF" && !e.shiftKey) { e.preventDefault(); window.dispatchEvent(new Event("ngt:focus")); return; }
      if (e.code === "KeyN" && canAddTx && !e.shiftKey) { e.preventDefault(); router.push("/requests/all/new"); return; }
      if (e.code === "KeyG" && jumps.length) { setGMode(true); clearTimeout(gTimer.current); gTimer.current = window.setTimeout(() => setGMode(false), 1500); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [gMode, jumps, canAddTx, router]);

  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (help && !d.open) d.showModal();
    if (!help && d.open) d.close();
  }, [help]);

  const rows: [string[], string][] = [
    [["/"], "البحث في المنصة"],
    ...(canAddTx ? [[["N"], "معاملة جديدة"] as [string[], string]] : []),
    [["F"], "وضع التركيز (إخفاء القائمة الجانبية)"] as [string[], string],
    ...jumps.map((j) => [["G", j.key], `الانتقال إلى ${j.label}`] as [string[], string]),
    [["Ctrl", "K"], "البحث (من أي مكان حتى أثناء الكتابة)"],
    [["?"], "عرض هذه القائمة"],
    [["Esc"], "إغلاق"],
  ];

  return (
    <>
      {gMode && <div className="kb-gmode" role="status">G … اختر الوجهة</div>}
      <dialog ref={dlg} className="kb-help" onClose={() => setHelp(false)} onClick={(e) => { if (e.target === e.currentTarget) setHelp(false); }} aria-labelledby="kb-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="kb-title" className="flex items-center gap-2 text-lg font-bold"><Keyboard size={20} className="text-gold-400" aria-hidden="true" /> اختصارات لوحة المفاتيح</h2>
          <button type="button" onClick={() => setHelp(false)} aria-label="إغلاق" className="rounded-lg p-1.5 hover:bg-white/10"><X size={18} /></button>
        </div>
        <ul className="mt-4 space-y-2">
          {rows.map(([keys, label]) => (
            <li key={label} className="flex items-center justify-between gap-4 text-sm">
              <span>{label}</span>
              <span className="flex shrink-0 items-center gap-1" dir="ltr">{keys.map((k, i) => <kbd key={i} className="kb-key">{k}</kbd>)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-white/60">تعمل الاختصارات ولوحة المفاتيح بالعربي أيضاً، ولا تعمل أثناء الكتابة داخل حقل.</p>
      </dialog>
    </>
  );
}
