// أعمدة ملف استيراد العملاء (الترتيب مش مهم، المهم اسم العمود)
// القالب المُنزَّل من المنصة ونموذج «تسجيل العملاء الشهريين» يستخدمان نفس العناوين.
// aliases: عناوين القالب القديم، حتى تبقى الملفات القديمة قابلة للاستيراد.


// تعريف عمود في نماذج الاستيراد (العملاء والموظفين). group: لون العنوان، و"extra" = يُقبل في الاستيراد ولا يظهر في النموذج
export type ImportColumn = {
  key: string;
  header: string;
  required?: boolean;
  aliases?: readonly string[];
  group: string;
  width: number;
  text?: boolean; // خانة نصية حتى لا يضيع الصفر في البداية
  date?: boolean;
  int?: boolean;
  money?: boolean;
  length?: number | readonly [number, number]; // طول الرقم المطلوب (تنبيه في Excel)
  list?: string; // اسم قائمة الاختيار في ورقة «القوائم»
  hint: string; // رسالة الإرشاد عند الوقوف على الخانة
  example: string; // مثال وهمي في ورقة التعليمات
};

export const IMPORT_COLUMNS = [
  { key: "name", header: "اسم العميل", required: true, group: "client", width: 28, hint: "الاسم الكامل كما في الهوية أو الإقامة (إلزامي)", example: "عبدالله محمد العتيبي" },
  { key: "nationalId", header: "رقم الهوية", aliases: ["رقم الهوية / الإقامة", "رقم الإقامة"], group: "client", width: 16, text: true, length: 10, hint: "رقم الهوية الوطنية أو رقم الإقامة: 10 أرقام", example: "1000000001" },
  { key: "nationality", header: "الجنسية", group: "client", width: 14, list: "nationalities", hint: "اختر من القائمة أو اكتب الجنسية", example: "سعودي" },
  { key: "phone", header: "الجوال", aliases: ["رقم الجوال"], group: "client", width: 15, text: true, length: [10, 13], hint: "رقم الجوال، مثال: 0551234567", example: "0500000001" },
  { key: "email", header: "البريد", aliases: ["البريد الإلكتروني"], group: "client", width: 26, hint: "البريد الإلكتروني، مثال: name@example.com", example: "client@example.com" },
  { key: "city", header: "المدينة", aliases: ["مدينة إقامة العميل"], group: "client", width: 14, list: "cities", hint: "مدينة إقامة العميل", example: "الرياض" },
  { key: "manager", header: "الموظف المسؤول عن العميل", group: "client", width: 22, list: "users", hint: "اختر الموظف من القائمة (اسمه كما هو مسجّل في المنصة)", example: "اسم الموظف" },
  { key: "source", header: "مصدر العميل (جاء عن طريق)", aliases: ["مصدر العميل"], group: "client", width: 24, list: "sources", hint: "اختر من القائمة، أو اكتب اسم الشخص أو العميل الذي أحاله", example: "توصية من عميل" },
  { key: "companyName", header: "اسم الشركة", group: "company", width: 28, hint: "الاسم التجاري كما في السجل", example: "مؤسسة المثال للتجارة" },
  { key: "crNumber", header: "السجل التجاري", group: "company", width: 15, text: true, length: 10, hint: "رقم السجل التجاري: 10 أرقام", example: "1010000001" },
  { key: "crExpiry", header: "انتهاء السجل", aliases: ["تاريخ انتهاء السجل"], group: "company", width: 15, date: true, hint: "تاريخ انتهاء السجل (ميلادي)، مثال: 2027-03-15", example: "2027-03-15" },
  { key: "legalForm", header: "نوع الكيان", aliases: ["الكيان القانوني"], group: "company", width: 24, list: "legalForms", hint: "اختر من القائمة", example: "مؤسسة فردية" },
  { key: "companyCity", header: "مدينة تسجيل الشركة", group: "company", width: 16, list: "cities", hint: "المدينة المسجلة فيها الشركة", example: "الرياض" },
  { key: "activity", header: "النشاط", aliases: ["النشاط الممارس"], group: "company", width: 26, hint: "النشاط الممارس في الشركة", example: "تجارة الجملة" },
  { key: "vatNumber", header: "الرقم الضريبي", group: "company", width: 18, text: true, length: 15, hint: "15 رقماً يبدأ وينتهي بالرقم 3", example: "300000000000003" },
  { key: "nationalAddress", header: "العنوان الوطني المختصر", group: "address", width: 16, text: true, length: 8, hint: "4 أحرف إنجليزية و4 أرقام، مثال: RRRD2929", example: "RRRD2929" },
  { key: "streetName", header: "اسم الشارع", group: "address", width: 20, hint: "اسم الشارع", example: "طريق الملك فهد" },
  { key: "buildingNumber", header: "رقم المبنى", group: "address", width: 11, text: true, length: 4, hint: "4 أرقام", example: "1234" },
  { key: "district", header: "الحي", group: "address", width: 16, hint: "اسم الحي", example: "العليا" },
  { key: "postalCode", header: "الرمز البريدي", group: "address", width: 12, text: true, length: 5, hint: "5 أرقام", example: "12211" },
  { key: "molFileNumber", header: "رقم ملف مكتب العمل", group: "labor", width: 18, text: true, hint: "رقم المنشأة في وزارة الموارد البشرية، مثال: 7-1234567", example: "7-1234567" },
  { key: "gosiNumber", header: "رقم الاشتراك في التأمينات", group: "labor", width: 20, text: true, hint: "رقم اشتراك المنشأة في التأمينات الاجتماعية", example: "500000001" },
  { key: "saudiCount", header: "عدد السعوديين", group: "labor", width: 12, int: true, hint: "عدد الموظفين السعوديين", example: "3" },
  { key: "nonSaudiCount", header: "عدد غير السعوديين", group: "labor", width: 14, int: true, hint: "عدد الموظفين غير السعوديين", example: "12" },
  // أعمدة اختيارية إضافية (ليست في النموذج الأساسي، ويقبلها الاستيراد إن وُجدت)
  { key: "unifiedNumber", header: "الرقم الموحد", group: "extra", width: 15, text: true, length: 10, hint: "الرقم الموحد للمنشأة: 10 أرقام يبدأ بالرقم 7", example: "7000000001" },
  { key: "status", header: "الحالة", group: "extra", width: 12, list: "statuses", hint: "نشط أو محتمل أو متوقف (الافتراضي: نشط)", example: "نشط" },
  { key: "tags", header: "التصنيفات", group: "extra", width: 22, hint: "افصل بينها بفاصلة، مثال: عميل شهري، قطاع مقاولات", example: "عميل شهري" },
  { key: "notes", header: "ملاحظات", group: "extra", width: 26, hint: "أي ملاحظة عن العميل", example: "" },
] as const satisfies readonly ImportColumn[];

export type ImportKey = (typeof IMPORT_COLUMNS)[number]["key"];

// الأعمدة التي يظهر بها النموذج (الإضافية تُقبل في الاستيراد لكنها لا تُضاف للقالب)
export const TEMPLATE_COLUMNS = IMPORT_COLUMNS.filter((c) => c.group !== "extra");

// مطابقة عنوان العمود: بدون النجمة والمسافات الزائدة
const norm = (s: string) => s.replace(/[*]/g, "").replace(/\s+/g, " ").trim();
export function findColumn<C extends ImportColumn>(cols: readonly C[], header: string): C | undefined {
  const h = norm(header);
  return cols.find((c) => norm(c.header) === h || (c.aliases ?? []).some((a) => norm(a) === h));
}
export const columnOfHeader = (header: string) => findColumn(IMPORT_COLUMNS, header);

// مقارنة الأسماء: بدون فروق المسافات والهمزات والتاء المربوطة والألف المقصورة
export const nameKey = (s: string) => s.trim().replace(/\s+/g, " ").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
// الجوال المكتوب كرقم في Excel يفقد الصفر: 551234567 ← 0551234567
export const fixPhone = (p: string) => { const v = p.replace(/[\s-]/g, ""); return /^5\d{8}$/.test(v) ? "0" + v : v; };

export type ImportGroups = Record<string, { label: string; argb: string }>;
export const IMPORT_GROUPS: ImportGroups = {
  client: { label: "بيانات العميل", argb: "FF7D0000" },
  company: { label: "بيانات الشركة", argb: "FF1F4B49" },
  address: { label: "العنوان الوطني التفصيلي", argb: "FF245955" },
  labor: { label: "مكتب العمل والتأمينات", argb: "FF8F6620" },
};

export const IMPORT_NATIONALITIES = ["سعودي", "مصري", "يمني", "سوداني", "سوري", "أردني", "فلسطيني", "لبناني", "عراقي", "هندي", "باكستاني", "بنغلاديشي", "فلبيني", "إندونيسي", "نيبالي", "سريلانكي", "إثيوبي", "تركي", "مغربي", "تونسي", "جزائري", "أخرى"];
export const IMPORT_CITIES = ["الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام", "الخبر", "الظهران", "الأحساء", "القطيف", "الجبيل", "بريدة", "عنيزة", "حائل", "تبوك", "أبها", "خميس مشيط", "جازان", "نجران", "الطائف", "الباحة", "سكاكا", "عرعر", "ينبع", "الخرج", "حفر الباطن"];

export type ImportReport = {
  mode: "check" | "commit";
  rows: number;
  newClients: number;
  existingClients: number;
  newCompanies: number;
  errors: { row: number; msg: string }[];
  notes: { row: number; msg: string }[];
};

/** تاريخ من خانة Excel بأي صيغة شائعة: yyyy-mm-dd أو dd-mm-yyyy (بـ - أو / أو .)، رقم تسلسلي من Excel، أرقام عربية. يعيد null إن لم يُفهم */
export function parseDay(v: string): Date | null {
  const t = v.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  if (!t) return null;
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  let y: number, mo: number, d: number;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) { d = +m[1]; mo = +m[2]; y = +m[3]; if (mo > 12 && d <= 12) [d, mo] = [mo, d]; }
  else if (/^\d{5}$/.test(t)) { const x = new Date(Date.UTC(1899, 11, 30) + +t * 86400000); return isNaN(x.getTime()) ? null : x; }
  else return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const x = new Date(Date.UTC(y, mo - 1, d));
  return isNaN(x.getTime()) ? null : x;
}
