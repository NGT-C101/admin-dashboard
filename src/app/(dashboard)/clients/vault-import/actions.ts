"use server";

// استيراد «بطاقات العميل» من ملف Excel مجمّع: كل صف = شركة/عميل + منصة + بيانات الدخول، وتتوزع على ملفات العملاء.
// لمن له «إدارة» العملاء فقط. الملف يُقرأ في الذاكرة ولا يُحفظ على الخادم، والمعاينة لا تعرض أي كلمة مرور.
import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { ExcelJS, cellText } from "@/lib/excel";
import { lookOf, platformFromText, readValue, toStore } from "@/lib/vault";

const MAX_ROWS = 3000;
type Key = "company" | "platform" | "username" | "secret" | "phone" | "email" | "note";
const HEADERS: Record<Key, string[]> = {
  company: ["الشركه", "اسم الشركه", "العميل", "اسم العميل", "المنشاه"],
  platform: ["المنصه", "الجهه", "اسم المنصه"],
  username: ["اسم المستخدم", "المستخدم", "اليوزر", "رقم الهويه", "user", "username"],
  secret: ["كلمه المرور", "كلمه السر", "الباسورد", "password"],
  phone: ["الجوال", "رقم الجوال", "الهاتف", "الجوال المرتبط"],
  email: ["الايميل", "البريد", "البريد الالكتروني", "email"],
  note: ["ملاحظات", "ملاحظه"],
};
// المنصة المكتوبة في الملف ← مفتاحها في المنصة (الباقي «منصة أخرى» باسمه)

const norm = (s: string) => s.trim().toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ـً-ْ]/g, "").replace(/\s+/g, " ");
// اسم الشركة للمطابقة: بلا «شركة/مؤسسة» ولا رموز
const nameKey = (s: string) => norm(s).replace(/^(شركه|مؤسسه|مجموعه)\s+/, "").replace(/\s+(للتجاره|للمقاولات)$/, "").replace(/[^\p{L}\p{N} ]/gu, "").trim();

function platformOf(raw: string): { platform: string; label: string | null } {
  const n = norm(raw);
  const key = platformFromText(n);
  if (key) return { platform: key, label: null };
  return { platform: "OTHER", label: raw.trim().slice(0, 80) };
}

export type VaultGroup = {
  key: string; fileName: string; rows: number[]; cards: number; dup: number; platforms: string[];
  clientId: string | null; clientName: string | null; companyId: string | null; how: "company" | "client" | "partial" | "manual" | null;
};
export type VaultReport = {
  mode: "check" | "commit"; sheets: string[]; sheet: string; rows: number; groups: VaultGroup[];
  notes: { row: number; msg: string }[]; created: number; dupTotal: number; clients: { id: string; name: string }[];
};
export type VaultImportState = { error?: string; report?: VaultReport } | undefined;

export async function importCredentials(_prev: VaultImportState, fd: FormData): Promise<VaultImportState> {
  const user = await requireSection("clients", "MANAGE");
  const mode = fd.get("mode") === "commit" ? "commit" : "check";
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "يرجى اختيار ملف Excel" };
  if (file.size > 10 * 1024 * 1024) return { error: "حجم الملف يتجاوز 10 ميجابايت" };

  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(await file.arrayBuffer()); } catch { return { error: "الملف ليس ملف Excel (xlsx) صالحاً. إن كان من Numbers: صدّره بصيغة Excel أولاً" }; }
  const sheets = wb.worksheets.map((w) => w.name);
  if (!sheets.length) return { error: "الملف فارغ" };

  // الورقة: المختارة، وإلا «سجل الحسابات»، وإلا أول ورقة فيها عمود «المنصة»
  const findHeader = (ws: ExcelJS.Worksheet) => {
    for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
      const cols = new Map<Key, number>();
      ws.getRow(r).eachCell((cell, c) => {
        const h = norm(cellText(cell.value));
        for (const k of Object.keys(HEADERS) as Key[]) if (!cols.has(k) && HEADERS[k].some((x) => h === x || h.startsWith(x))) cols.set(k, c);
      });
      if (cols.has("platform") && (cols.has("username") || cols.has("secret"))) return { row: r, cols };
    }
    return null;
  };
  const chosen = String(fd.get("sheet") ?? "");
  const ws = wb.worksheets.find((w) => w.name === chosen)
    ?? wb.worksheets.find((w) => norm(w.name) === norm("سجل الحسابات"))
    ?? wb.worksheets.find((w) => findHeader(w));
  const head = ws && findHeader(ws);
  if (!ws || !head) return { error: `لم يُعثر على صف عناوين فيه «المنصة» و«اسم المستخدم» أو «كلمة المرور»${chosen ? ` في ورقة «${chosen}»` : ""}` };
  if (!head.cols.has("company")) return { error: "لم يُعثر على عمود «الشركة» أو «العميل» في صف العناوين" };

  const notes: VaultReport["notes"] = [];
  type Row = Record<Key, string> & { row: number };
  const rows: Row[] = [];
  ws.eachRow((r, i) => {
    if (i <= head.row) return;
    const o = { row: i } as Row;
    for (const k of Object.keys(HEADERS) as Key[]) o[k] = head.cols.has(k) ? cellText(r.getCell(head.cols.get(k)!).value).trim() : "";
    const data = o.username || o.secret || o.phone || o.email;
    if (!o.platform && !data) return; // صف فاصل أو فارغ
    if (!o.company) { notes.push({ row: i, msg: "لا يوجد اسم شركة — تُرك الصف" }); return; }
    if (!o.platform) { notes.push({ row: i, msg: "لا توجد منصة — تُرك الصف" }); return; }
    if (!data) { notes.push({ row: i, msg: `«${o.platform}» بلا بيانات دخول — تُرك الصف` }); return; }
    rows.push(o);
  });
  if (!rows.length) return { error: "لا توجد بطاقات في الورقة" };
  if (rows.length > MAX_ROWS) return { error: `الورقة فيها أكثر من ${MAX_ROWS} صف. يرجى تقسيمها` };

  // مطابقة اسم الشركة: الشركات ثم العملاء، تطابق تام ثم جزئي إن كان وحيداً
  const [companies, clients] = await Promise.all([
    db.company.findMany({ where: { client: { archivedAt: null } }, select: { id: true, name: true, clientId: true, client: { select: { name: true } } } }),
    db.client.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const match = (name: string): Pick<VaultGroup, "clientId" | "clientName" | "companyId" | "how"> => {
    const k = nameKey(name);
    const co = companies.filter((c) => nameKey(c.name) === k);
    if (co.length === 1) return { clientId: co[0].clientId, clientName: co[0].client.name, companyId: co[0].id, how: "company" };
    const cl = clients.filter((c) => nameKey(c.name) === k);
    if (cl.length === 1) return { clientId: cl[0].id, clientName: cl[0].name, companyId: null, how: "client" };
    if (k.length >= 3) {
      const pc = companies.filter((c) => { const n = nameKey(c.name); return n.length >= 3 && (n.includes(k) || k.includes(n)); });
      if (pc.length === 1) return { clientId: pc[0].clientId, clientName: pc[0].client.name, companyId: pc[0].id, how: "partial" };
      const pl = clients.filter((c) => { const n = nameKey(c.name); return n.length >= 3 && (n.includes(k) || k.includes(n)); });
      if (!pc.length && pl.length === 1) return { clientId: pl[0].id, clientName: pl[0].name, companyId: null, how: "partial" };
    }
    return { clientId: null, clientName: null, companyId: null, how: null };
  };

  const groups = new Map<string, VaultGroup>();
  for (const r of rows) {
    const key = nameKey(r.company) || norm(r.company);
    if (!groups.has(key)) groups.set(key, { key, fileName: r.company, rows: [], cards: 0, dup: 0, platforms: [], ...match(r.company) });
    const g = groups.get(key)!;
    g.rows.push(r.row);
    if (!g.platforms.includes(r.platform)) g.platforms.push(r.platform);
  }
  // اختيار يدوي من المعاينة يغلب المطابقة التلقائية («skip» = لا تستورد)
  const byId = new Map(clients.map((c) => [c.id, c.name]));
  for (const g of groups.values()) {
    const m = fd.get(`map:${g.key}`);
    if (typeof m !== "string" || m === "") continue;
    if (m === "skip") Object.assign(g, { clientId: null, clientName: null, companyId: null, how: null });
    else if (m !== g.clientId && byId.has(m)) Object.assign(g, { clientId: m, clientName: byId.get(m)!, companyId: null, how: "manual" });
  }

  // البطاقة المكررة (نفس العميل والمنصة واسم المستخدم أو الجوال) — في الملف أو محفوظة مسبقاً — تُتخطى
  const targetIds = [...new Set([...groups.values()].map((g) => g.clientId).filter((x): x is string => !!x))];
  const existing = await db.clientCredential.findMany({ where: { clientId: { in: targetIds } }, select: { clientId: true, platform: true, label: true, usernameEnc: true, secretEnc: true, phoneEnc: true } });
  // توحيد للمقارنة: الأرقام العربية والمسافات وحالة الأحرف
  const flat = (v: string | null) => norm(v ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\s+/g, "");
  // المنصة الفعلية: «أخرى» باسم معروف (مثل «مكتب العمل») = المنصة نفسها
  const plat = (platform: string, label: string | null) => {
    const k = lookOf(platform, label).key;
    return k === "OTHER" ? `OTHER:${flat(label)}` : k;
  };
  // هوية البطاقة: اسم المستخدم، وإلا الجوال، وإلا كلمة المرور
  const sig = (clientId: string, platform: string, label: string | null, username: string | null, phone: string | null, secret: string | null) => {
    const id = flat(username) ? `u:${flat(username)}` : flat(phone) ? `p:${flat(phone).replace(/^(\+?966|0)/, "")}` : `s:${secret ?? ""}`;
    return `${clientId}|${plat(platform, label)}|${id}`;
  };
  const seen = new Set(existing.map((e) => sig(e.clientId, e.platform, e.label,
    e.usernameEnc ? readValue(e.usernameEnc) : null, e.phoneEnc ? readValue(e.phoneEnc) : null, e.secretEnc ? readValue(e.secretEnc) : null)));

  const toCreate: Parameters<typeof db.clientCredential.create>[0]["data"][] = [];
  for (const r of rows) {
    const g = groups.get(nameKey(r.company) || norm(r.company))!;
    if (!g.clientId) continue;
    const { platform, label } = platformOf(r.platform);
    // الإيميل: اسم مستخدم إن كانت خانته فارغة، وإلا يُضاف للملاحظة
    const username = r.username || r.email || null;
    const hint = [r.note, r.username && r.email ? `البريد: ${r.email}` : ""].filter(Boolean).join(" · ").slice(0, 200) || null;
    const phone = r.phone.replace(/[^\d+]/g, "") || null;
    const s = sig(g.clientId, platform, label, username, phone, r.secret || null);
    if (seen.has(s)) { g.dup++; continue; }
    seen.add(s);
    g.cards++;
    toCreate.push({
      clientId: g.clientId, companyId: g.companyId, platform, label, hint, createdById: user.id,
      usernameEnc: username ? toStore(username.slice(0, 120)) : null,
      secretEnc: r.secret ? toStore(r.secret.slice(0, 200)) : null,
      phoneEnc: phone ? toStore(phone.slice(0, 20)) : null,
    });
  }

  const list = [...groups.values()];
  const report: VaultReport = {
    mode, sheets, sheet: ws.name, rows: rows.length, groups: list, notes, created: 0,
    dupTotal: list.reduce((n, g) => n + g.dup, 0), clients,
  };
  if (mode === "check") return { report };
  if (!toCreate.length) return { error: "لا توجد بطاقات جديدة للاستيراد", report: { ...report, mode: "check" } };

  await db.$transaction(toCreate.map((data) => db.clientCredential.create({ data, select: { id: true } })));
  await audit({ action: "IMPORT", userId: user.id, userName: user.name, model: "ClientCredential", note: `استيراد بطاقات العملاء — عدد البطاقات: ${toCreate.length}، عدد العملاء: ${new Set(toCreate.map((d) => d.clientId)).size}` });
  for (const id of new Set(toCreate.map((d) => d.clientId as string))) revalidatePath(`/clients/directory/${id}`);
  revalidatePath("/clients/companies/[id]", "page");
  return { report: { ...report, created: toCreate.length } };
}
