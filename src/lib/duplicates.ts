import "server-only";
// كشف العملاء المكررين: نفس الجوال أو الهوية أو البريد أو الاسم بعد التطبيع
import { db } from "./db";

const normName = (s: string) => s
  .replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
  .replace(/\b(شركه|شركة|مؤسسه|مؤسسة|مكتب|مجموعه|مجموعة|للتجاره|التجاريه|ذ\.?م\.?م)\b/g, "")
  .replace(/(^|\s)ال/g, " ").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const normPhone = (p: string | null) => { const d = (p ?? "").replace(/\D/g, ""); return d.length >= 9 ? d.slice(-9) : null; };

export type DupReason = "phone" | "nationalId" | "email" | "name" | "cr";
export const DUP_REASON_LABELS: Record<DupReason, string> = { phone: "نفس الجوال", nationalId: "نفس الهوية", email: "نفس البريد", name: "اسم متطابق", cr: "شركات بنفس الاسم" };

export async function findDuplicateClients() {
  const clients = await db.client.findMany({
    select: {
      id: true, number: true, name: true, phone: true, phone2: true, nationalId: true, email: true, status: true, archivedAt: true, createdAt: true,
      accountManager: { select: { name: true } }, companies: { select: { name: true } },
      _count: { select: { companies: true, contracts: true, interactions: true, quotes: true, deals: true } },
    },
  });
  const parent = new Map<string, string>();
  const find = (x: string): string => { const p = parent.get(x) ?? x; if (p === x) return x; const r = find(p); parent.set(x, r); return r; };
  const reasons = new Map<string, Set<DupReason>>(); // لكل مجموعة (بعد الدمج)
  const pairReasons: [string, string, DupReason][] = [];
  const index = new Map<string, string>();
  const add = (key: string | null, id: string, why: DupReason) => {
    if (!key) return;
    const k = `${why}:${key}`;
    const other = index.get(k);
    if (!other) { index.set(k, id); return; }
    pairReasons.push([other, id, why]);
    const a = find(other), b = find(id);
    if (a !== b) parent.set(b, a);
  };
  for (const c of clients) {
    add(normPhone(c.phone), c.id, "phone");
    add(normPhone(c.phone2), c.id, "phone");
    add(c.nationalId, c.id, "nationalId");
    add(c.email?.trim().toLowerCase() || null, c.id, "email");
    const n = normName(c.name); add(n.length >= 4 ? n : null, c.id, "name");
    for (const co of c.companies) { const cn = normName(co.name); add(cn.length >= 4 ? cn : null, c.id, "cr"); }
  }
  // استبعاد ما أُقرّ أنه ليس تكراراً
  const ignored = new Set((await db.opportunityDismissal.findMany({ where: { key: { startsWith: "dup:" } }, select: { key: true } })).map((d) => d.key));
  const groups = new Map<string, typeof clients>();
  for (const c of clients) { const r = find(c.id); groups.set(r, [...(groups.get(r) ?? []), c]); }
  for (const [a, , why] of pairReasons) { const r = find(a); reasons.set(r, (reasons.get(r) ?? new Set()).add(why)); }
  return [...groups.entries()]
    .map(([root, members]) => ({ key: `dup:${members.map((m) => m.id).sort().join(":")}`, members: members.sort((x, y) => +x.createdAt - +y.createdAt), reasons: [...(reasons.get(root) ?? [])] }))
    .filter((g) => g.members.length > 1 && !ignored.has(g.key.slice(0, 120)));
}
