// سجل التدقيق: من أضاف أو عدّل أو حذف ماذا ومتى (أسماء الحقول فقط — لا تُحفظ القيم)
import "server-only";
import { headers } from "next/headers";
import { baseDb } from "./db";

// جداول لا تُسجَّل: السجل نفسه، الإشعارات، سجل التذكيرات
const SKIP = new Set(["AuditLog", "Notification", "ReminderLog", "AnnouncementRead", "TxAiLog", "UserSession", "ChatMessage", "ChatMember"]); // المحادثة: رسائل الفريق وحالة القراءة لا تُنسخ لسجل التدقيق // UserSession: يُسجَّل الدخول والإنهاء صراحةً // TxAiLog: سجل استخدام فوزي نفسه سجل
// تحديثات تقنية لا معنى لتسجيلها (تُسجَّل محاولات الدخول من صفحة الدخول مباشرة)
const NOISE = new Set(["updatedAt", "failedLogins", "lockedUntil", "lastLoginAt", "sessionVersion", "totpLastStep"]);
const SENSITIVE = new Set(["passwordHash", "totpSecret", "recoveryCodes"]);

export const ACTION_LABELS: Record<string, string> = {
  CREATE: "إضافة",
  UPDATE: "تعديل",
  SAVE: "حفظ",
  DELETE: "حذف",
  LOGIN: "تسجيل دخول",
  LOGIN_FAILED: "محاولة دخول فاشلة",
  LOCKED: "قفل الحساب مؤقتاً",
  LOGOUT: "تسجيل خروج",
  UNLOCK: "فك قفل الحساب",
  REVOKE: "إنهاء الجلسات",
  NEW_DEVICE: "دخول من جهاز جديد",
  "2FA_ON": "تفعيل التحقق بخطوتين",
  "2FA_OFF": "إيقاف التحقق بخطوتين",
  "2FA_CODES": "رموز احتياطية جديدة",
  "2FA_RESET": "إعادة ضبط التحقق بخطوتين",
  EXPORT: "تصدير Excel",
  PRINT: "طباعة / PDF",
};
export const ACTION_STYLES: Record<string, string> = {
  CREATE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  UPDATE: "bg-sky-50 text-sky-700 ring-sky-200",
  SAVE: "bg-sky-50 text-sky-700 ring-sky-200",
  DELETE: "bg-red-50 text-red-700 ring-red-200",
  LOGIN: "bg-neutral-100 text-neutral-700 ring-neutral-200",
  LOGOUT: "bg-neutral-100 text-neutral-700 ring-neutral-200",
  LOGIN_FAILED: "bg-amber-50 text-amber-800 ring-amber-200",
  LOCKED: "bg-red-50 text-red-700 ring-red-200",
  UNLOCK: "bg-violet-50 text-violet-700 ring-violet-200",
  REVOKE: "bg-violet-50 text-violet-700 ring-violet-200",
  NEW_DEVICE: "bg-amber-50 text-amber-800 ring-amber-200",
  EXPORT: "bg-teal-50 text-teal-800 ring-teal-200",
  PRINT: "bg-teal-50 text-teal-800 ring-teal-200",
  "2FA_ON": "bg-emerald-50 text-emerald-700 ring-emerald-200",
  "2FA_OFF": "bg-red-50 text-red-700 ring-red-200",
  "2FA_CODES": "bg-violet-50 text-violet-700 ring-violet-200",
  "2FA_RESET": "bg-red-50 text-red-700 ring-red-200",
};

export const MODEL_LABELS: Record<string, string> = {
  User: "حساب مستخدم", UserSession: "جلسة جهاز", Permission: "صلاحية", AppMeta: "إعدادات",
  Client: "عميل", Company: "شركة", Contract: "عقد", Interaction: "تواصل مع عميل", Document: "مستند",
  ServiceType: "خدمة", GovEntity: "جهة حكومية", Stage: "مرحلة",
  Transaction: "معاملة", TransactionEvent: "تحديث معاملة", TxAcceptance: "استلام معاملة", ExtensionRequest: "طلب تأجيل",
  TxParticipant: "مشاركة معاملة", TxRating: "تقييم معاملة", TxExternal: "إسناد خارجي",
  Quote: "عرض سعر", QuoteItem: "بند عرض سعر", Delivery: "تسليم مخرجات",
  Employee: "موظف", Position: "منصب", LeaveRequest: "إجازة / إذن", Holiday: "عطلة رسمية", Attendance: "حضور",
  AttendanceCorrection: "تصحيح حضور", AttendanceMission: "مهمة عمل", OvertimeRequest: "عمل إضافي", AttendanceImport: "استيراد حضور",
  PayrollRun: "مسير رواتب", Payslip: "قسيمة راتب", PerformanceReview: "تقييم أداء", JobOpening: "وظيفة شاغرة", Candidate: "مرشح للتوظيف", Interview: "مقابلة توظيف", CandidateNote: "ملاحظة على مرشح", ReviewCycle: "دورة تقييم", SelfAssessment: "تقييم ذاتي", PeerFeedback: "رأي زميل", DevAction: "بند خطة تطوير", HrRequest: "طلب موارد بشرية", EmployeeTask: "مهمة تهيئة / إنهاء خدمة", LifecycleTemplate: "قالب تهيئة / إنهاء خدمة", ProbationReview: "قرار فترة التجربة", Shift: "وردية", ShiftAssignment: "جدول الورديات", ShiftSwap: "طلب تبديل وردية", Vehicle: "سيارة", VehicleLog: "سجل وقود / صيانة سيارة", VehicleTrip: "مشوار سيارة", VehicleIncident: "مخالفة / حادث سيارة", OrgItem: "ترخيص / اشتراك للشركة", OrgItemRenewal: "تجديد ترخيص / اشتراك", Room: "قاعة", RoomBooking: "حجز قاعة", SupplyItem: "صنف مستلزمات", SupplyMove: "حركة مخزون مستلزمات", SupplyRequest: "طلب مستلزمات", SupplyRequestLine: "بند طلب مستلزمات", Risk: "خطر في سجل المخاطر", RiskAction: "إجراء معالجة خطر", RiskReview: "مراجعة خطر", RevenueForecastSnapshot: "لقطة توقع الإيرادات", Task: "مهمة", KbArticle: "مقال في قاعدة المعرفة", KbCategory: "تصنيف قاعدة المعرفة", KbRevision: "نسخة مقال", KbFeedback: "تقييم مقال", ServiceBundle: "باقة خدمات", ServiceBundleItem: "خدمة في باقة",
  Letter: "خطاب", LetterEvent: "حركة خطاب", LetterTemplate: "قالب خطاب",
  AssetCategory: "تصنيف أصول", Asset: "أصل", Custody: "عهدة",
  Announcement: "إعلان", AnnouncementFile: "مرفق إعلان",
  ContractTemplate: "صيغة عقد",
  GoalPlan: "خطة أهداف شهرية", Goal: "هدف",
  Signature: "توقيع إلكتروني", TrainingCourse: "دورة تدريبية", TrainingEnrollment: "تسجيل في دورة", EmployeeCertificate: "شهادة موظف",
  Survey: "استبيان رضا", PrOrg: "جهة خارجية", PrContact: "مسؤول لدى جهة", PrAgreement: "اتفاقية شراكة", PrActivity: "تواصل مع جهة",
  PrEvent: "فعالية", PrEventTask: "مهمة فعالية", PrEventGuest: "ضيف فعالية", PrEventMember: "فريق فعالية", PrCampaign: "حملة", PrContent: "مادة محتوى", PrMention: "تغطية إعلامية", PrFile: "مرفق علاقات عامة",
  CompanyWorker: "عامل لدى شركة عميل", CompanyCompliance: "التزام نظامي لشركة", Deal: "صفقة", DealStageLog: "مرحلة صفقة", OpportunityDismissal: "إخفاء فرصة بيع", ClientRepresentative: "مفوّض عن عميل", CompanyBranch: "فرع شركة",
  Violation: "مخالفة", ViolationType: "بند في لائحة الجزاءات", ViolationDeduction: "خصم جزاء",
  SalaryAdvance: "سلفة على الراتب", AdvanceRepayment: "سداد سلفة",
  Supplier: "مورد", PurchaseRequest: "طلب شراء", PurchaseItem: "بند شراء", SupplierQuote: "عرض مورد", PurchaseEvent: "حركة طلب شراء",
};

// رابط السجل في المنصة (إن وُجدت له صفحة)
const LINKS: Record<string, string> = {
  Client: "/clients/directory/", Company: "/clients/companies/", Transaction: "/requests/all/", Quote: "/requests/quotes/",
  Employee: "/employees/profiles/", Letter: "/admin-affairs/correspondence/", Asset: "/admin-affairs/assets/",
  PurchaseRequest: "/admin-affairs/procurement/", User: "/settings/users/", SalaryAdvance: "/employees/advances/", Announcement: "/announcements/", Violation: "/employees/discipline/",
  TrainingCourse: "/employees/training/", EmployeeCertificate: "/employees/training/certs/",
  Survey: "/pr/surveys/", PrOrg: "/pr/partnerships/", PrEvent: "/pr/events/", PrCampaign: "/pr/campaigns/", PrContent: "/pr/campaigns/content/", PrMention: "/pr/media?id=", Deal: "/clients/pipeline/",
};
export const recordHref = (model: string | null, id: string | null) => (model && id && LINKS[model] ? LINKS[model] + id : null);

const ACTION_OF: Record<string, string> = {
  create: "CREATE", createMany: "CREATE", createManyAndReturn: "CREATE",
  update: "UPDATE", updateMany: "UPDATE", updateManyAndReturn: "UPDATE",
  upsert: "SAVE", delete: "DELETE", deleteMany: "DELETE",
};

async function requestInfo() {
  let userId: string | null = null, userName: string | null = null, ip: string | null = null;
  try {
    const h = await headers();
    ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 64) || null;
  } catch { /* خارج طلب (مهمة مجدولة) */ }
  try {
    // من الكوكي مباشرة (بدون فحص إصدار الجلسة) حتى تُنسب العملية لصاحبها حتى لو أنهى جلساته للتو
    const { cookies } = await import("next/headers");
    const { SESSION_COOKIE, decryptSession } = await import("./session");
    const s = await decryptSession((await cookies()).get(SESSION_COOKIE)?.value);
    if (s) {
      const u = await baseDb.user.findUnique({ where: { id: s.userId }, select: { id: true, name: true } });
      if (u) { userId = u.id; userName = u.name; }
    }
  } catch { /* خارج طلب أو لا يوجد مستخدم */ }
  return { userId, userName, ip };
}
export const clientIp = async () => (await requestInfo()).ip;

type Args = { data?: unknown; where?: Record<string, unknown>; create?: unknown; update?: unknown };

function fieldNames(data: unknown): string[] {
  const one = Array.isArray(data) ? data[0] : data;
  if (!one || typeof one !== "object") return [];
  return Object.keys(one).filter((k) => !NOISE.has(k)).map((k) => (k === "passwordHash" ? "كلمة المرور" : SENSITIVE.has(k) ? "التحقق بخطوتين" : k)).slice(0, 40);
}

// يُستدعى من امتداد Prisma في db.ts بعد نجاح كل عملية كتابة
export async function auditWrite(model: string | undefined, operation: string, rawArgs: unknown, result: unknown) {
  if (!model || SKIP.has(model)) return;
  const args = (rawArgs ?? {}) as Args;
  const action = ACTION_OF[operation] ?? operation.toUpperCase();
  const fields = fieldNames(args.data ?? args.update ?? args.create);
  // تحديثات تقنية بحتة (مثل عدّاد محاولات الدخول) لا تُسجَّل
  if (action === "UPDATE" && args.data && typeof args.data === "object" && fields.length === 0) return;
  const info = await requestInfo();
  // عمليات النظام (البذرة عند التشغيل، المهام اليومية) لا تُسجَّل إلا إن كانت حذفاً
  if (!info.userId && action !== "DELETE") return;

  const r = result as { id?: unknown; count?: unknown } | unknown[] | null;
  const whereId = typeof args.where?.id === "string" ? (args.where.id as string) : null;
  const recordId = !Array.isArray(r) && typeof r?.id === "string" ? r.id : whereId;
  const count = Array.isArray(r) ? r.length : typeof (r as { count?: unknown })?.count === "number" ? ((r as { count: number }).count) : null;
  if (count === 0) return;

  await baseDb.auditLog.create({
    data: { action, model, recordId, fields, count: operation.endsWith("Many") || operation.endsWith("AndReturn") ? count : null, ...info },
  });
}

// تسجيل حدث صريح (الدخول، الخروج، قفل الحساب…)
export async function audit(e: { action: string; userId?: string | null; userName?: string | null; model?: string; recordId?: string; note?: string }) {
  try {
    const info = await requestInfo();
    await baseDb.auditLog.create({
      data: {
        action: e.action, model: e.model ?? null, recordId: e.recordId ?? null, note: e.note?.slice(0, 300) ?? null, fields: [],
        userId: e.userId !== undefined ? e.userId : info.userId,
        userName: e.userName !== undefined ? e.userName : info.userName,
        ip: info.ip,
      },
    });
  } catch (err) {
    console.error("audit failed", err);
  }
}
