import "server-only";
// الحسابات (6): شجرة الحسابات والقيود المزدوجة.
// القيود الآلية مشتقة من المستندات (فواتير، دفعات، رسوم حكومية، مصروفات، مسيرات، سلف، مشتريات)
// وتُزامَن بلا تكرار: قيد واحد لكل مستند (source + sourceId) ببصمة تكشف أي تغيّر فيُعاد بناؤه.
import { createHash } from "node:crypto";
import type { AccountType, JournalSource, PaymentMethod, Prisma } from "@prisma/client";
import { baseDb } from "@/lib/db";
import { billNumber } from "@/lib/bills";
import { expenseNumber } from "@/lib/expenses";
import { invoiceNumber } from "@/lib/invoices";
import { txNumber } from "./format";

export const TYPE_LABELS: Record<AccountType, string> = { ASSET: "أصول", LIABILITY: "خصوم", EQUITY: "حقوق الملكية", REVENUE: "إيرادات", EXPENSE: "مصروفات" };
/** الحسابات ذات الطبيعة المدينة (رصيدها = مدين − دائن) */
export const DEBIT_NATURE: Record<AccountType, boolean> = { ASSET: true, EXPENSE: true, LIABILITY: false, EQUITY: false, REVENUE: false };
export const SOURCE_LABELS: Record<JournalSource, string> = {
  MANUAL: "قيد يدوي", INVOICE: "فاتورة / إشعار", PAYMENT: "دفعة عميل", GOV_FEE: "رسوم حكومية عن العميل", GOV_REFUND: "استرداد رسوم حكومية",
  EXPENSE: "مصروف", PAYROLL: "اعتماد مسير", PAYROLL_PAID: "صرف مسير", ADVANCE: "سلفة موظف", ADVANCE_REPAY: "سداد سلفة", PURCHASE: "مشتريات", PETTY_FUND: "عهدة نقدية", BILL_PAYMENT: "سداد فاتورة مورد",
};
export const jvNumber = (n: number) => `JV-${String(n).padStart(4, "0")}`;

type SysAccount = { key: string; code: string; name: string; type: AccountType; parent?: string; group?: boolean };
/** حسابات النظام — تُنشأ مرة واحدة ويمكن للمدير تعديل أسمائها */
export const SYSTEM_ACCOUNTS: SysAccount[] = [
  { key: "g:asset", code: "1000", name: "الأصول", type: "ASSET", group: true },
  { key: "cash", code: "1100", name: "الصندوق (النقدية)", type: "ASSET", parent: "g:asset" },
  { key: "petty", code: "1105", name: "العهد النقدية لدى الموظفين", type: "ASSET", parent: "g:asset" },
  { key: "bank", code: "1110", name: "البنك", type: "ASSET", parent: "g:asset" },
  { key: "ar", code: "1200", name: "ذمم العملاء", type: "ASSET", parent: "g:asset" },
  { key: "govrec", code: "1300", name: "رسوم حكومية مستحقة الاسترداد من العملاء", type: "ASSET", parent: "g:asset" },
  { key: "vatin", code: "1400", name: "ضريبة القيمة المضافة — المدخلات", type: "ASSET", parent: "g:asset" },
  { key: "adv", code: "1500", name: "سلف الموظفين", type: "ASSET", parent: "g:asset" },
  { key: "fixed", code: "1600", name: "الأصول الثابتة", type: "ASSET", parent: "g:asset" },
  { key: "g:liab", code: "2000", name: "الخصوم", type: "LIABILITY", group: true },
  { key: "ap", code: "2100", name: "ذمم الموردين", type: "LIABILITY", parent: "g:liab" },
  { key: "vatout", code: "2200", name: "ضريبة القيمة المضافة — المخرجات", type: "LIABILITY", parent: "g:liab" },
  { key: "salpay", code: "2300", name: "رواتب مستحقة الدفع", type: "LIABILITY", parent: "g:liab" },
  { key: "gosi", code: "2400", name: "التأمينات الاجتماعية المستحقة", type: "LIABILITY", parent: "g:liab" },
  { key: "g:equity", code: "3000", name: "حقوق الملكية", type: "EQUITY", group: true },
  { key: "capital", code: "3100", name: "رأس المال", type: "EQUITY", parent: "g:equity" },
  { key: "retained", code: "3200", name: "الأرباح المبقاة وجاري المالك", type: "EQUITY", parent: "g:equity" },
  { key: "g:rev", code: "4000", name: "الإيرادات", type: "REVENUE", group: true },
  { key: "rev", code: "4100", name: "إيرادات الخدمات", type: "REVENUE", parent: "g:rev" },
  { key: "otherrev", code: "4200", name: "إيرادات أخرى", type: "REVENUE", parent: "g:rev" },
  { key: "g:exp", code: "5000", name: "المصروفات", type: "EXPENSE", group: true },
  { key: "sal", code: "5100", name: "الرواتب والأجور", type: "EXPENSE", parent: "g:exp" },
  { key: "pur", code: "5200", name: "المشتريات", type: "EXPENSE", parent: "g:exp" },
  { key: "g:opex", code: "5300", name: "المصروفات التشغيلية", type: "EXPENSE", parent: "g:exp", group: true },
];

const cents = (v: Prisma.Decimal | number | string | null | undefined) => Math.round(Number(v ?? 0) * 100);
const methodAccount = (m: PaymentMethod) => (m === "CASH" ? "cash" : "bank");
const monthEnd = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0));
};
const day = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
// التواريخ المخزّنة كـ DateTime (لا Date) تُحوَّل لتاريخ الرياض
const riyadhDay = (d: Date) => day(new Date(d.getTime() + 3 * 3600_000));

/** سطر مقترح: key حساب النظام (أو exp:<الفئة>) والمبلغ بالهللات (موجب = مدين، سالب = دائن) */
type PLine = { key: string; c: number; note?: string; clientId?: string | null };
export type PlannedEntry = { source: JournalSource; sourceId: string; date: Date; memo: string; lines: PLine[] };

/** إنشاء حسابات النظام الناقصة، وحساب لكل فئة مصروفات تحت 5300 */
export async function ensureAccounts(expenseCats: string[] = []) {
  const existing = await baseDb.ledgerAccount.findMany({ select: { id: true, key: true, code: true } });
  const byKey = new Map(existing.filter((a) => a.key).map((a) => [a.key!, a.id]));
  const codes = new Set(existing.map((a) => a.code));
  for (const a of SYSTEM_ACCOUNTS) {
    if (byKey.has(a.key)) continue;
    let code = a.code;
    while (codes.has(code)) code = String(Number(code) + 1);
    const row = await baseDb.ledgerAccount.create({ data: { key: a.key, code, name: a.name, type: a.type, isGroup: !!a.group, parentId: a.parent ? byKey.get(a.parent) : undefined } });
    byKey.set(a.key, row.id);
    codes.add(code);
  }
  for (const cat of expenseCats) {
    const key = `exp:${cat}`;
    if (byKey.has(key)) continue;
    let n = 5301;
    while (codes.has(String(n))) n++;
    const row = await baseDb.ledgerAccount.create({ data: { key, code: String(n), name: cat, type: "EXPENSE", parentId: byKey.get("g:opex") } });
    byKey.set(key, row.id);
    codes.add(String(n));
  }
  return byKey;
}

/** القيود المتوقعة من المستندات الحالية */
export async function plannedEntries(): Promise<PlannedEntry[]> {
  const out: PlannedEntry[] = [];
  const [invoices, payments, fees, expenses, runs, advances, repays, purchases, pettyMoves, billPays] = await Promise.all([
    baseDb.invoice.findMany({ where: { status: { not: "DRAFT" }, number: { not: null } }, select: { id: true, kind: true, number: true, issueDate: true, issuedAt: true, subtotal: true, vatAmount: true, total: true, clientId: true, client: { select: { name: true } } } }),
    baseDb.invoicePayment.findMany({ select: { id: true, amount: true, paidOn: true, method: true, reference: true, invoice: { select: { kind: true, number: true, clientId: true, client: { select: { name: true } } } } } }),
    baseDb.txPayment.findMany({ where: { payer: "OFFICE" }, select: { id: true, amount: true, paidAt: true, reimbursedAt: true, sadadNo: true, transaction: { select: { number: true, company: { select: { clientId: true, client: { select: { name: true } } } } } } } }),
    baseDb.expense.findMany({ select: { id: true, number: true, date: true, category: true, description: true, amount: true, vatAmount: true, method: true, pettySpend: { select: { id: true } }, bill: { select: { status: true } } } }),
    baseDb.payrollRun.findMany({ where: { status: { in: ["APPROVED", "PAID"] } }, select: { id: true, month: true, status: true, approvedAt: true, paidAt: true, slips: { select: { net: true, gosiDeduction: true, advanceDeduction: true } } } }),
    baseDb.salaryAdvance.findMany({ where: { status: { in: ["ACTIVE", "SETTLED"] } }, select: { id: true, number: true, amount: true, approvedAt: true, createdAt: true, employee: { select: { fullName: true } }, repayments: { where: { kind: "OPENING" }, select: { amount: true } } } }),
    baseDb.advanceRepayment.findMany({ where: { kind: { in: ["CASH", "SETTLEMENT"] } }, select: { id: true, amount: true, kind: true, createdAt: true, advance: { select: { number: true, employee: { select: { fullName: true } } } } } }),
    baseDb.purchaseRequest.findMany({ where: { status: "RECEIVED", totalActual: { not: null } }, select: { id: true, number: true, title: true, totalActual: true, receivedAt: true, updatedAt: true, bill: { select: { status: true } } } }),
    baseDb.pettyMove.findMany({ select: { id: true, kind: true, amount: true, date: true, method: true, reference: true, fund: { select: { name: true } } } }),
    baseDb.supplierBillPayment.findMany({ where: { bill: { status: "OPEN" } }, select: { id: true, amount: true, paidOn: true, method: true, reference: true, bill: { select: { number: true, supplier: { select: { name: true } } } } } }),
  ]);

  for (const i of invoices) {
    const no = invoiceNumber(i.kind, i.number);
    const sign = i.kind === "CREDIT_NOTE" ? -1 : 1;
    const t = cents(i.total), s = cents(i.subtotal), v = cents(i.vatAmount);
    out.push({
      source: "INVOICE", sourceId: i.id, date: i.issueDate ?? riyadhDay(i.issuedAt ?? new Date()), memo: `${no} — ${i.client.name}`,
      lines: [{ key: "ar", c: sign * t, clientId: i.clientId }, { key: "rev", c: -sign * s }, { key: "vatout", c: -sign * v }],
    });
  }
  for (const p of payments) {
    const a = cents(p.amount);
    out.push({
      source: "PAYMENT", sourceId: p.id, date: p.paidOn, memo: `دفعة ${invoiceNumber(p.invoice.kind, p.invoice.number)} — ${p.invoice.client.name}${p.reference ? ` (${p.reference})` : ""}`,
      lines: [{ key: methodAccount(p.method), c: a }, { key: "ar", c: -a, clientId: p.invoice.clientId }],
    });
  }
  for (const f of fees) {
    const a = cents(f.amount), tx = txNumber(f.transaction.number);
    out.push({
      source: "GOV_FEE", sourceId: f.id, date: f.paidAt, memo: `رسوم حكومية ${tx} — ${f.transaction.company.client.name}${f.sadadNo ? ` (سداد ${f.sadadNo})` : ""}`,
      lines: [{ key: "govrec", c: a, clientId: f.transaction.company.clientId }, { key: "bank", c: -a }],
    });
    if (f.reimbursedAt) out.push({
      source: "GOV_REFUND", sourceId: f.id, date: riyadhDay(f.reimbursedAt), memo: `استرداد رسوم ${tx} — ${f.transaction.company.client.name}`,
      lines: [{ key: "bank", c: a }, { key: "govrec", c: -a, clientId: f.transaction.company.clientId }],
    });
  }
  for (const e of expenses) {
    const a = cents(e.amount), v = cents(e.vatAmount);
    out.push({
      source: "EXPENSE", sourceId: e.id, date: e.date, memo: `${expenseNumber(e.number)} — ${e.description}`,
      lines: [{ key: `exp:${e.category}`, c: a - v }, { key: "vatin", c: v }, { key: e.bill?.status === "OPEN" ? "ap" : e.pettySpend ? "petty" : methodAccount(e.method), c: -a }], // فاتورة المورد الآجلة دائنة لذمم الموردين، ومصروف العهدة من حسابها
    });
  }
  for (const r of runs) {
    const net = r.slips.reduce((s, x) => s + cents(x.net), 0), gosi = r.slips.reduce((s, x) => s + cents(x.gosiDeduction), 0), adv = r.slips.reduce((s, x) => s + cents(x.advanceDeduction), 0);
    // تكلفة الرواتب = الإجمالي ناقص الحسومات التي تخفض الأجر (غياب، تأخير، جزاءات، أخرى) = الصافي + التأمينات + أقساط السلف
    out.push({
      source: "PAYROLL", sourceId: r.id, date: monthEnd(r.month), memo: `مسير رواتب ${r.month}`,
      lines: [{ key: "sal", c: net + gosi + adv }, { key: "salpay", c: -net }, { key: "gosi", c: -gosi, note: "حصة الموظفين" }, { key: "adv", c: -adv, note: "أقساط السلف" }],
    });
    if (r.status === "PAID") out.push({
      source: "PAYROLL_PAID", sourceId: r.id, date: riyadhDay(r.paidAt ?? r.approvedAt ?? new Date()), memo: `صرف رواتب ${r.month}`,
      lines: [{ key: "salpay", c: net }, { key: "bank", c: -net }],
    });
  }
  for (const a of advances) {
    const amt = cents(a.amount) - a.repayments.reduce((s, x) => s + cents(x.amount), 0);
    if (amt <= 0) continue;
    out.push({
      source: "ADVANCE", sourceId: a.id, date: riyadhDay(a.approvedAt ?? a.createdAt), memo: `سلفة ADV-${String(a.number).padStart(4, "0")} — ${a.employee.fullName}`,
      lines: [{ key: "adv", c: amt }, { key: "bank", c: -amt }],
    });
  }
  for (const r of repays) {
    const amt = cents(r.amount);
    out.push({
      source: "ADVANCE_REPAY", sourceId: r.id, date: riyadhDay(r.createdAt), memo: `سداد سلفة ADV-${String(r.advance.number).padStart(4, "0")} — ${r.advance.employee.fullName}${r.kind === "SETTLEMENT" ? " (من مستحقات نهاية الخدمة)" : ""}`,
      lines: [{ key: r.kind === "SETTLEMENT" ? "salpay" : "bank", c: amt }, { key: "adv", c: -amt }],
    });
  }
  for (const p of purchases) {
    const amt = cents(p.totalActual);
    out.push({
      source: "PURCHASE", sourceId: p.id, date: p.receivedAt ?? riyadhDay(p.updatedAt), memo: `مشتريات PUR-${String(p.number).padStart(4, "0")} — ${p.title}`,
      lines: [{ key: "pur", c: amt }, { key: p.bill?.status === "OPEN" ? "ap" : "bank", c: -amt }], // مشتريات بفاتورة آجلة تُسدَّد من ذمم الموردين
    });
  }
  for (const b of billPays) {
    const amt = cents(b.amount);
    out.push({
      source: "BILL_PAYMENT", sourceId: b.id, date: b.paidOn, memo: `سداد ${billNumber(b.bill.number)} — ${b.bill.supplier.name}${b.reference ? ` (${b.reference})` : ""}`,
      lines: [{ key: "ap", c: amt }, { key: methodAccount(b.method), c: -amt }],
    });
  }
  for (const m of pettyMoves) {
    const amt = cents(m.amount), sign = m.kind === "FUND" ? 1 : -1;
    out.push({
      source: "PETTY_FUND", sourceId: m.id, date: m.date, memo: `${m.kind === "FUND" ? "تغذية" : "إعادة نقدية من"} العهدة «${m.fund.name}»${m.reference ? ` (${m.reference})` : ""}`,
      lines: [{ key: "petty", c: sign * amt }, { key: methodAccount(m.method), c: -sign * amt }],
    });
  }
  // حذف السطور الصفرية؛ القيد بلا سطور لا يُنشأ
  for (const e of out) e.lines = e.lines.filter((l) => l.c !== 0);
  return out.filter((e) => e.lines.length > 0);
}

const hashOf = (e: PlannedEntry) => createHash("sha256").update(JSON.stringify([e.date.toISOString().slice(0, 10), e.memo, e.lines])).digest("hex").slice(0, 32);

let syncing: Promise<{ created: number; updated: number; removed: number; frozen: number }> | null = null;

/** مزامنة القيود الآلية مع المستندات (آمنة للتكرار، وتعمل مرة واحدة في الوقت نفسه) */
export function syncLedger() {
  if (!syncing) syncing = doSync().finally(() => { syncing = null; });
  return syncing;
}

async function doSync() {
  const { lockedThrough, isLocked, firstOpenDay } = await import("./period-lock");
  const lock = await lockedThrough();
  // الفترة المقفلة: قيدها لا يُعدَّل ولا يُحذف، والمستند الجديد المؤرخ داخلها يُقيَّد في أول يوم مفتوح بعدها
  const defer = (e: PlannedEntry): PlannedEntry => (lock && isLocked(lock, e.date)
    ? { ...e, date: firstOpenDay(lock), memo: `${e.memo} (مؤجل من ${e.date.toISOString().slice(0, 10)} — فترة مقفلة)`.slice(0, 300) }
    : e);
  const planned = await plannedEntries();
  const cats = [...new Set(planned.flatMap((e) => e.lines.map((l) => l.key)).filter((k) => k.startsWith("exp:")).map((k) => k.slice(4)))];
  const accounts = await ensureAccounts(cats);
  const existing = await baseDb.journalEntry.findMany({ where: { source: { not: "MANUAL" } }, select: { id: true, source: true, sourceId: true, hash: true, date: true } });
  const have = new Map(existing.map((e) => [`${e.source}:${e.sourceId}`, e]));
  let created = 0, updated = 0, removed = 0, frozen = 0;
  const seen = new Set<string>();
  for (const orig of planned) {
    const k = `${orig.source}:${orig.sourceId}`;
    seen.add(k);
    const cur = have.get(k);
    // قيد في فترة مقفلة يبقى كما هو؛ ويُحصى إن تغيّر مستنده بعد الإقفال
    if (cur && isLocked(lock, cur.date)) { if (cur.hash !== hashOf(orig)) frozen++; continue; }
    const e = defer(orig);
    const h = hashOf(e);
    if (cur?.hash === h) continue;
    const lines = e.lines.map((l) => ({ accountId: accounts.get(l.key)!, debit: l.c > 0 ? l.c / 100 : 0, credit: l.c < 0 ? -l.c / 100 : 0, note: l.note, clientId: l.clientId ?? undefined }));
    await baseDb.$transaction(async (tx) => {
      if (cur) {
        await tx.journalLine.deleteMany({ where: { entryId: cur.id } });
        await tx.journalEntry.update({ where: { id: cur.id }, data: { date: e.date, memo: e.memo, hash: h, lines: { create: lines } } });
      } else {
        await tx.journalEntry.create({ data: { source: e.source, sourceId: e.sourceId, date: e.date, memo: e.memo, hash: h, lines: { create: lines } } });
      }
    });
    if (cur) updated++;
    else created++;
  }
  const goneAll = existing.filter((e) => !seen.has(`${e.source}:${e.sourceId}`));
  const gone = goneAll.filter((e) => !isLocked(lock, e.date)).map((e) => e.id);
  frozen += goneAll.length - gone.length;
  if (gone.length) removed = (await baseDb.journalEntry.deleteMany({ where: { id: { in: gone } } })).count;
  return { created, updated, removed, frozen };
}

export type AccountRow = { id: string; code: string; name: string; type: AccountType; key: string | null; parentId: string | null; isGroup: boolean; active: boolean };
export type Balance = { opening: number; debit: number; credit: number; closing: number };

/** أرصدة الحسابات بالهللات: الافتتاحي (قبل from) والحركة في الفترة والختامي — للحسابات التجميعية مجموع أبنائها */
export async function balances(from: Date | null, to: Date) {
  const accounts: AccountRow[] = await baseDb.ledgerAccount.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true, type: true, key: true, parentId: true, isGroup: true, active: true } });
  const sums = async (where: Prisma.JournalEntryWhereInput) => {
    const rows = await baseDb.journalLine.groupBy({ by: ["accountId"], where: { entry: where }, _sum: { debit: true, credit: true } });
    return new Map(rows.map((r) => [r.accountId, { d: cents(r._sum.debit), c: cents(r._sum.credit) }]));
  };
  const [before, during] = await Promise.all([from ? sums({ date: { lt: from } }) : Promise.resolve(new Map<string, { d: number; c: number }>()), sums({ date: { gte: from ?? new Date(0), lte: to } })]);
  const map = new Map<string, Balance>();
  for (const a of accounts) {
    const nat = DEBIT_NATURE[a.type] ? 1 : -1;
    const b = before.get(a.id), m = during.get(a.id);
    const opening = b ? nat * (b.d - b.c) : 0;
    const debit = m?.d ?? 0, credit = m?.c ?? 0;
    map.set(a.id, { opening, debit, credit, closing: opening + nat * (debit - credit) });
  }
  // تجميع الأبناء في الآباء (من الأعمق)
  const depth = (a: AccountRow): number => (a.parentId ? 1 + depth(accounts.find((x) => x.id === a.parentId)!) : 0);
  const totals = new Map<string, Balance>([...map].map(([k, v]) => [k, { ...v }]));
  for (const a of [...accounts].sort((x, y) => depth(y) - depth(x))) {
    if (!a.parentId) continue;
    const p = totals.get(a.parentId)!, c = totals.get(a.id)!;
    p.opening += c.opening; p.debit += c.debit; p.credit += c.credit; p.closing += c.closing;
  }
  return { accounts, own: map, totals, depth: new Map(accounts.map((a) => [a.id, depth(a)])) };
}

/** صافي ربح الفترة بالهللات (إيرادات − مصروفات) حتى تاريخ */
export function profitOf(b: Awaited<ReturnType<typeof balances>>, field: "closing" | "opening" = "closing") {
  let p = 0;
  for (const a of b.accounts) {
    if (a.isGroup) continue;
    const v = b.own.get(a.id)![field];
    if (a.type === "REVENUE") p += v;
    if (a.type === "EXPENSE") p -= v;
  }
  return p;
}

/** التحقق من قيد يدوي: سطران على الأقل، حسابات غير تجميعية، مدين = دائن */
export function validateManual(lines: { accountId: string; debit: number; credit: number }[], accounts: Map<string, AccountRow>) {
  const used = lines.filter((l) => l.debit > 0 || l.credit > 0);
  if (used.length < 2) return "القيد يحتاج سطرين على الأقل";
  for (const l of used) {
    const a = accounts.get(l.accountId);
    if (!a) return "اختر الحساب في كل سطر";
    if (a.isGroup) return `«${a.name}» حساب تجميعي لا يُرحَّل عليه`;
    if (l.debit > 0 && l.credit > 0) return "السطر الواحد إما مدين أو دائن";
  }
  const d = used.reduce((s, l) => s + Math.round(l.debit * 100), 0), c = used.reduce((s, l) => s + Math.round(l.credit * 100), 0);
  if (d !== c) return `القيد غير متوازن: المدين ${(d / 100).toFixed(2)} والدائن ${(c / 100).toFixed(2)}`;
  return null;
}

/** رابط المستند المصدر للقيد */
export function sourceHref(source: JournalSource, sourceId: string | null): string | null {
  if (!sourceId) return null;
  switch (source) {
    case "INVOICE": return `/accounts/invoices/${sourceId}`;
    case "EXPENSE": return `/accounts/expenses/${sourceId}`;
    case "PAYROLL": case "PAYROLL_PAID": return `/employees/payroll/${sourceId}`;
    case "PURCHASE": return `/admin-affairs/procurement/${sourceId}`;
    case "BILL_PAYMENT": return "/accounts/bills";
    case "PETTY_FUND": return "/accounts/petty-cash";
    case "PAYMENT": case "GOV_FEE": case "GOV_REFUND": case "ADVANCE": case "ADVANCE_REPAY": return null;
    default: return null;
  }
}
