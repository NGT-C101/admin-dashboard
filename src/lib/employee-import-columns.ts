// أعمدة ملف استيراد الموظفين (الترتيب مش مهم، المهم اسم العمود). نفس العناوين في النموذج المُنزَّل من المنصة.
import { findColumn, type ImportColumn, type ImportGroups } from "@/lib/import-columns";

export const EMPLOYEE_IMPORT_COLUMNS = [
  // البيانات الشخصية
  { key: "fullName", header: "الاسم الكامل", required: true, aliases: ["اسم الموظف"], group: "personal", width: 28, hint: "الاسم الكامل كما في الهوية أو الإقامة (إلزامي)", example: "فهد سعد المطيري" },
  { key: "fullNameEn", header: "الاسم بالإنجليزية", group: "personal", width: 26, hint: "الاسم كما في الجواز", example: "Fahad Saad Almutairi" },
  { key: "gender", header: "الجنس", group: "personal", width: 9, list: "genders", hint: "ذكر أو أنثى", example: "ذكر" },
  { key: "birthDate", header: "تاريخ الميلاد", group: "personal", width: 14, date: true, hint: "ميلادي، مثال: 1990-05-20", example: "1990-05-20" },
  { key: "maritalStatus", header: "الحالة الاجتماعية", group: "personal", width: 14, list: "marital", hint: "اختر من القائمة", example: "متزوج" },
  { key: "nationality", header: "الجنسية", group: "personal", width: 13, list: "nationalities", hint: "اختر من القائمة أو اكتب الجنسية", example: "سعودي" },
  // الهوية
  { key: "nationalId", header: "رقم الهوية / الإقامة", aliases: ["رقم الهوية", "رقم الإقامة"], group: "identity", width: 16, text: true, length: 10, hint: "10 أرقام تبدأ بـ 1 أو 2", example: "1000000002" },
  { key: "idExpiry", header: "انتهاء الهوية / الإقامة", aliases: ["انتهاء الهوية", "انتهاء الإقامة"], group: "identity", width: 16, date: true, hint: "ميلادي، مثال: 2027-08-01", example: "2027-08-01" },
  { key: "passportNumber", header: "رقم الجواز", group: "identity", width: 14, text: true, hint: "رقم جواز السفر", example: "A0000001" },
  { key: "passportExpiry", header: "انتهاء الجواز", group: "identity", width: 14, date: true, hint: "ميلادي، مثال: 2029-01-10", example: "2029-01-10" },
  // التواصل
  { key: "phone", header: "الجوال", aliases: ["رقم الجوال"], group: "contact", width: 14, text: true, length: [10, 13], hint: "مثال: 0551234567", example: "0500000002" },
  { key: "personalEmail", header: "البريد الشخصي", aliases: ["البريد الإلكتروني", "البريد"], group: "contact", width: 24, hint: "مثال: name@example.com", example: "employee@example.com" },
  { key: "city", header: "المدينة", group: "contact", width: 13, list: "cities", hint: "مدينة السكن", example: "الرياض" },
  { key: "address", header: "العنوان", group: "contact", width: 24, hint: "عنوان السكن", example: "حي النرجس" },
  { key: "emergencyName", header: "اسم جهة الطوارئ", group: "contact", width: 20, hint: "شخص يُتصل به عند الطوارئ", example: "سعد المطيري" },
  { key: "emergencyRelation", header: "صلة القرابة", group: "contact", width: 12, hint: "مثال: أخ، زوجة", example: "أخ" },
  { key: "emergencyPhone", header: "جوال الطوارئ", group: "contact", width: 14, text: true, length: [10, 13], hint: "مثال: 0551234567", example: "0500000003" },
  // الوظيفة
  { key: "jobTitle", header: "المسمى الوظيفي", required: true, group: "job", width: 22, hint: "إلزامي، مثال: محاسب", example: "أخصائي معاملات حكومية" },
  { key: "orgDepartment", header: "الإدارة", group: "job", width: 18, list: "departments", hint: "اختر من القائمة", example: "المعاملات الحكومية" },
  { key: "manager", header: "المدير المباشر", group: "job", width: 22, list: "managers", hint: "اسم موظف مسجّل في المنصة أو موجود في هذا الملف", example: "اسم المدير" },
  { key: "employmentType", header: "نوع التوظيف", group: "job", width: 12, list: "employmentTypes", hint: "الافتراضي: دوام كامل", example: "دوام كامل" },
  { key: "hireDate", header: "تاريخ الالتحاق", required: true, aliases: ["تاريخ التعيين", "تاريخ المباشرة"], group: "job", width: 14, date: true, hint: "إلزامي، ميلادي، مثال: 2024-01-15", example: "2024-01-15" },
  { key: "probationEnd", header: "نهاية فترة التجربة", group: "job", width: 15, date: true, hint: "ميلادي", example: "2024-04-14" },
  { key: "contractEnd", header: "نهاية العقد", group: "job", width: 13, date: true, hint: "ميلادي (اتركه فارغاً للعقد غير محدد المدة)", example: "2026-01-14" },
  { key: "workLocation", header: "مقر العمل", group: "job", width: 16, hint: "مثال: المكتب الرئيسي", example: "المكتب الرئيسي" },
  { key: "attendanceCode", header: "رقم البصمة", aliases: ["رقم الموظف في جهاز البصمة"], group: "job", width: 11, text: true, hint: "رقم الموظف في جهاز البصمة (إن وُجد)", example: "15" },
  // الراتب (يُحفظ فقط لمن لديه صلاحية إدارة الموظفين)
  { key: "basicSalary", header: "الراتب الأساسي", group: "salary", width: 13, money: true, hint: "بالريال، أرقام فقط", example: "6000" },
  { key: "housingAllowance", header: "بدل السكن", group: "salary", width: 11, money: true, hint: "بالريال", example: "1500" },
  { key: "transportAllowance", header: "بدل النقل", group: "salary", width: 11, money: true, hint: "بالريال", example: "600" },
  { key: "otherAllowances", header: "بدلات أخرى", group: "salary", width: 11, money: true, hint: "بالريال", example: "0" },
  { key: "bankName", header: "البنك", group: "salary", width: 16, list: "banks", hint: "اختر من القائمة أو اكتب اسم البنك", example: "مصرف الراجحي" },
  { key: "iban", header: "الآيبان", aliases: ["رقم الآيبان", "IBAN"], group: "salary", width: 28, text: true, length: [24, 29], hint: "يبدأ بـ SA ويتكون من 24 خانة", example: "SA0000000000000000000000" },
  { key: "gosiRegistered", header: "مسجّل في التأمينات", aliases: ["مسجل في التأمينات"], group: "salary", width: 13, list: "yesNo", hint: "نعم أو لا", example: "نعم" },
  { key: "leaveCarryover", header: "رصيد إجازة مرحّل", aliases: ["رصيد إجازة مرحل"], group: "salary", width: 13, int: true, hint: "عدد أيام الإجازة السنوية المرحّلة", example: "5" },
  { key: "notes", header: "ملاحظات", group: "salary", width: 24, hint: "أي ملاحظة", example: "" },
] as const satisfies readonly ImportColumn[];

export type EmployeeImportKey = (typeof EMPLOYEE_IMPORT_COLUMNS)[number]["key"];
export const SALARY_KEYS: readonly EmployeeImportKey[] = ["basicSalary", "housingAllowance", "transportAllowance", "otherAllowances", "bankName", "iban", "gosiRegistered", "leaveCarryover"];
export const employeeColumnOfHeader = (header: string) => findColumn(EMPLOYEE_IMPORT_COLUMNS, header);

export const EMPLOYEE_IMPORT_GROUPS: ImportGroups = {
  personal: { label: "البيانات الشخصية", argb: "FF7D0000" },
  identity: { label: "الهوية والجواز", argb: "FF1F4B49" },
  contact: { label: "التواصل والطوارئ", argb: "FF245955" },
  job: { label: "الوظيفة", argb: "FF1B2E5C" },
  salary: { label: "الراتب والبنك", argb: "FF8F6620" },
};

export const SAUDI_BANKS = [
  "مصرف الراجحي", "البنك الأهلي السعودي", "بنك الرياض", "مصرف الإنماء", "بنك البلاد", "بنك الجزيرة",
  "البنك السعودي الفرنسي", "البنك السعودي البريطاني (ساب)", "البنك العربي الوطني", "البنك السعودي للاستثمار", "بنك الخليج الدولي",
];

export type EmployeeImportReport = {
  mode: "check" | "commit";
  rows: number;
  newEmployees: number;
  skipped: number;
  errors: { row: number; msg: string }[];
  notes: { row: number; msg: string }[];
};
