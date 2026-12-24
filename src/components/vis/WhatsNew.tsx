"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Sparkles, X } from "lucide-react";
import { CHANGELOG, LATEST } from "@/lib/changelog";

// بطاقة «جديد في المنصة» تظهر مرة بعد كل تحديث، ونافذة كاملة من Ctrl K («ما الجديد»)
const KEY = "ngt-seen-version";
export default function WhatsNew() {
  const [card, setCard] = useState(false);
  // على ماك يظهر الاختصار ⌘K بدلاً من Ctrl K
  const [mac, setMac] = useState(false);
  useEffect(() => { setMac(/Mac|iPhone|iPad/.test(navigator.platform)); }, []);
  const keys = (t: string) => (mac ? t.replace(/Ctrl K/g, "⌘K") : t);
  const dlg = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    try {
      const seen = localStorage.getItem(KEY);
      // أول استخدام للمتصفح: نسجّل الإصدار بدون إزعاج
      if (!seen) localStorage.setItem(KEY, LATEST);
      else if (seen !== LATEST) setTimeout(() => setCard(true), 1800);
    } catch { /* التخزين غير متاح */ }
    const open = () => { setCard(false); dlg.current?.showModal(); };
    window.addEventListener("ngt:whatsnew", open);
    return () => window.removeEventListener("ngt:whatsnew", open);
  }, []);
  const dismiss = () => { setCard(false); try { localStorage.setItem(KEY, LATEST); } catch { /* */ } };
  const latest = CHANGELOG[0];

  return (
    <>
      {card && (
        <aside className="wn-card print:hidden" role="status" aria-label="جديد في المنصة">
          <button type="button" onClick={dismiss} className="wn-x" aria-label="إغلاق"><X size={15} /></button>
          <p className="wn-kick"><Sparkles size={14} aria-hidden="true" /> جديد في المنصة</p>
          <ul>{latest.items.slice(0, 3).map((i) => <li key={i.title}><b>{i.title}</b></li>)}</ul>
          <button type="button" className="wn-more" onClick={() => { dismiss(); dlg.current?.showModal(); }}>اعرض كل الجديد ({latest.items.length})</button>
        </aside>
      )}
      <dialog ref={dlg} className="wn-dlg" aria-labelledby="wn-title" onClick={(e) => { if (e.target === e.currentTarget) dlg.current?.close(); }}>
        <div className="wn-head">
          <h2 id="wn-title"><Sparkles size={18} aria-hidden="true" /> ما الجديد في المنصة</h2>
          <button type="button" onClick={() => dlg.current?.close()} className="wn-x" aria-label="إغلاق"><X size={17} /></button>
        </div>
        <div className="wn-body">
          <button type="button" className="wn-tour" onClick={() => { dlg.current?.close(); setTimeout(() => window.dispatchEvent(new Event("ngt:tour")), 200); }}>ابدأ جولة تعريفية قصيرة ←</button>
          {CHANGELOG.map((r, ri) => (
            <section key={r.version}>
              <p className="wn-date">{r.date}{ri === 0 && <span>الأحدث</span>}</p>
              <ul className="wn-list">
                {r.items.map((i) => (
                  <li key={i.title}>
                    <b>{i.title}</b>
                    <span>{keys(i.desc)}</span>
                    {i.href && <Link href={i.href} onClick={() => dlg.current?.close()} className="wn-link">افتح ←</Link>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </dialog>
    </>
  );
}
