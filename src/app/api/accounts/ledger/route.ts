// تصدير القيود للمحاسب: ميزان المراجعة ودفتر اليومية وشجرة الحسابات للفترة
import { can, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ExcelJS, addSheet, xlsxResponse } from "@/lib/excel";
import { DEBIT_NATURE, SOURCE_LABELS, TYPE_LABELS, balances, jvNumber, syncLedger } from "@/lib/ledger";
import { dateKey, parseDateKey, riyadhToday } from "@/lib/time";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !can(user, "accounts")) return new Response("غير مسموح", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const today = riyadhToday();
  const ok = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const from = ok(sp.get("from")) ? parseDateKey(sp.get("from")!) : new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
  const to = ok(sp.get("to")) ? parseDateKey(sp.get("to")!) : today;
  await syncLedger();
  const b = await balances(from, to);
  const wb = new ExcelJS.Workbook();
  const side = (v: number, dn: boolean) => { const n = dn ? v : -v; return [n > 0 ? n / 100 : 0, n < 0 ? -n / 100 : 0]; };
  addSheet(wb, "ميزان المراجعة", [
    { header: "الرمز", key: "code" }, { header: "الحساب", key: "name", width: 40 }, { header: "النوع", key: "type" },
    { header: "افتتاحي مدين", key: "od", money: true }, { header: "افتتاحي دائن", key: "oc", money: true },
    { header: "حركة مدين", key: "md", money: true }, { header: "حركة دائن", key: "mc", money: true },
    { header: "ختامي مدين", key: "cd", money: true }, { header: "ختامي دائن", key: "cc", money: true },
  ], b.accounts.filter((a) => !a.isGroup).map((a) => {
    const x = b.own.get(a.id)!, dn = DEBIT_NATURE[a.type];
    const [od, oc] = side(x.opening, dn), [cd, cc] = side(x.closing, dn);
    return { code: a.code, name: a.name, type: TYPE_LABELS[a.type], od, oc, md: x.debit / 100, mc: x.credit / 100, cd, cc };
  }).filter((r) => r.od || r.oc || r.md || r.mc || r.cd || r.cc));
  const lines = await db.journalLine.findMany({
    where: { entry: { date: { gte: from, lte: to } } },
    orderBy: [{ entry: { date: "asc" } }, { entry: { number: "asc" } }],
    select: { debit: true, credit: true, note: true, account: { select: { code: true, name: true } }, entry: { select: { number: true, date: true, memo: true, source: true } } },
  });
  addSheet(wb, "دفتر اليومية", [
    { header: "القيد", key: "no" }, { header: "التاريخ", key: "date", date: true }, { header: "البيان", key: "memo", width: 44 }, { header: "المصدر", key: "src" },
    { header: "رمز الحساب", key: "code" }, { header: "الحساب", key: "acc", width: 34 }, { header: "مدين", key: "d", money: true }, { header: "دائن", key: "c", money: true }, { header: "ملاحظة", key: "note" },
  ], lines.map((l) => ({ no: jvNumber(l.entry.number), date: l.entry.date, memo: l.entry.memo, src: SOURCE_LABELS[l.entry.source], code: l.account.code, acc: l.account.name, d: Number(l.debit), c: Number(l.credit), note: l.note ?? "" })));
  addSheet(wb, "شجرة الحسابات", [{ header: "الرمز", key: "code" }, { header: "الحساب", key: "name", width: 40 }, { header: "النوع", key: "type" }, { header: "تجميعي", key: "g" }],
    b.accounts.map((a) => ({ code: a.code, name: a.name, type: TYPE_LABELS[a.type], g: a.isGroup ? "نعم" : "" })));
  return xlsxResponse(wb, `ledger-${dateKey(from)}-${dateKey(to)}.xlsx`);
}
