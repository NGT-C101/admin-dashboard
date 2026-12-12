import "server-only";
import type { CollectionKind } from "@prisma/client";
import { getCompanyProfile } from "./company";
import { db } from "./db";
import { formatDate, formatSAR } from "./format";
import { formatIban } from "./hr";
import { allocate, planStatus } from "./installments";
import { balanceOf, invoiceNumber, num } from "./invoices";
import { DAY_MS } from "./time";

// متابعة التحصيل: من عليه مستحقات، ومتى تواصلنا معه، وبماذا وعد
export const COLLECTION_LABELS: Record<CollectionKind, string> = {
  REMINDER: "تذكير بالسداد", CALL: "اتصال", PROMISE: "وعد بالسداد", DISPUTE: "اعتراض على الفاتورة", NOTE: "ملاحظة",
};
export const COLLECTION_STYLES: Record<CollectionKind, string> = {
  REMINDER: "bg-sky-50 text-sky-700 ring-sky-200",
  CALL: "bg-neutral-100 text-neutral-700 ring-neutral-200",
  PROMISE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  DISPUTE: "bg-rose-50 text-rose-700 ring-rose-200",
  NOTE: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};

export type PromiseState = "UPCOMING" | "TODAY" | "BROKEN" | "KEPT";
export const PROMISE_LABELS: Record<PromiseState, string> = { UPCOMING: "وعد قادم", TODAY: "موعد السداد اليوم", BROKEN: "وعد لم يُوفَ", KEPT: "سُدِّد بعد الوعد" };
export const PROMISE_STYLES: Record<PromiseState, string> = {
  UPCOMING: "bg-sky-50 text-sky-700 ring-sky-200",
  TODAY: "bg-amber-50 text-amber-800 ring-amber-200",
  BROKEN: "bg-rose-50 text-rose-700 ring-rose-200",
  KEPT: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

/** حالة آخر وعد: وُفي إن سُجّلت دفعة بعد تسجيله، وإلا قادم/اليوم/لم يُوفَ حسب تاريخه */
export function promiseState(p: { promisedOn: Date | null; createdAt: Date }, lastPaymentAt: Date | null, today: Date): PromiseState | null {
  if (!p.promisedOn) return null;
  if (lastPaymentAt && lastPaymentAt >= p.createdAt) return "KEPT";
  if (p.promisedOn > today) return "UPCOMING";
  if (p.promisedOn.getTime() === today.getTime()) return "TODAY";
  return "BROKEN";
}

export type OpenInvoice = {
  id: string; kind: "INVOICE"; number: number | null; issueDate: Date | null; dueDate: Date | null; balance: number;
  plan?: { overdue: number; next: { seq: number; dueOn: Date; remaining: number } | null } | null; // خطة الأقساط إن وُجدت
};
export type BoardRow = {
  clientId: string; name: string; phone: string | null; managerId: string | null; managerName: string | null;
  due: number; overdue: number; oldestDays: number; invoices: OpenInvoice[];
  last: { kind: CollectionKind; at: Date; by: string; note: string | null } | null;
  promise: { on: Date; amount: number | null; state: PromiseState } | null;
  disputed: boolean;
};

/** لوحة التحصيل: كل عميل عليه رصيد مستحق مع آخر تواصل وحالة الوعد */
export async function collectionBoard(today: Date, clientId?: string): Promise<BoardRow[]> {
  const inv = await db.invoice.findMany({
    where: { kind: "INVOICE", status: "ISSUED", ...(clientId ? { clientId } : {}) },
    select: {
      id: true, number: true, issueDate: true, dueDate: true, total: true, paid: true, credited: true, debited: true,
      installments: { select: { id: true, seq: true, dueOn: true, amount: true } },
      client: { select: { id: true, name: true, phone: true, accountManagerId: true, accountManager: { select: { name: true } } } },
    },
    orderBy: { dueDate: "asc" },
  });
  const by = new Map<string, BoardRow>();
  for (const i of inv) {
    const bal = balanceOf(i);
    if (bal <= 0.004) continue;
    const r = by.get(i.client.id) ?? {
      clientId: i.client.id, name: i.client.name, phone: i.client.phone, managerId: i.client.accountManagerId, managerName: i.client.accountManager?.name ?? null,
      due: 0, overdue: 0, oldestDays: 0, invoices: [], last: null, promise: null, disputed: false,
    };
    r.due += bal;
    // بخطة أقساط: المتأخر هو الأقساط التي فات موعدها فقط
    const plan = i.installments.length ? planStatus(allocate(i.installments, i.paid, today)) : null;
    const lateSince = plan ? plan.oldestLate : i.dueDate && i.dueDate < today ? i.dueDate : null;
    if (lateSince) {
      r.overdue += plan ? Math.min(plan.overdue, bal) : bal;
      r.oldestDays = Math.max(r.oldestDays, Math.floor((today.getTime() - lateSince.getTime()) / DAY_MS));
    }
    r.invoices.push({
      id: i.id, kind: "INVOICE", number: i.number, issueDate: i.issueDate, dueDate: i.dueDate, balance: bal,
      plan: plan && { overdue: plan.overdue, next: plan.next && { seq: plan.next.seq, dueOn: plan.next.dueOn, remaining: plan.next.remaining } },
    });
    by.set(i.client.id, r);
  }
  const ids = [...by.keys()];
  if (!ids.length) return [];
  const [notes, lastPays] = await Promise.all([
    db.collectionNote.findMany({
      where: { clientId: { in: ids } }, orderBy: { createdAt: "desc" },
      select: { clientId: true, kind: true, note: true, promisedOn: true, amount: true, createdAt: true, createdBy: { select: { name: true } } },
    }),
    db.invoicePayment.groupBy({ by: ["invoiceId"], where: { invoice: { clientId: { in: ids } } }, _max: { createdAt: true } }),
  ]);
  const invClient = new Map(inv.map((i) => [i.id, i.client.id]));
  const lastPay = new Map<string, Date>();
  for (const p of lastPays) {
    const c = invClient.get(p.invoiceId);
    if (c && p._max.createdAt && (!lastPay.get(c) || p._max.createdAt > lastPay.get(c)!)) lastPay.set(c, p._max.createdAt);
  }
  for (const n of notes) {
    const r = by.get(n.clientId)!;
    if (!r.last) r.last = { kind: n.kind, at: n.createdAt, by: n.createdBy.name, note: n.note };
    if (n.kind === "PROMISE" && !r.promise && n.promisedOn) {
      const st = promiseState(n, lastPay.get(n.clientId) ?? null, today);
      if (st) r.promise = { on: n.promisedOn, amount: n.amount ? num(n.amount) : null, state: st };
    }
  }
  // اعتراض قائم = آخر ما سُجّل مع العميل اعتراض
  for (const r of by.values()) r.disputed = r.last?.kind === "DISPUTE";
  return [...by.values()].map((r) => ({ ...r, due: Math.round(r.due * 100) / 100, overdue: Math.round(r.overdue * 100) / 100 }))
    .sort((a, b) => b.overdue - a.overdue || b.due - a.due);
}

/** نص تذكير مهذّب بالسداد للواتساب */
export async function reminderText(row: Pick<BoardRow, "name" | "due" | "overdue" | "invoices">, today: Date, profile?: Awaited<ReturnType<typeof getCompanyProfile>>) {
  const p = profile ?? (await getCompanyProfile());
  const lines = row.invoices.slice(0, 8).map((i) => {
    const when = i.plan
      ? [i.plan.overdue > 0 ? `أقساط متأخرة ${formatSAR(i.plan.overdue)}` : "", i.plan.next ? `القسط القادم ${formatSAR(i.plan.next.remaining)} في ${formatDate(i.plan.next.dueOn)}` : ""].filter(Boolean).join("، ")
      : i.dueDate && i.dueDate < today ? `استحقت ${formatDate(i.dueDate)}` : i.dueDate ? `تستحق ${formatDate(i.dueDate)}` : "";
    return `• ${invoiceNumber(i.kind, i.number)} بتاريخ ${formatDate(i.issueDate)} — المتبقي ${formatSAR(i.balance)}${when ? ` (${when})` : ""}`;
  });
  return [
    "السلام عليكم ورحمة الله وبركاته،",
    `عملاءنا الكرام ${row.name}، نود تذكيركم بلطف بالمستحقات القائمة لدينا:`,
    ...lines,
    `الإجمالي المستحق: ${formatSAR(row.due)}${row.overdue > 0 && row.overdue < row.due ? ` (منها ${formatSAR(row.overdue)} متأخرة)` : ""}.`,
    p.iban ? `للسداد بالتحويل: ${p.bankName ? `${p.bankName} — ` : ""}${formatIban(p.iban)} (يرجى ذكر رقم الفاتورة).` : "",
    "إن كنتم قد سددتم فنرجو إرسال صورة الحوالة ونعتذر عن التذكير. شاكرين تعاونكم.",
    p.legalName || "",
  ].filter(Boolean).join("\n");
}

/** تنبيهات يومية: مواعيد السداد الموعودة اليوم، والوعود التي مرّ يومها دون دفعة */
export async function promiseAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  const { notify, sectionUsers } = await import("./notifications");
  const yesterday = new Date(today.getTime() - DAY_MS);
  const promises = await db.collectionNote.findMany({
    where: { kind: "PROMISE", promisedOn: { in: [today, yesterday] } },
    select: { id: true, clientId: true, promisedOn: true, amount: true, createdAt: true, client: { select: { name: true, accountManagerId: true } } },
  });
  if (!promises.length) return 0;
  const accounts = await sectionUsers("accounts", "EDIT");
  let sent = 0;
  for (const p of promises) {
    const lastPay = await db.invoicePayment.findFirst({ where: { invoice: { clientId: p.clientId }, createdAt: { gte: p.createdAt } }, select: { id: true } });
    if (lastPay) continue; // وُفي الوعد
    const isToday = p.promisedOn!.getTime() === today.getTime();
    if (!(await once(`collect-promise:${p.id}:${isToday ? "today" : "broken"}`))) continue;
    await notify({
      to: [...accounts, p.client.accountManagerId], kind: "ACCOUNTS", href: `/accounts/statements/${p.clientId}`,
      title: isToday ? `موعد سداد موعود اليوم — ${p.client.name}` : `وعد سداد لم يُوفَ — ${p.client.name}`,
      body: `${p.amount ? `${formatSAR(num(p.amount))} ` : ""}بتاريخ ${formatDate(p.promisedOn)}${isToday ? " — تابع التحويل اليوم" : " — لم تُسجَّل دفعة؛ تواصل مع العميل"}`,
    });
    sent++;
  }
  return sent;
}


/** تنبيهات الأقساط: قبل الموعد بثلاثة أيام، وفي اليوم التالي لموعد قسط لم يُسدَّد */
export async function installmentAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  const { notify, sectionUsers } = await import("./notifications");
  const soon = new Date(today.getTime() + 3 * DAY_MS), yesterday = new Date(today.getTime() - DAY_MS);
  const insts = await db.invoiceInstallment.findMany({
    where: { dueOn: { in: [soon, yesterday] }, invoice: { status: "ISSUED", kind: "INVOICE" } },
    select: {
      id: true, seq: true, dueOn: true, invoiceId: true,
      invoice: {
        select: {
          id: true, kind: true, number: true, paid: true, total: true, credited: true, debited: true, clientId: true,
          installments: { select: { id: true, seq: true, dueOn: true, amount: true } },
          client: { select: { name: true, accountManagerId: true } },
        },
      },
    },
  });
  if (!insts.length) return 0;
  const accounts = await sectionUsers("accounts", "EDIT");
  let sent = 0;
  for (const x of insts) {
    if (balanceOf(x.invoice) <= 0) continue;
    const row = allocate(x.invoice.installments, x.invoice.paid, today).find((r) => r.id === x.id);
    if (!row || row.remaining <= 0) continue;
    const late = x.dueOn < today;
    if (!(await once(`inst-${late ? "late" : "soon"}:${x.id}`))) continue;
    const no = invoiceNumber(x.invoice.kind, x.invoice.number);
    await notify({
      to: [...accounts, x.invoice.client.accountManagerId], kind: "ACCOUNTS", href: `/accounts/invoices/${x.invoiceId}`,
      title: late ? `قسط لم يُسدَّد — ${x.invoice.client.name}` : `قسط يستحق بعد 3 أيام — ${x.invoice.client.name}`,
      body: `القسط ${x.seq} من ${no}: ${formatSAR(row.remaining)} بتاريخ ${formatDate(x.dueOn)}${late ? " — تواصل مع العميل" : " — يمكن إرسال تذكير من متابعة التحصيل"}`,
    });
    sent++;
  }
  return sent;
}
