// بحث عربي مرن: «احمد» يجد «أحمد»، «مؤسسه» تجد «مؤسسة»، «مصطفي» يجد «مصطفى»، والتشكيل والتطويل لا يؤثران
import "server-only";
import { db } from "./db";

// كل حرف في FROM يقابله حرف في TO بالترتيب؛ الحروف الزائدة في FROM (التطويل والتشكيل) تُحذف
const FROM = "أإآٱىةؤئ٠١٢٣٤٥٦٧٨٩ـًٌٍَُِّْٰ";
const TO = "اااايهوي0123456789";

// نفس التطبيع في JavaScript (للأرقام الهندية في الاستعلام وغيرها)
export function arNormalize(s: string) {
  let out = "";
  for (const ch of s.toLowerCase()) {
    const i = FROM.indexOf(ch);
    if (i === -1) out += ch;
    else if (i < TO.length) out += TO[i];
  }
  return out;
}

// الأرقام الهندية → لاتينية فقط (لأرقام الهوية والجوال والسجل)
export const latinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

const hasArabic = (s: string) => /[؀-ۿ]/.test(s);

// الحقول النصية التي يُطبَّق عليها البحث المرن لكل جدول (أسماء ثابتة — لا تأتي من المستخدم)
const COLUMNS = {
  Client: ["name", "city"],
  Company: ["name", "city", "activity"],
  Employee: ["fullName", "jobTitle", "orgDepartment"],
  Transaction: ["title"],
  Quote: ["title"],
  Letter: ["subject", "party"],
  Asset: ["name", "brand", "location"],
  PurchaseRequest: ["title"],
  PurchaseItem: ["description"],
  Supplier: ["name", "category"],
  Contract: ["title"],
  Document: ["title", "fileName"],
  User: ["name"],
  Announcement: ["title", "body"],
  TrainingCourse: ["title", "provider"],
  EmployeeCertificate: ["name", "issuer"],
  PrOrg: ["name", "city"],
  PrEvent: ["title", "location"],
  PrCampaign: ["name"],
  PrContent: ["title", "body"],
  PrMention: ["title", "outlet"],
  CompanyWorker: ["name", "occupation", "nationality"],
  ClientRepresentative: ["name"],
  Deal: ["title"],
} as const;
export type ArTable = keyof typeof COLUMNS;

const norm = (expr: string) => `translate(lower(${expr}), $1::text, $2::text)`;

// معرّفات السجلات التي يطابق أحد حقولها النصية الاستعلام بعد التطبيع (حد أقصى 500)
export async function arIds(table: ArTable, raw: string, limit = 500): Promise<string[]> {
  const q = raw.trim();
  if (!q || !hasArabic(q)) return [];
  const like = q.replace(/[\\%_]/g, (c) => `\\${c}`);
  const cols = COLUMNS[table].map((c) => `${norm(`coalesce("${c}", '')`)} LIKE '%' || ${norm("$3::text")} || '%'`).join(" OR ");
  const sql = `SELECT id FROM "${table}" WHERE ${cols} LIMIT ${Math.min(Math.max(1, limit | 0), 2000)}`;
  try {
    const rows = await db.$queryRawUnsafe<{ id: string }[]>(sql, FROM, TO, like);
    return rows.map((r) => r.id);
  } catch (e) {
    console.error("arIds failed", e);
    return [];
  }
}

// شرط Prisma جاهز: { id: { in: [...] } } — أو null إذا لم يكن في الاستعلام حروف عربية / لا نتائج
export async function arMatch(table: ArTable, q: string) {
  const ids = await arIds(table, q);
  return ids.length ? { id: { in: ids } } : null;
}

export type ArHits = Partial<Record<ArTable, string[]>>;

// يبحث في عدة جداول مرة واحدة (فارغ إن لم يكن في الاستعلام حروف عربية)
export async function arLookup(q: string | null | undefined, tables: ArTable[]): Promise<ArHits> {
  if (!q || !hasArabic(q)) return {};
  const found = await Promise.all(tables.map((t) => arIds(t, q)));
  return Object.fromEntries(tables.map((t, k) => [t, found[k]] as const).filter(([, v]) => v.length > 0));
}

// [{ key: { in: ids } }] أو [] — لتُنشر داخل OR. مثال: ...arIn(hits, "Client", "clientId")
export function arIn<K extends string = "id">(hits: ArHits, table: ArTable, key?: K): Record<K, { in: string[] }>[] {
  const ids = hits[table];
  return ids?.length ? [{ [key ?? "id"]: { in: ids } } as Record<K, { in: string[] }>] : [];
}
