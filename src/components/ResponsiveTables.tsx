"use client";

// الجداول على الجوال: تُعرض كل صف كبطاقة، وكل خلية بعنوان عمودها (من رأس الجدول).
// يعمل على كل جدول بالفئة .table تلقائياً، ويُستثنى منه ما يحمل .keep-table أو له رأس من أكثر من صف (الكشوف التي تُقرأ أفقياً).
import { useEffect } from "react";
import { usePathname } from "next/navigation";

function label(table: HTMLTableElement) {
  const head = table.tHead?.rows;
  // الرؤوس المركّبة (أكثر من صف، كميزان المراجعة) تبقى جدولاً يُمرَّر أفقياً
  if (!head || head.length !== 1) return false;
  const cols: string[] = [];
  for (const th of Array.from(head[head.length - 1].cells)) {
    const t = (th.textContent ?? "").replace(/\s+/g, " ").trim();
    for (let i = 0; i < th.colSpan; i++) cols.push(t);
  }
  const rows = [...Array.from(table.tBodies).flatMap((b) => Array.from(b.rows)), ...Array.from(table.tFoot?.rows ?? [])];
  for (const tr of rows) {
    let i = 0;
    for (const td of Array.from(tr.cells)) {
      const l = td.colSpan > 1 ? "" : (cols[i] ?? "");
      if (td.dataset.label !== l) td.dataset.label = l;
      const empty = /^[\s—-]*$/.test(td.textContent ?? "") && !td.querySelector("input, select, button, img, svg, a");
      if (empty !== ("empty" in td.dataset)) { if (empty) td.dataset.empty = ""; else delete td.dataset.empty; }
      i += td.colSpan;
    }
  }
  return true;
}

function apply() {
  document.querySelectorAll<HTMLTableElement>("table.table:not(.keep-table)").forEach((t) => {
    if (label(t)) t.classList.add("rt");
  });
}

export default function ResponsiveTables() {
  const pathname = usePathname();
  useEffect(() => {
    apply();
    let raf = 0;
    const mo = new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(apply); });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { mo.disconnect(); cancelAnimationFrame(raf); };
  }, [pathname]);
  return null;
}
