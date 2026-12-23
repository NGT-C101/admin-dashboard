"use client";

import { useEffect, useState } from "react";
import { ArrowUp, MessageSquarePlus } from "lucide-react";

// شريط مختصر يثبت أعلى صفحة المعاملة عند التمرير بعد «جواز المعاملة»: الرقم والعنوان والمرحلة والتقدم واختصارات
export default function TxStickyBar({ number, title, progress, due, children }: {
  number: string; title: string; progress: number | null; due: string | null; children?: React.ReactNode;
}) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = document.querySelector('section[aria-label="جواز المعاملة"]');
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top < 0), { rootMargin: "-80px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const comment = () => {
    const t = document.querySelector<HTMLTextAreaElement>('textarea[name="note"]');
    if (t) { t.scrollIntoView({ block: "center", behavior: "smooth" }); setTimeout(() => t.focus(), 300); }
    else location.assign(`${location.pathname}#comment`);
  };
  return (
    <div className="txb-anchor print:hidden" aria-hidden={!show}>
      <div className={`txb ${show ? "is-on" : ""}`} inert={!show}>
        <span dir="ltr" className="txb-no">{number}</span>
        <span className="txb-title">{title}</span>
        {children}
        {progress !== null && <span className="txb-prog" title={`نسبة الإنجاز ${progress}%`}><span className="txb-track"><i style={{ width: `${progress}%` }} /></span><b>{progress}%</b></span>}
        {due && <span className="txb-due">{due}</span>}
        <span className="txb-acts">
          <button type="button" onClick={comment} className="txb-btn"><MessageSquarePlus size={15} aria-hidden="true" /> تعليق</button>
          <button type="button" onClick={() => scrollTo({ top: 0, behavior: "smooth" })} className="txb-btn" aria-label="إلى أعلى الصفحة"><ArrowUp size={15} /></button>
        </span>
      </div>
    </div>
  );
}
