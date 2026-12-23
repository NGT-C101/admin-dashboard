"use client";

import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";

// زرار يفتح/يقفل فورم الإضافة
export default function Collapsible({ label, children, defaultOpen = false, id }: {
  label: string; children: React.ReactNode; defaultOpen?: boolean; id?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  // رابط ينتهي بـ #id (من أوامر Ctrl K مثلاً) يفتح الفورم مباشرة
  useEffect(() => {
    if (!id) return;
    const check = () => { if (location.hash === `#${id}`) { setOpen(true); setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "smooth" }), 60); } };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, [id]);
  return (
    <div className="card scroll-mt-24" id={id}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full flex items-center justify-between p-4 font-semibold">
        <span className="flex items-center gap-2">{open ? <X key="x" size={18} className="fx-spin-in" /> : <Plus key="p" size={18} className="fx-spin-in" />} {label}</span>
      </button>
      {open && <div className="fx-expand border-t border-neutral-100 p-4">{children}</div>}
    </div>
  );
}
