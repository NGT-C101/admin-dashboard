"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";

// شريط خطوات فوق النماذج الطويلة: كل خطوة مرتبطة بحقول، تتلوّن عند اكتمالها، والنقر ينقلك لأول حقل فيها
export type Step = { label: string; fields: string[]; required?: boolean };
export default function FormStepper({ steps, formSelector = "form" }: { steps: Step[]; formSelector?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState<boolean[]>(steps.map(() => false));
  const [cur, setCur] = useState(0);

  useEffect(() => {
    const form = host.current?.parentElement?.querySelector<HTMLFormElement>(formSelector);
    if (!form) return;
    const el = (n: string) => form.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[name="${n}"]`);
    const filled = (n: string) => { const e = el(n); if (!e) return false; if (e instanceof HTMLInputElement && e.type === "checkbox") return e.checked; return !!e.value && e.value !== "auto"; };
    const update = () => setDone(steps.map((s) => s.fields.some(filled)));
    const onFocus = (e: Event) => {
      const n = (e.target as HTMLElement).getAttribute("name");
      const i = steps.findIndex((s) => n && s.fields.includes(n));
      if (i >= 0) setCur(i);
    };
    update();
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    form.addEventListener("focusin", onFocus);
    return () => { form.removeEventListener("input", update); form.removeEventListener("change", update); form.removeEventListener("focusin", onFocus); };
  }, [steps, formSelector]);

  const jump = (i: number) => {
    const form = host.current?.parentElement?.querySelector(formSelector);
    const f = steps[i].fields.map((n) => form?.querySelector<HTMLElement>(`[name="${n}"]`)).find(Boolean);
    if (f) { f.scrollIntoView({ block: "center", behavior: "smooth" }); setTimeout(() => f.focus(), 250); }
    setCur(i);
  };
  const pct = Math.round((done.filter(Boolean).length / steps.length) * 100);

  return (
    <div ref={host} className="fs-wrap">
      <ol className="fs" aria-label="خطوات النموذج">
        {steps.map((s, i) => (
          <li key={s.label} className={`fs-step ${done[i] ? "is-done" : ""} ${cur === i ? "is-cur" : ""}`}>
            <button type="button" onClick={() => jump(i)} aria-current={cur === i ? "step" : undefined}>
              <span className="fs-dot" aria-hidden="true">{done[i] ? <Check size={14} strokeWidth={3} /> : i + 1}</span>
              <span className="fs-lbl">{s.label}{s.required && <span className="text-red-500"> *</span>}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="fs-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="اكتمال النموذج"><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
