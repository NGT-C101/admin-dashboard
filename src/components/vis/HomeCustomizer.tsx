"use client";

// تخصيص الرئيسية: كل موظف يرتّب أقسام الرئيسية ويخفي ما لا يحتاجه (يُحفظ على جهازه)
import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, LayoutDashboard, RotateCcw, X } from "lucide-react";

const KEY = "ngt-home";
type Pref = { order: string[]; hidden: string[] };
type Block = { id: string; label: string };

function read(): Pref {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (v && Array.isArray(v.order) && Array.isArray(v.hidden)) return v; } catch {}
  return { order: [], hidden: [] };
}

export default function HomeCustomizer() {
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [pref, setPref] = useState<Pref>({ order: [], hidden: [] });
  const [open, setOpen] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);

  const apply = useCallback((p: Pref, list: Block[]) => {
    const ids = [...p.order.filter((id) => list.some((b) => b.id === id)), ...list.map((b) => b.id).filter((id) => !p.order.includes(id))];
    ids.forEach((id, i) => {
      const el = document.querySelector<HTMLElement>(`#home-blocks > [data-hb="${id}"]`);
      if (!el) return;
      el.style.order = String(i);
      el.hidden = p.hidden.includes(id);
    });
    return ids;
  }, []);

  useEffect(() => {
    const list = [...document.querySelectorAll<HTMLElement>("#home-blocks > [data-hb]")].map((el) => ({ id: el.dataset.hb!, label: el.dataset.hbLabel ?? el.dataset.hb! }));
    const p = read();
    setBlocks(list);
    setPref(p);
    apply(p, list);
  }, [apply]);

  const save = (p: Pref) => { setPref(p); apply(p, blocks); try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} };
  const ordered = (() => {
    const ids = [...pref.order.filter((id) => blocks.some((b) => b.id === id)), ...blocks.map((b) => b.id).filter((id) => !pref.order.includes(id))];
    return ids.map((id) => blocks.find((b) => b.id === id)!).filter(Boolean);
  })();
  const move = (id: string, to: number) => {
    const ids = ordered.map((b) => b.id).filter((x) => x !== id);
    ids.splice(Math.max(0, Math.min(ids.length, to)), 0, id);
    save({ ...pref, order: ids });
  };
  const toggle = (id: string) => save({ ...pref, hidden: pref.hidden.includes(id) ? pref.hidden.filter((x) => x !== id) : [...pref.hidden, id] });

  if (blocks.length < 2) return null;
  return (
    <div className="hc">
      <button type="button" className="hc-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <LayoutDashboard size={15} aria-hidden="true" /> تخصيص الرئيسية
        {pref.hidden.length > 0 && <span className="hc-count">{pref.hidden.length} مخفي</span>}
      </button>
      {open && (
        <div className="hc-panel" role="dialog" aria-label="تخصيص الرئيسية">
          <div className="hc-head">
            <b>رتّب أقسام الرئيسية</b>
            <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق"><X size={16} /></button>
          </div>
          <p className="hc-hint">اسحب القسم لأعلى أو لأسفل، أو استخدم الأسهم. العين تخفي القسم أو تظهره. يُحفظ على هذا الجهاز فقط.</p>
          <ol className="hc-list">
            {ordered.map((b, i) => {
              const hidden = pref.hidden.includes(b.id);
              return (
                <li key={b.id} draggable onDragStart={() => setDrag(b.id)} onDragEnd={() => setDrag(null)}
                  onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (drag && drag !== b.id) move(drag, i); setDrag(null); }}
                  className={`${hidden ? "is-hidden" : ""} ${drag === b.id ? "is-drag" : ""}`}>
                  <GripVertical size={16} className="hc-grip" aria-hidden="true" />
                  <span className="flex-1">{b.label}</span>
                  <button type="button" onClick={() => move(b.id, i - 1)} disabled={i === 0} aria-label={`نقل ${b.label} لأعلى`}><ArrowUp size={15} /></button>
                  <button type="button" onClick={() => move(b.id, i + 1)} disabled={i === ordered.length - 1} aria-label={`نقل ${b.label} لأسفل`}><ArrowDown size={15} /></button>
                  <button type="button" onClick={() => toggle(b.id)} aria-pressed={!hidden} aria-label={hidden ? `إظهار ${b.label}` : `إخفاء ${b.label}`}>{hidden ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                </li>
              );
            })}
          </ol>
          <button type="button" className="hc-reset" onClick={() => save({ order: [], hidden: [] })}><RotateCcw size={14} aria-hidden="true" /> الترتيب الافتراضي</button>
        </div>
      )}
    </div>
  );
}
