"use server";

// الحسابات (6): شجرة الحسابات والقيود اليدوية (المدير) وإعادة مزامنة القيود الآلية
import { revalidatePath } from "next/cache";
import type { AccountType } from "@prisma/client";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { lockError } from "@/lib/period-lock";
import { executeDeletion, journalLabel, requestDeletion } from "@/lib/deletion";
import type { FormState } from "@/lib/forms";
import { type AccountRow, jvNumber, syncLedger, validateManual } from "@/lib/ledger";
import { parseDateKey, riyadhToday } from "@/lib/time";

const TYPES: AccountType[] = ["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"];
function refresh() {
  for (const p of ["/accounts/ledger", "/accounts/ledger/accounts", "/accounts/ledger/journal", "/accounts/ledger/balance-sheet"]) revalidatePath(p);
}
const toNum = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[,\s]/g, "");
  return s ? Number(s) : 0;
};

export async function createAccount(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "MANAGE");
  const code = String(fd.get("code") ?? "").trim(), name = String(fd.get("name") ?? "").trim();
  const parentId = String(fd.get("parentId") ?? "") || null;
  if (!/^\d{3,8}$/.test(code)) return { error: "رمز الحساب أرقام من 3 إلى 8 خانات" };
  if (name.length < 2) return { error: "اكتب اسم الحساب" };
  const parent = parentId ? await db.ledgerAccount.findUnique({ where: { id: parentId } }) : null;
  const type = parent ? parent.type : (fd.get("type") as AccountType);
  if (!TYPES.includes(type)) return { error: "اختر نوع الحساب" };
  if (parent && !parent.isGroup) return { error: "الحساب الأب يجب أن يكون تجميعياً" };
  if (await db.ledgerAccount.findUnique({ where: { code } })) return { error: "رمز الحساب مستخدم" };
  await db.ledgerAccount.create({ data: { code, name, type, parentId, isGroup: fd.get("isGroup") === "on" } });
  refresh();
  return { success: `أُضيف الحساب ${code} — ${name}` };
}

export async function updateAccount(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "MANAGE");
  const id = String(fd.get("id") ?? ""), name = String(fd.get("name") ?? "").trim();
  if (name.length < 2) return { error: "اكتب اسم الحساب" };
  await db.ledgerAccount.update({ where: { id }, data: { name, active: fd.get("active") === "on" } });
  refresh();
  return { success: "حُفظ الحساب" };
}

export async function deleteAccount(fd: FormData) {
  await requireSection("accounts", "MANAGE");
  const a = await db.ledgerAccount.findUnique({ where: { id: String(fd.get("id") ?? "") }, include: { _count: { select: { lines: true, children: true } } } });
  if (!a || a.key || a._count.lines || a._count.children) return; // حسابات النظام وما عليه حركة أو أبناء لا يُحذف
  await db.ledgerAccount.delete({ where: { id: a.id } });
  refresh();
}

/** قيد يدوي: قيد افتتاحي، رأس مال، رسوم بنكية، سداد التأمينات، إهلاك… */
export async function createManualEntry(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "MANAGE");
  const date = String(fd.get("date") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "اختر تاريخ القيد" };
  const d = parseDateKey(date);
  if (d > riyadhToday()) return { error: "تاريخ القيد لا يكون في المستقبل" };
  const locked = await lockError(d);
  if (locked) return { error: locked };
  const memo = String(fd.get("memo") ?? "").trim();
  if (memo.length < 3) return { error: "اكتب بيان القيد" };
  const ids = fd.getAll("accountId").map(String), debits = fd.getAll("debit").map(toNum), credits = fd.getAll("credit").map(toNum), notes = fd.getAll("note").map(String);
  if ([...debits, ...credits].some((n) => !Number.isFinite(n) || n < 0)) return { error: "المبالغ أرقام موجبة" };
  const lines = ids.map((accountId, i) => ({ accountId, debit: debits[i] ?? 0, credit: credits[i] ?? 0, note: notes[i]?.trim() || undefined })).filter((l) => l.debit > 0 || l.credit > 0);
  const accounts = new Map<string, AccountRow>((await db.ledgerAccount.findMany()).map((a) => [a.id, a]));
  const err = validateManual(lines, accounts);
  if (err) return { error: err };
  const e = await db.journalEntry.create({
    data: { source: "MANUAL", date: d, memo: memo.slice(0, 300), createdById: user.id, lines: { create: lines.map((l) => ({ accountId: l.accountId, debit: l.debit, credit: l.credit, note: l.note })) } },
  });
  refresh();
  return { success: `سُجّل القيد ${jvNumber(e.number)}` };
}

export async function deleteManualEntry(fd: FormData) {
  const user = await requireSection("accounts", "MANAGE");
  const e = await db.journalEntry.findFirst({ where: { id: String(fd.get("id") ?? ""), source: "MANUAL" }, select: { id: true, date: true } });
  if (!e || (await lockError(e.date))) return; // قيد داخل فترة مقفلة لا يُحذف
  const r = await requestDeletion(user, { kind: "journal", recordId: e.id, label: await journalLabel(e.id), href: "/accounts/ledger/journal", perm: "accounts:MANAGE" });
  if (r === "direct") await executeDeletion("journal", e.id);
  refresh();
}

export async function resyncLedger() {
  await requireSection("accounts", "EDIT");
  await syncLedger();
  refresh();
}
