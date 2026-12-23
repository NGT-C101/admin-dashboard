"use client";

import { useCallback, useEffect, useState } from "react";

// جولة تعريفية قصيرة: تسلّط الضوء على أهم أجزاء المنصة خطوة بخطوة (من Ctrl K «جولة» أو من «ما الجديد»)
type Step = { sel: string; title: string; text: string };
const STEPS: Step[] = [
  { sel: 'nav[aria-label="القائمة الرئيسية"]', title: "القائمة الرئيسية", text: "كل أقسام المنصة هنا. مرّر الفأرة على أي أيقونة لترى اسمها." },
  { sel: 'input[aria-label="البحث في المنصة"]', title: "البحث والأوامر", text: "ابحث عن عميل أو معاملة أو موظف، أو اكتب أمراً مثل «فاتورة جديدة». الاختصار: Ctrl K." },
  { sel: 'button[aria-label^="الإشعارات"]', title: "الإشعارات", text: "كل ما يخصك يصلك هنا، والعدد يظهر أيضاً في عنوان المتصفح." },
  { sel: '[role="group"][aria-label="الوضع"]', title: "الوضع الداكن والفاتح", text: "اختر المظهر المريح لك. حجم الخط والكثافة من «حسابي ← المظهر»." },
  { sel: 'summary[aria-label="قائمة الحساب"]', title: "حسابك", text: "كلمة المرور، والتحقق بخطوتين، والأجهزة، وإعدادات المظهر." },
  { sel: 'button[title="Ctrl + Shift + F"]', title: "اسأل فوزي", text: "المساعد الذكي: يلخّص ويقترح ويجيب بحسب صلاحياتك. ردوده للعملاء تُراجع دائماً قبل الإرسال." },
];

export default function Tour() {
  const [i, setI] = useState(-1);
  const [box, setBox] = useState<DOMRect | null>(null);
  const steps = STEPS;

  const visible = useCallback((s: Step) => {
    const el = document.querySelector<HTMLElement>(s.sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? el : null;
  }, []);

  const goTo = useCallback((n: number, dir = 1) => {
    let k = n;
    while (k >= 0 && k < steps.length && !visible(steps[k])) k += dir;
    if (k < 0 || k >= steps.length) { setI(-1); try { localStorage.setItem("ngt-tour", "1"); } catch { /* */ } return; }
    const el = visible(steps[k])!;
    el.scrollIntoView({ block: "nearest" });
    setBox(el.getBoundingClientRect());
    setI(k);
  }, [steps, visible]);

  useEffect(() => {
    const start = () => goTo(0);
    window.addEventListener("ngt:tour", start);
    return () => window.removeEventListener("ngt:tour", start);
  }, [goTo]);

  useEffect(() => {
    if (i < 0) return;
    const re = () => { const el = visible(steps[i]); if (el) setBox(el.getBoundingClientRect()); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") goTo(99);
      else if (e.key === "ArrowLeft" || e.key === "Enter") { e.preventDefault(); goTo(i + 1); }
      else if (e.key === "ArrowRight") goTo(i - 1, -1);
    };
    addEventListener("resize", re); addEventListener("scroll", re, true); addEventListener("keydown", key);
    return () => { removeEventListener("resize", re); removeEventListener("scroll", re, true); removeEventListener("keydown", key); };
  }, [i, goTo, steps, visible]);

  if (i < 0 || !box) return null;
  const pad = 8;
  // عنصر طويل (مثل القائمة الجانبية): البطاقة بجانبه؛ وإلا تحته أو فوقه
  const side = box.height > innerHeight * 0.45;
  const below = !side && box.bottom + 190 < innerHeight;
  const left = side
    ? (box.left > innerWidth / 2 ? Math.max(16, box.left - 336) : Math.min(innerWidth - 336, box.right + 16))
    : Math.min(Math.max(16, box.left + box.width / 2 - 160), innerWidth - 336);
  const s = steps[i];
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-t">
      <div className="tour-hole" style={{ top: box.top - pad, left: box.left - pad, width: box.width + pad * 2, height: box.height + pad * 2 }} />
      <div className="tour-card" style={side ? { top: Math.max(90, Math.min(box.top + 40, innerHeight - 220)), left } : { top: below ? box.bottom + 16 : undefined, bottom: below ? undefined : innerHeight - box.top + 16, left }}>
        <p className="tour-n">{i + 1} / {steps.length}</p>
        <h2 id="tour-t">{s.title}</h2>
        <p>{s.text}</p>
        <div className="tour-acts">
          <button type="button" onClick={() => goTo(99)} className="tour-skip">إنهاء</button>
          <span className="flex-1" />
          {i > 0 && <button type="button" onClick={() => goTo(i - 1, -1)} className="tour-btn">السابق</button>}
          <button type="button" onClick={() => goTo(i + 1)} className="tour-btn is-main" autoFocus>{i === steps.length - 1 ? "تم" : "التالي"}</button>
        </div>
      </div>
    </div>
  );
}
