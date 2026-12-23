"use client";

// أدوات الجداول (على الكمبيوتر فقط، والجوال يبقى بطاقات):
// - رأس الجدول يبقى ظاهراً أثناء النزول في الجداول الطويلة، وأول عمود يبقى ثابتاً عند التمرير أفقياً
// - زر «الأعمدة» لإخفاء ما لا تحتاجه (يُحفظ على هذا الجهاز لكل صفحة)
// - الضغط على عنوان العمود يرتّب الصفوف الظاهرة تصاعدياً/تنازلياً
import { useEffect } from "react";
import { usePathname } from "next/navigation";

const LONG = 12; // عدد الصفوف الذي يبدأ عنده تثبيت الرأس
const KEY = "ngt-cols";

function headers(t: HTMLTableElement) {
  const r = t.tHead?.rows;
  if (!r || r.length !== 1) return null;
  const cells = Array.from(r[0].cells);
  return cells.some((c) => c.colSpan > 1) ? null : cells;
}
function bodyRows(t: HTMLTableElement) { return Array.from(t.tBodies).flatMap((b) => Array.from(b.rows)); }
const text = (el: Element | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
function num(s: string) {
  const w = s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[,٬\s]/g, "");
  const m = w.match(/-?\d+(\.\d+)?/);
  return m && /^[^\p{L}]*-?\d/u.test(w) ? Number(m[0]) : null;
}
function readPrefs(): Record<string, number[]> { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } }

function hideCols(t: HTMLTableElement, hidden: number[]) {
  const id = t.dataset.ttId!;
  let st = document.getElementById(`tt-${id}`) as HTMLStyleElement | null;
  if (!st) { st = document.createElement("style"); st.id = `tt-${id}`; document.head.appendChild(st); }
  st.textContent = hidden.map((i) => `table[data-tt-id="${id}"] tr > :nth-child(${i + 1}){display:none}`).join("\n");
}

function enhance(t: HTMLTableElement, idx: number, path: string) {
  if (t.dataset.ttDone || t.closest(".keep-table, [data-no-tools], .nx-table") || t.classList.contains("keep-table")) return;
  const hs = headers(t);
  if (!hs) return;
  const rows = bodyRows(t);
  t.dataset.ttDone = "1";
  t.dataset.ttId = `${idx}`;
  const wrap = t.parentElement;

  // ثبات الرأس: الجدول الطويل يأخذ ارتفاعاً أقصى ويتمرر داخلياً
  if (rows.length >= LONG && wrap && wrap.childElementCount === 1) {
    wrap.classList.add("tt-scroll");
    t.classList.add("tt-sticky");
  }
  // ثبات أول عمود: عندما يكون الجدول أعرض من مكانه
  if (wrap && wrap.scrollWidth > wrap.clientWidth + 8) t.classList.add("tt-freeze");

  // الترتيب بالضغط على العنوان (فقط إن كانت كل الصفوف بنفس عدد الخلايا، بلا صفوف مجمّعة)
  const sortable = rows.length > 2 && rows.every((r) => r.cells.length === hs.length);
  if (sortable) {
    hs.forEach((th, i) => {
      if (!text(th) || th.querySelector("a, button, input")) return;
      th.classList.add("tt-sort");
      th.tabIndex = 0;
      th.setAttribute("aria-sort", "none");
      th.title = "اضغط للترتيب";
      const go = () => {
        const dir = th.getAttribute("aria-sort") === "ascending" ? -1 : 1;
        hs.forEach((h) => h.classList.contains("tt-sort") && h.setAttribute("aria-sort", "none"));
        th.setAttribute("aria-sort", dir === 1 ? "ascending" : "descending");
        const body = t.tBodies[0];
        const list = bodyRows(t);
        const vals = list.map((r) => text(r.cells[i]));
        const allNum = vals.filter(Boolean).every((v) => num(v) !== null);
        list.map((r, k) => ({ r, v: vals[k] }))
          .sort((a, b) => {
            if (!a.v && b.v) return 1;
            if (a.v && !b.v) return -1;
            return dir * (allNum ? (num(a.v)! - num(b.v)!) : a.v.localeCompare(b.v, "ar"));
          })
          .forEach(({ r }) => body.appendChild(r));
      };
      th.addEventListener("click", go);
      th.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
  }

  // زر «الأعمدة»: للجداول ذات 5 أعمدة فأكثر
  if (hs.length >= 5 && wrap) {
    const key = `${path}#${idx}`;
    const prefs = readPrefs();
    const hidden = (prefs[key] ?? []).filter((i) => i > 0 && i < hs.length);
    hideCols(t, hidden);
    const bar = document.createElement("div");
    bar.className = "tt-bar print:hidden";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tt-colbtn";
    btn.setAttribute("aria-expanded", "false");
    const label = () => { btn.textContent = hidden.length ? `الأعمدة (${hidden.length} مخفي)` : "الأعمدة"; };
    label();
    const menu = document.createElement("div");
    menu.className = "tt-menu";
    menu.hidden = true;
    menu.setAttribute("role", "group");
    menu.setAttribute("aria-label", "إظهار وإخفاء الأعمدة");
    hs.forEach((th, i) => {
      if (i === 0 || !text(th)) return; // العمود الأول يبقى دائماً
      const l = document.createElement("label");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = !hidden.includes(i);
      cb.addEventListener("change", () => {
        const at = hidden.indexOf(i);
        if (cb.checked && at >= 0) hidden.splice(at, 1);
        if (!cb.checked && at < 0) hidden.push(i);
        hideCols(t, hidden);
        const p = readPrefs();
        if (hidden.length) p[key] = hidden; else delete p[key];
        try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {}
        label();
      });
      l.append(cb, document.createTextNode(" " + text(th)));
      menu.appendChild(l);
    });
    btn.addEventListener("click", () => { menu.hidden = !menu.hidden; btn.setAttribute("aria-expanded", String(!menu.hidden)); });
    document.addEventListener("mousedown", (e) => { if (!bar.contains(e.target as Node)) { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); } });
    bar.append(btn, menu);
    wrap.parentElement?.insertBefore(bar, wrap);
  }
}

function apply(path: string) {
  if (innerWidth < 1024) return;
  document.querySelectorAll<HTMLTableElement>(".app-shell main table.table").forEach((t, i) => enhance(t, i, path));
}

export default function TableTools() {
  const pathname = usePathname();
  useEffect(() => {
    // بعد أي تحديث للصفحة: نعيد التهيئة (React قد يستبدل الجدول)
    document.querySelectorAll('.tt-bar, style[id^="tt-"]').forEach((b) => b.remove());
    document.querySelectorAll<HTMLTableElement>("table[data-tt-done]").forEach((t) => { delete t.dataset.ttDone; });
    const run = () => apply(pathname);
    const id = window.setTimeout(run, 60);
    let tm = 0;
    const mo = new MutationObserver(() => { clearTimeout(tm); tm = window.setTimeout(run, 250); });
    const main = document.querySelector(".app-shell main");
    if (main) mo.observe(main, { childList: true, subtree: true });
    return () => { clearTimeout(id); clearTimeout(tm); mo.disconnect(); };
  }, [pathname]);
  return null;
}
