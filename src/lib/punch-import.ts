// قراءة ملفات أجهزة البصمة (ZKTeco وأمثالها): Excel أو CSV أو ملف attlog النصي
// كل سطر = بصمة (رقم الموظف في الجهاز + التاريخ والوقت). أول بصمة في اليوم = حضور، وآخر بصمة = انصراف.
import "server-only";
import { ExcelJS } from "./excel";

type Cell = string | Date | number | null;
export type PunchDay = { code: string; date: Date; first: Date; last: Date | null; count: number };

const RIYADH_OFFSET = 3 * 60 * 60 * 1000;
const wall = (y: number, mo: number, d: number, h: number, mi: number, s = 0) =>
  new Date(Date.UTC(y, mo - 1, d, h, mi, s) - RIYADH_OFFSET);
const toLatin = (s: string) => s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));

// يحوّل نص التاريخ/الوقت لتوقيت السعودية. يقبل: 2026-11-29 08:01[:22] · 2026/11/29 · 29/11/2026 8:01 م · 08:01 AM
function parseDateTime(raw: Cell, timeRaw?: Cell): Date | null {
  if (raw instanceof Date) {
    // Excel يخزّن وقت الجدار كأنه UTC
    let h = raw.getUTCHours(), mi = raw.getUTCMinutes(), s = raw.getUTCSeconds();
    if (timeRaw !== undefined) {
      const t = parseTime(timeRaw);
      if (!t) return null;
      [h, mi, s] = t;
    }
    return wall(raw.getUTCFullYear(), raw.getUTCMonth() + 1, raw.getUTCDate(), h, mi, s);
  }
  if (raw === null || raw === undefined) return null;
  const str = toLatin(String(raw)).trim();
  let y: number, mo: number, d: number;
  let rest: string;
  let m = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(.*)$/);
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; rest = m[4]; }
  else {
    m = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(.*)$/);
    if (!m) return null;
    d = +m[1]; mo = +m[2]; y = +m[3]; rest = m[4];
  }
  const t = parseTime(timeRaw !== undefined ? timeRaw : rest);
  if (!t || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return wall(y, mo, d, t[0], t[1], t[2]);
}

function parseTime(raw: Cell): [number, number, number] | null {
  if (raw instanceof Date) return [raw.getUTCHours(), raw.getUTCMinutes(), raw.getUTCSeconds()];
  if (typeof raw === "number" && raw >= 0 && raw < 1) { // كسر يوم من Excel
    const sec = Math.round(raw * 86400);
    return [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60];
  }
  const str = toLatin(String(raw ?? "")).trim().replace(/^T/, "");
  const m = str.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|ص|م)?/i);
  if (!m) return null;
  let h = +m[1];
  const ap = m[4]?.toUpperCase();
  if ((ap === "PM" || ap === "م") && h < 12) h += 12;
  if ((ap === "AM" || ap === "ص") && h === 12) h = 0;
  if (h > 23 || +m[2] > 59) return null;
  return [h, +m[2], m[3] ? +m[3] : 0];
}

async function readRows(buf: Buffer, name: string): Promise<Cell[][]> {
  if (/\.xlsx$/i.test(name)) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    const rows: Cell[][] = [];
    ws?.eachRow({ includeEmpty: false }, (row) => {
      const vals = (row.values as unknown[]).slice(1).map((v): Cell => {
        if (v === null || v === undefined) return null;
        if (v instanceof Date || typeof v === "number") return v;
        if (typeof v === "object" && v && "text" in v) return String((v as { text: unknown }).text);
        if (typeof v === "object" && v && "result" in v) return (v as { result: Cell }).result;
        return String(v);
      });
      rows.push(vals);
    });
    return rows;
  }
  const text = buf.toString("utf8").replace(/^﻿/, "");
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const sample = lines.slice(0, 5).join("\n");
  const delim = sample.includes("\t") ? "\t" : (sample.match(/;/g)?.length ?? 0) > (sample.match(/,/g)?.length ?? 0) ? ";" : ",";
  return lines.map((l) => l.split(delim).map((c) => c.trim().replace(/^"(.*)"$/, "$1")));
}

const CODE_RE = /(ac[-\s.]?no|user\s?id|enroll|emp(loyee)?\s?(no|id|code)|badge|^id$|^no\.?$|رقم\s?(البصمة|الموظف|الجهاز)?|الكود|كود)/i;
const NAME_RE = /(name|الاسم)/i;
const DT_RE = /(date\s?\/?\s?time|datetime|check\s?time|clock|punch|time|التاريخ والوقت|الوقت|وقت)/i;
const DATE_RE = /(^date$|التاريخ$|^التاريخ)/i;

export async function parsePunchFile(buf: Buffer, name: string): Promise<{ punches: number; days: PunchDay[] } | { error: string }> {
  if (!/\.(xlsx|csv|txt|dat)$/i.test(name)) return { error: "نوع الملف غير مدعوم. الأنواع المسموح بها: Excel (xlsx) أو CSV أو ملف attlog النصي (txt/dat)" };
  let rows: Cell[][];
  try { rows = await readRows(buf, name); } catch { return { error: "تعذرت قراءة الملف. تأكد أنه ملف Excel أو CSV سليم" }; }
  if (rows.length === 0) return { error: "الملف فارغ" };

  // البحث عن صف العناوين في أول 10 صفوف
  let codeCol = -1, dtCol = -1, dateCol = -1, timeCol = -1, start = 0;
  for (let i = 0; i < Math.min(10, rows.length) && codeCol < 0; i++) {
    const hdr = rows[i].map((c) => String(c ?? "").trim());
    const cc = hdr.findIndex((h) => CODE_RE.test(h) && !NAME_RE.test(h));
    if (cc < 0) continue;
    const dc = hdr.findIndex((h, j) => j !== cc && DATE_RE.test(h));
    const tc = hdr.findIndex((h, j) => j !== cc && j !== dc && /^(time|الوقت|وقت)$/i.test(h));
    const dt = hdr.findIndex((h, j) => j !== cc && DT_RE.test(h));
    if (dc >= 0 && tc >= 0) { codeCol = cc; dateCol = dc; timeCol = tc; start = i + 1; }
    else if (dt >= 0) { codeCol = cc; dtCol = dt; start = i + 1; }
  }
  // بدون عناوين (ملف attlog): العمود الأول الرقم والثاني التاريخ والوقت
  if (codeCol < 0) {
    const r = rows[0];
    if (r.length >= 2 && /^\s*\w+\s*$/.test(String(r[0] ?? "")) && parseDateTime(r[1])) { codeCol = 0; dtCol = 1; start = 0; }
    else return { error: "لم يتم التعرف على أعمدة الملف. يجب أن يحتوي على عمود رقم الموظف في الجهاز (AC-No أو User ID) وعمود التاريخ والوقت" };
  }

  const map = new Map<string, PunchDay>();
  let punches = 0;
  for (const r of rows.slice(start)) {
    const code = toLatin(String(r[codeCol] ?? "")).trim().replace(/\.0$/, "");
    if (!code) continue;
    const at = dtCol >= 0 ? parseDateTime(r[dtCol]) : parseDateTime(r[dateCol], r[timeCol]);
    if (!at) continue;
    punches++;
    const local = new Date(at.getTime() + RIYADH_OFFSET);
    const date = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
    const key = `${code}|${date.toISOString().slice(0, 10)}`;
    const d = map.get(key);
    if (!d) map.set(key, { code, date, first: at, last: null, count: 1 });
    else {
      d.count++;
      if (at < d.first) { d.last = d.last && d.last > d.first ? d.last : d.first; d.first = at; }
      else if (!d.last || at > d.last) d.last = at;
    }
  }
  if (punches === 0) return { error: "لم توجد بصمات صالحة في الملف (تحقق من صيغة التاريخ والوقت)" };
  return { punches, days: [...map.values()] };
}
