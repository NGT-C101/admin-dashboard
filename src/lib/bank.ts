// مطابقة كشف الحساب البنكي: قراءة الكشف (Excel أو CSV) واستخراج الإيداعات، ثم اقتراح الفاتورة لكل إيداع
import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import { ExcelJS, cellText } from "./excel";
import { parseAnyDate } from "./hijri";
import { allocate, planStatus } from "./installments";
import { balanceOf, invoiceNumber } from "./invoices";

export type ParsedLine = { date: Date; description: string; reference: string | null; amount: number; fingerprint: string };
export type ParseResult = { lines: ParsedLine[]; debits: number; bad: number; error?: string };

/** تطبيع عربي/إنجليزي للمقارنة: بلا تشكيل، والهمزات ألف، والتاء المربوطة هاء، والأرقام العربية لاتينية */
export function norm(s: string) {
  return s.toLowerCase()
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
}
/** «مفتاح المحوِّل»: الوصف بلا أرقام — يتكرر مع كل تحويل من نفس العميل */
export const payerKey = (desc: string) => norm(desc).replace(/\d+/g, " ").replace(/\s+/g, " ").trim();

type Col = "date" | "desc" | "credit" | "debit" | "amount" | "ref";
const HEAD: [Col, string[]][] = [
  ["debit", ["مدين", "سحب", "مسحوب", "debit", "withdraw"]],
  ["credit", ["دائن", "ايداع", "credit", "deposit"]],
  ["date", ["تاريخ", "date"]],
  ["ref", ["مرجع", "reference", "ref"]],
  ["desc", ["بيان", "وصف", "تفاصيل", "شرح", "description", "details", "narrative", "particulars", "remarks"]],
  ["amount", ["مبلغ", "قيمه", "amount", "value"]],
];
function classify(h: string): Col | null {
  const n = norm(h);
  if (!n || /رصيد|balance/.test(n)) return null;
  for (const [k, words] of HEAD) if (words.some((w) => n.includes(w))) return k;
  return null;
}

/** «1,250.50» · «(300)» · «300-» · «SAR 1,000» · أرقام عربية → رقم موجب/سالب، أو null */
function money(raw: string): number | null {
  let s = raw.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/٫/g, ".").replace(/[٬,\s]/g, "").replace(/sar|ر\.?س\.?|cr$/gi, "");
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.endsWith("-")) { neg = true; s = s.slice(0, -1); }
  if (/dr$/i.test(s)) { neg = true; s = s.slice(0, -2); }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const v = Number(s);
  return neg ? -Math.abs(v) : v;
}

function csvRows(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const delim = [",", ";", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim()));
}

/** يقرأ الكشف ويعيد الإيداعات فقط (السحوبات تُتجاهل) */
export async function parseStatement(file: File): Promise<ParseResult> {
  const name = file.name.toLowerCase();
  let rows: string[][];
  if (name.endsWith(".csv") || name.endsWith(".txt")) {
    const buf = Buffer.from(await file.arrayBuffer());
    rows = csvRows(buf.toString("utf8").replace(/^﻿/, ""));
  } else if (name.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(await file.arrayBuffer()); } catch { return { lines: [], debits: 0, bad: 0, error: "تعذّرت قراءة ملف Excel — احفظه بصيغة xlsx أو CSV ثم أعد الرفع" }; }
    const ws = wb.worksheets[0];
    if (!ws) return { lines: [], debits: 0, bad: 0, error: "الملف فارغ" };
    rows = [];
    ws.eachRow({ includeEmpty: false }, (r) => {
      const out: string[] = [];
      for (let c = 1; c <= r.cellCount; c++) out.push(cellText(r.getCell(c).value));
      rows.push(out);
    });
  } else return { lines: [], debits: 0, bad: 0, error: "الصيغ المقبولة: xlsx أو csv (صدّر الكشف من الخدمات المصرفية بإحدى الصيغتين)" };

  // صف العناوين: أول صف (من أول 20) فيه تاريخ ومبلغ أو عمود دائن
  let headIdx = -1, cols = new Map<Col, number>();
  for (let i = 0; i < Math.min(rows.length, 20) && headIdx < 0; i++) {
    const m = new Map<Col, number>();
    rows[i].forEach((h, j) => { const k = classify(h); if (k && !m.has(k)) m.set(k, j); });
    if (m.has("date") && (m.has("credit") || m.has("amount"))) { headIdx = i; cols = m; }
  }
  if (headIdx < 0) {
    return { lines: [], debits: 0, bad: 0, error: "لم يُعثر على صف العناوين: يلزم عمود «التاريخ» وعمود «دائن/إيداع» أو «المبلغ» ضمن أول 20 صفاً" };
  }
  const lines: ParsedLine[] = [];
  const seen = new Map<string, number>();
  let debits = 0, bad = 0;
  for (const r of rows.slice(headIdx + 1)) {
    const get = (k: Col) => (cols.has(k) ? r[cols.get(k)!] ?? "" : "");
    const rawDate = get("date").split(/[ T]/)[0];
    if (!rawDate && !get("amount") && !get("credit")) continue;
    const date = parseAnyDate(rawDate);
    let amount: number | null;
    if (cols.has("credit")) {
      amount = money(get("credit") || "0");
      if (!amount && cols.has("debit") && money(get("debit") || "0")) { debits++; continue; }
    } else amount = money(get("amount"));
    if (!(date instanceof Date) || amount === null) { if (rawDate || amount !== null) bad++; continue; }
    if (amount <= 0) { if (amount < 0) debits++; continue; }
    const description = (get("desc") || r.filter((_, j) => ![...cols.values()].includes(j)).join(" ")).replace(/\s+/g, " ").slice(0, 500) || "—";
    const reference = get("ref").slice(0, 100) || null;
    const base = `${date.toISOString().slice(0, 10)}|${Math.round(amount * 100)}|${norm(description)}|${reference ?? ""}`;
    const k = (seen.get(base) ?? 0) + 1; // تحويلان متطابقان في اليوم نفسه = سطران
    seen.set(base, k);
    lines.push({ date, description, reference, amount: Math.round(amount * 100) / 100, fingerprint: createHash("sha256").update(`${base}|${k}`).digest("hex") });
  }
  return { lines, debits, bad };
}

// ── الاقتراحات ──
export type OpenInv = {
  id: string; number: number | null; clientId: string; clientName: string; companyName: string;
  balance: number; instDue: number | null; dueDate: Date | null; ids: string[];
};
export type Suggestion = { target: string; label: string; why: string; score: number };

const GENERIC = new Set(["مؤسسه", "شركه", "للتجاره", "التجاريه", "تجاره", "المحدوده", "محدوده", "ذات", "مسووليه", "ال", "و", "co", "ltd", "llc", "est", "trading", "company", "for", "the", "and", "al"]);
const tokens = (s: string) => norm(s).split(" ").filter((t) => t.length >= 3 && !GENERIC.has(t));
function nameHit(desc: string, name: string) {
  const t = tokens(name);
  if (!t.length) return false;
  const d = new Set(norm(desc).split(" ").map((x) => x.replace(/^ال/, "")));
  const hits = t.filter((x) => d.has(x) || d.has(x.replace(/^ال/, ""))).length;
  return t.length === 1 ? hits === 1 : hits >= Math.min(2, t.length);
}

/** الفواتير المفتوحة مع المستحق من الأقساط وأرقام التعريف (ضريبي/سجل) للمطابقة */
export async function openInvoices(today: Date): Promise<OpenInv[]> {
  const rows = await db.invoice.findMany({
    where: { kind: "INVOICE", status: "ISSUED" },
    select: {
      id: true, kind: true, number: true, dueDate: true, total: true, paid: true, credited: true, debited: true, clientId: true,
      installments: { select: { id: true, seq: true, dueOn: true, amount: true } },
      client: { select: { name: true } }, company: { select: { name: true, vatNumber: true, crNumber: true } },
    },
    orderBy: [{ dueDate: "asc" }, { number: "asc" }],
  });
  return rows.filter((i) => balanceOf(i) > 0.004).map((i) => {
    const p = i.installments.length ? planStatus(allocate(i.installments, i.paid, today)) : null;
    const instDue = p ? Math.round(((p.overdue || 0) + (p.next && !p.overdue ? p.next.remaining : 0)) * 100) / 100 : null;
    return {
      id: i.id, number: i.number, clientId: i.clientId, clientName: i.client.name, companyName: i.company.name,
      balance: balanceOf(i), instDue, dueDate: i.dueDate, ids: [i.company.vatNumber, i.company.crNumber].filter((x): x is string => !!x),
    };
  });
}

export function suggest(line: { description: string; reference: string | null; amount: number }, inv: OpenInv[], learned: Map<string, string>, gov: Map<string, GovDue> = new Map()): Suggestion[] {
  const text = `${line.description} ${line.reference ?? ""}`;
  const n = norm(text), digitsOnly = n.replace(/\D+/g, " ");
  const cents = Math.round(line.amount * 100);
  const learnedClient = learned.get(payerKey(line.description));
  const out: Suggestion[] = [];
  const byClient = new Map<string, OpenInv[]>();
  for (const i of inv) byClient.set(i.clientId, [...(byClient.get(i.clientId) ?? []), i]);

  for (const i of inv) {
    let score = 0;
    const why: string[] = [];
    if (i.number != null && new RegExp(`(?:inv|فاتوره)(?: رقم)? 0*${i.number}(?!\\d)`).test(n)) { score += 60; why.push("رقم الفاتورة في الوصف"); }
    if (i.ids.some((x) => x.length >= 8 && digitsOnly.includes(x))) { score += 50; why.push("الرقم الضريبي/السجل في الوصف"); }
    if (Math.round(i.balance * 100) === cents) { score += 30; why.push("المبلغ = المتبقي"); }
    else if (i.instDue != null && Math.round(i.instDue * 100) === cents) { score += 30; why.push("المبلغ = القسط المستحق"); }
    if (nameHit(text, i.clientName) || nameHit(text, i.companyName)) { score += 35; why.push("اسم العميل في الوصف"); }
    if (learnedClient === i.clientId) { score += 40; why.push("نفس المحوِّل في مطابقات سابقة"); }
    const label = `${invoiceNumber("INVOICE", i.number)} — ${i.clientName} (متبقٍ ${i.balance.toFixed(2)})`;
    const fits = Math.round(i.balance * 100) >= cents;
    if (score >= 30 && fits) out.push({ target: `inv:${i.id}`, label, why: why.join("، "), score });
    // دليل قوي لكن المبلغ أكبر من المتبقي: الباقي يوزَّع على فواتير العميل الأخرى
    else if (score >= 60) out.push({ target: `inv:${i.id}`, label, why: [...why, "الزائد يوزَّع على فواتير العميل الأخرى"].join("، "), score: score - 10 });
  }
  // إيداع يغطي أكثر من فاتورة لعميل واحد
  for (const [cid, list] of byClient) {
    if (list.length < 2) continue;
    const sum = list.reduce((s, i) => s + Math.round(i.balance * 100), 0);
    const named = learnedClient === cid || nameHit(text, list[0].clientName) || list.some((i) => nameHit(text, i.companyName));
    if (sum === cents || (named && cents <= sum)) {
      out.push({
        target: `client:${cid}`, label: `فواتير ${list[0].clientName} (${list.length}) — الأقدم أولاً`,
        why: [sum === cents ? "المبلغ = مجموع مستحقات العميل" : "", named ? "العميل معروف من الوصف" : ""].filter(Boolean).join("، "),
        score: (sum === cents ? 30 : 0) + (named ? 35 : 0),
      });
    }
  }
  // رسوم حكومية دفعها المكتب عن العميل: وحدها، أو مع فواتيره
  for (const [cid, g] of gov) {
    const named = learnedClient === cid || nameHit(text, g.name);
    const invSum = (byClient.get(cid) ?? []).reduce((s, i) => s + Math.round(i.balance * 100), 0);
    if (g.cents === cents && (named || !invSum)) {
      out.push({ target: `gov:${cid}`, label: `استرداد رسوم حكومية — ${g.name} (${g.count})`, why: ["المبلغ = الرسوم المدفوعة عنه", named ? "العميل معروف من الوصف" : ""].filter(Boolean).join("، "), score: 30 + (named ? 35 : 0) });
    } else if (invSum && g.cents + invSum === cents) {
      out.push({ target: `client:${cid}`, label: `فواتير ${g.name} + رسومه الحكومية`, why: ["المبلغ = الفواتير المستحقة + الرسوم الحكومية", named ? "العميل معروف من الوصف" : ""].filter(Boolean).join("، "), score: 30 + (named ? 35 : 0) });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 3);
}

/** خريطة «مفتاح المحوِّل ← العميل» من المطابقات السابقة */
export async function learnedPayers() {
  const rows = await db.bankLine.findMany({ where: { status: "MATCHED", clientId: { not: null } }, select: { description: true, clientId: true }, orderBy: { matchedAt: "desc" }, take: 2000 });
  const m = new Map<string, string>();
  for (const r of rows) { const k = payerKey(r.description); if (k.length >= 4 && !m.has(k)) m.set(k, r.clientId!); }
  return m;
}

export type GovDue = { name: string; cents: number; count: number };
/** الرسوم الحكومية التي دفعها المكتب عن كل عميل ولم تُسترد */
export async function govDueByClient() {
  const rows = await db.txPayment.findMany({
    where: { payer: "OFFICE", reimbursedAt: null },
    select: { amount: true, transaction: { select: { company: { select: { clientId: true, client: { select: { name: true } } } } } } },
  });
  const m = new Map<string, GovDue>();
  for (const r of rows) {
    const c = r.transaction.company;
    const g = m.get(c.clientId) ?? { name: c.client.name, cents: 0, count: 0 };
    g.cents += Math.round(Number(r.amount) * 100); g.count++;
    m.set(c.clientId, g);
  }
  return m;
}
