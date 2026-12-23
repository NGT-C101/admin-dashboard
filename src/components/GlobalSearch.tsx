"use client";

import { MODULE_COLORS, SEARCH_GROUP_MODULE } from "@/lib/module-colors";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Zap, Bell, Briefcase, Building2, CalendarCheck, Clock3, FileSignature, FileText, HardHat, Handshake, Megaphone, Package, Plus, Search, ShoppingCart, BookOpen, UserCog, UserRound, Users, X, type LucideIcon } from "lucide-react";

// أيقونة لكل مجموعة نتائج
const GROUP_ICONS: Record<string, LucideIcon> = {
  clients: Users, companies: Building2, workers: HardHat, reps: UserRound, deals: Handshake, transactions: Briefcase,
  quotes: FileSignature, employees: UserCog, letters: FileText, assets: Package, purchases: ShoppingCart, pr: Megaphone,
  announcements: Bell, kb: BookOpen,
};
// اختصارات سريعة تظهر عند فتح البحث فارغاً (الصفحات نفسها تتحقق من الصلاحية)
const QUICK: { href: string; label: string; Icon: LucideIcon }[] = [
  { href: "/requests/all/new", label: "معاملة جديدة", Icon: Plus },
  { href: "/requests/today", label: "يومي", Icon: CalendarCheck },
  { href: "/notifications", label: "الإشعارات", Icon: Bell },
  { href: "/account", label: "حسابي", Icon: UserRound },
];
import { clearRecent, readRecent, type RecentItem } from "@/components/ease/recent";
import { GLOBAL_COMMANDS, contextCommands, matchCommands, type Command } from "@/lib/commands";

type Hit = { id: string; title: string; sub?: string | null; href: string; tag?: string | null };
type Group = { key: string; label: string; hits: Hit[]; more: string };

const MIN = 2;

// البحث الشامل في الشريط العلوي: نتائج فورية مقسّمة، وEnter يفتح صفحة النتائج الكاملة
export default function GlobalSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false); // قائمة النتائج
  const [mobile, setMobile] = useState(false); // نافذة البحث على الجوال
  const [active, setActive] = useState(-1);
  const [mac, setMac] = useState(false);

  const cmds = useMemo(() => matchCommands(q, [...contextCommands(pathname), ...GLOBAL_COMMANDS]), [q, pathname]);
  type Item = { kind: "cmd"; c: Command } | { kind: "hit"; h: Hit };
  const flat = useMemo<Item[]>(() => [...cmds.map((c) => ({ kind: "cmd" as const, c })), ...(groups ?? []).flatMap((g) => g.hits.map((h) => ({ kind: "hit" as const, h })))], [cmds, groups]);

  // وضع Spotlight: نلغي ضبابية الشريط العلوي مؤقتاً حتى تتموضع النافذة والخلفية على كامل الشاشة
  useEffect(() => {
    if (mobile) document.documentElement.dataset.spot = "1"; else delete document.documentElement.dataset.spot;
    return () => { delete document.documentElement.dataset.spot; };
  }, [mobile]);
  useEffect(() => { setMac(/Mac|iPhone|iPad/.test(navigator.platform)); }, []);

  // Ctrl+K / ⌘K للانتقال إلى البحث من أي صفحة
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMobile(true);
        requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); });
      }
    };
    // زر «/» من اختصارات لوحة المفاتيح
    const onOpen = () => { setMobile(true); setOpen(true); requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); }); };
    document.addEventListener("keydown", onKey);
    window.addEventListener("ngt:search", onOpen);
    return () => { document.removeEventListener("keydown", onKey); window.removeEventListener("ngt:search", onOpen); };
  }, []);

  // «آخر ما فتحته» يظهر عند فتح البحث قبل الكتابة
  const [recent, setRecent] = useState<RecentItem[]>([]);
  useEffect(() => {
    const load = () => setRecent(readRecent());
    load();
    window.addEventListener("ngt:recent", load);
    return () => window.removeEventListener("ngt:recent", load);
  }, []);

  // إغلاق عند التنقل أو النقر خارج البحث
  useEffect(() => { setOpen(false); setMobile(false); }, [pathname]);
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) { setOpen(false); setMobile(false); } };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  // جلب النتائج بعد توقف الكتابة
  useEffect(() => {
    const term = q.trim();
    if (term.length < MIN) { setGroups(null); setLoading(false); return; }
    const ctrl = new AbortController();
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal, cache: "no-store" });
        if (r.ok) { setGroups((await r.json()).groups); setActive(-1); }
      } catch { /* أُلغي الطلب أو الشبكة غير متاحة */ }
      if (!ctrl.signal.aborted) setLoading(false);
    }, 220);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q]);

  function go(href: string) {
    setOpen(false);
    setMobile(false);
    input.current?.blur();
    router.push(href);
  }
  function runCmd(c: Command) {
    setOpen(false); setMobile(false); input.current?.blur(); setQ("");
    if (c.event === "ngt:print") { setTimeout(() => window.print(), 150); return; }
    if (c.event === "ngt:toggle-theme") { const light = document.documentElement.dataset.theme === "light"; document.querySelector<HTMLButtonElement>(`[aria-label="${light ? "الوضع الداكن" : "الوضع الفاتح"}"]`)?.click(); return; }
    if (c.event) { window.dispatchEvent(new Event(c.event)); return; }
    if (c.href) { router.push(c.href); return; }
    const focus = () => {
      if (!c.focus) return;
      const el = document.querySelector<HTMLElement>(c.focus);
      if (!el) return;
      el.closest("details")?.setAttribute("open", "");
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      setTimeout(() => { el.focus(); el.classList.add("cmd-flash"); setTimeout(() => el.classList.remove("cmd-flash"), 1400); }, 350);
    };
    const cur = new URLSearchParams(location.search).get("tab") ?? "overview";
    if (c.tab && c.tab !== cur) { router.push(`${pathname}${c.tab === "overview" ? "" : `?tab=${c.tab}`}`); if (c.focus) setTimeout(focus, 900); }
    else focus();
  }
  function pick(it: Item) { if (it.kind === "cmd") runCmd(it.c); else go(it.h.href); }
  function submitAll() {
    const term = q.trim();
    if (term.length >= MIN) go(`/search?q=${encodeURIComponent(term)}`);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && flat.length) { e.preventDefault(); setOpen(true); setActive((a) => (a + 1) % flat.length); }
    else if (e.key === "ArrowUp" && flat.length) { e.preventDefault(); setActive((a) => (a <= 0 ? flat.length - 1 : a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); if (open && active >= 0 && flat[active]) pick(flat[active]); else if (open && cmds.length && (q.trim().length < MIN || q.trim().startsWith(">") || !flat.some((x) => x.kind === "hit"))) runCmd(cmds[0]); else submitAll(); }
    else if (e.key === "Escape") { e.preventDefault(); if (open && q.trim().length >= MIN) setOpen(false); else { setOpen(false); setMobile(false); input.current?.blur(); } }
  }

  const showList = open && (q.trim().length >= MIN || cmds.length > 0);
  const showRecent = open && q.trim().length === 0;
  let idx = -1;

  return (
    <>
      <button type="button" onClick={() => { setMobile(true); requestAnimationFrame(() => input.current?.focus()); }}
        className="sm:hidden flex items-center justify-center size-10 rounded-xl text-neutral-600 hover:bg-neutral-100" aria-label="البحث في المنصة">
        <Search size={19} />
      </button>

      {mobile && <div className="gs-backdrop" aria-hidden="true" />}
      <div ref={box} className={mobile
        ? "gs-m fixed inset-x-0 top-0 z-50 p-3 pr-16 bg-navy-950 border-b border-white/10 sm:relative sm:z-auto sm:p-0 sm:pr-0 sm:bg-transparent sm:border-0 sm:flex-1 sm:max-w-md"
        : "hidden sm:block relative flex-1 max-w-md"}>
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400" aria-hidden="true" />
          <input
            ref={input}
            type="search"
            value={q}
            onChange={(e) => { setQ(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            placeholder="ابحث أو اكتب أمراً… (مثل: فاتورة جديدة)"
            aria-label="البحث في المنصة"
            role="combobox"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            autoComplete="off"
            spellCheck={false}
            className="input pr-9 pl-16 py-2 [&::-webkit-search-cancel-button]:hidden"
          />
          {q ? (
            <button type="button" onClick={() => { setQ(""); input.current?.focus(); }} aria-label="مسح البحث"
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-neutral-400 hover:text-neutral-700">
              <X size={15} />
            </button>
          ) : (
            <kbd className="hidden sm:block pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 rounded-md border border-neutral-200 bg-white px-1.5 text-[11px] text-neutral-500 font-sans" dir="ltr">
              {mac ? "⌘K" : "Ctrl K"}
            </kbd>
          )}
        </div>

        {showRecent && (
          <div className="fx-drop-in bg-white absolute inset-x-3 sm:inset-x-0 top-full mt-2 z-50 rounded-2xl shadow-2xl shadow-navy-950/40 ring-1 ring-black/5 overflow-hidden text-neutral-800">
            <div className="flex items-center justify-between px-4 pt-3 pb-1 text-xs font-semibold text-neutral-500">
              <span className="flex items-center gap-1.5"><Clock3 size={13} aria-hidden="true" /> {recent.length ? "آخر ما فتحته" : "اختصارات"}</span>
              {recent.length > 0 && <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => clearRecent()} className="rounded-md px-1.5 py-0.5 hover:bg-neutral-100 hover:text-neutral-700">مسح</button>}
            </div>
            <div className="gs-quick" aria-label="اختصارات سريعة">
              {QUICK.map(({ href, label, Icon }) => (
                <button key={href} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => go(href)} className="gs-q"><span className="gs-q-ic"><Icon size={16} aria-hidden="true" /></span>{label}</button>
              ))}
            </div>
            {recent.length === 0 && <p className="px-4 pb-3 text-xs text-neutral-500">اكتب حرفين على الأقل للبحث في العملاء والمعاملات والموظفين…</p>}
            <ul className="pb-1.5">
              {recent.slice(0, 6).map((r) => (
                <li key={r.href}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => go(r.href)} className="recent-item mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-2 rounded-xl px-3 py-2 text-start hover:bg-neutral-100">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-navy-900">{r.title}</span>
                    <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-600">{r.kind}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="border-t border-neutral-100 px-4 py-2 text-[11px] text-neutral-500">اضغط <kbd className="kb-key !text-[10px]">?</kbd> لعرض اختصارات لوحة المفاتيح</p>
          </div>
        )}

        {showList && (
          <div id={listId} role="listbox" aria-label="نتائج البحث"
            className="fx-drop-in bg-white absolute inset-x-3 sm:inset-x-0 top-full mt-2 z-50 rounded-2xl shadow-2xl shadow-navy-950/40 ring-1 ring-black/5 overflow-hidden text-neutral-800">
            <div className="max-h-[min(30rem,70vh)] overflow-y-auto py-1">
              {cmds.length > 0 && (
                <div role="group" aria-label="أوامر" className="py-1">
                  <div className="flex items-center gap-2 px-4 pt-2 pb-1 text-xs font-semibold text-neutral-500"><Zap size={12} className="text-amber-600" aria-hidden="true" /> أوامر</div>
                  {cmds.map((c) => {
                    idx++;
                    const i = idx;
                    return (
                      <div key={c.id} id={`${listId}-${i}`} role="option" aria-selected={active === i}
                        onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => runCmd(c)}
                        className={`mx-1.5 flex items-center gap-2.5 rounded-xl px-3 py-2 cursor-pointer ${active === i ? "bg-amber-50" : ""}`}>
                        <span className="gs-ic gs-cmd" aria-hidden="true"><Zap size={14} /></span>
                        <span className="flex-1 min-w-0 truncate text-sm font-semibold text-navy-900">{c.label}</span>
                        {c.hint && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-900">{c.hint}</span>}
                        <kbd className="kb-key !text-[10px]">↵</kbd>
                      </div>
                    );
                  })}
                </div>
              )}
              {q.trim().length >= MIN && loading && !groups && <div className="px-4 py-6 text-sm text-neutral-500 text-center">جارٍ البحث…</div>}
              {q.trim().length >= MIN && groups && groups.length === 0 && !cmds.length && <div className="px-4 py-6 text-sm text-neutral-500 text-center">لا توجد نتائج مطابقة</div>}
              {groups?.map((g) => (
                <div key={g.key} role="group" aria-label={g.label} className="py-1">
                  <div className="flex items-center gap-2 px-4 pt-2 pb-1 text-xs font-semibold text-neutral-500"><span aria-hidden="true" className="size-2 rounded-full" style={{ background: MODULE_COLORS[SEARCH_GROUP_MODULE[g.key] ?? "requests"].solid }} />{g.label}</div>
                  {g.hits.map((h) => {
                    idx++;
                    const i = idx;
                    return (
                      <div key={h.id} id={`${listId}-${i}`} role="option" aria-selected={active === i}
                        onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => go(h.href)}
                        className={`mx-1.5 flex items-center gap-2.5 rounded-xl px-3 py-2 cursor-pointer ${active === i ? "bg-neutral-100" : ""}`}>
                        <GroupIcon k={g.key} />
                        <span className="flex-1 min-w-0">
                          <span className="block truncate text-sm font-medium text-navy-900">{h.title}</span>
                          {h.sub && <span className="block truncate text-xs text-neutral-500">{h.sub}</span>}
                        </span>
                        {h.tag && <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-600">{h.tag}</span>}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            {q.trim().length >= MIN && <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={submitAll}
              className="block w-full border-t border-neutral-100 py-2.5 text-center text-sm font-semibold text-brand-700 hover:bg-neutral-50">
              عرض كل النتائج عن «{q.trim()}»
            </button>}
          </div>
        )}
      </div>
    </>
  );
}

function GroupIcon({ k }: { k: string }) {
  const Icon = GROUP_ICONS[k] ?? Search;
  const c = MODULE_COLORS[SEARCH_GROUP_MODULE[k] ?? "requests"].solid;
  return <span className="gs-ic" style={{ "--c": c } as React.CSSProperties} aria-hidden="true"><Icon size={15} /></span>;
}
