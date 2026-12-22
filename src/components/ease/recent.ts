"use client";

// «آخر ما فتحته»: آخر المعاملات والعملاء والشركات والموظفين التي فتحها المستخدم (في متصفحه فقط، ويُمسح عند الخروج)
import { readJSON, uid, writeJSON } from "@/lib/local-store";

export type RecentItem = { href: string; title: string; kind: string; at: number };
const MAX = 8;
const RULES: [RegExp, string][] = [
  [/^\/requests\/all\/c[a-z0-9]{20,}$/, "معاملة"],
  [/^\/clients\/directory\/c[a-z0-9]{20,}$/, "عميل"],
  [/^\/clients\/companies\/c[a-z0-9]{20,}$/, "شركة"],
  [/^\/employees\/profiles\/c[a-z0-9]{20,}$/, "موظف"],
];

const key = () => { const u = uid(); return u ? `ngt-recent:${u}` : null; };

export function recentKind(path: string) {
  return RULES.find(([re]) => re.test(path))?.[1] ?? null;
}

export function readRecent(): RecentItem[] {
  const k = key();
  return k ? readJSON<RecentItem[]>(k, []) : [];
}

export function pushRecent(item: Omit<RecentItem, "at">) {
  const k = key();
  if (!k || !item.title) return;
  const list = readRecent().filter((x) => x.href !== item.href);
  writeJSON(k, [{ ...item, at: Date.now() }, ...list].slice(0, MAX));
  window.dispatchEvent(new Event("ngt:recent"));
}

export function clearRecent() {
  const k = key();
  if (k) try { localStorage.removeItem(k); } catch { /* لا شيء */ }
  window.dispatchEvent(new Event("ngt:recent"));
}
