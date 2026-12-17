"use client";

// بحث بسيط: بيضيف ?q= للرابط. الفلاتر (children) على الجوال تُطوى خلف زر «تصفية» مع عدد الفلاتر المفعّلة
import { useEffect, useId, useRef, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";

export default function SearchBox({ placeholder, defaultValue, children }: {
  placeholder: string; defaultValue?: string; children?: React.ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const id = useId();

  // عدد الفلاتر التي لها قيمة غير الافتراضية (يُحسب من الحقول نفسها)
  useEffect(() => {
    const els = form.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement>(".sb-filters select, .sb-filters input:not([type=hidden])");
    let n = 0;
    els?.forEach((el) => {
      if (el instanceof HTMLSelectElement) { if (el.selectedIndex > 0 && el.value !== "") n++; }
      else if (el.type === "checkbox" ? el.checked : el.value) n++;
    });
    setActive(n);
  }, []);

  return (
    <form ref={form} className="sb flex flex-wrap gap-2">
      <div className="relative min-w-0 flex-1 sm:min-w-56">
        <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400" aria-hidden="true" />
        <input name="q" defaultValue={defaultValue} placeholder={placeholder} className="input pr-9" aria-label="بحث" />
      </div>
      {children && (
        <button type="button" className="btn-secondary sm:!hidden" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
          <SlidersHorizontal size={16} aria-hidden="true" /> تصفية{active > 0 && <span className="sb-count">{active}</span>}
        </button>
      )}
      {children && <div id={id} className={`sb-filters ${open ? "is-open" : ""}`}>{children}</div>}
      <button className="btn-secondary">بحث</button>
    </form>
  );
}
