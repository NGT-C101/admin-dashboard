// لغة بوابة العميل (عربي / English) للعملاء المستثمرين الأجانب
// الاختيار يُحفظ في كوكي مسارها /portal فقط، فلا تتأثر بقية صفحات المنصة أو الروابط العامة.
// البيانات المُدخلة (أسماء المنشآت، عناوين المعاملات، أسماء المراحل والخدمات، الرسائل) تظهر كما كُتبت.
import "server-only";
import { cookies } from "next/headers";
import type { BookingKind, BookingStatus, DocType, IntakeStatus, InvoiceKind } from "@prisma/client";

export type Lang = "ar" | "en";
export const LANG_COOKIE = "ngt_portal_lang";

export async function portalLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return v === "en" ? "en" : "ar";
}

const TZ = "Asia/Riyadh";
const EN = {
  money: new Intl.NumberFormat("en-US", { style: "currency", currency: "SAR", currencyDisplay: "code", maximumFractionDigits: 2 }),
  date: new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "short", day: "numeric", timeZone: TZ }),
  dateTime: new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: TZ }),
  day: new Intl.DateTimeFormat("en-GB", { weekday: "long", month: "long", day: "numeric", timeZone: TZ }),
  time: new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: TZ }),
  month: new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }),
};
const AR = {
  money: new Intl.NumberFormat("ar-SA-u-nu-latn-ca-gregory", { style: "currency", currency: "SAR", maximumFractionDigits: 2 }),
  date: new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { year: "numeric", month: "short", day: "numeric", timeZone: TZ }),
  dateTime: new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ }),
  day: new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { weekday: "long", month: "long", day: "numeric", timeZone: TZ }),
  time: new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { hour: "numeric", minute: "2-digit", timeZone: TZ }),
  month: new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { month: "long", year: "numeric", timeZone: "UTC" }),
};
type Num = number | string | { toString(): string } | null | undefined;

function fmt(lang: Lang) {
  const F = lang === "en" ? EN : AR;
  return {
    sar: (v: Num) => (v === null || v === undefined || v === "" ? "—" : F.money.format(Number(v.toString()))),
    date: (d?: Date | null) => (d ? F.date.format(d) : "—"),
    dateTime: (d: Date) => F.dateTime.format(d),
    day: (d: Date) => F.day.format(d), // يوم الأسبوع والتاريخ
    time: (d: Date) => F.time.format(d),
    month: (key: string) => F.month.format(new Date(`${key}-01T00:00:00Z`)), // YYYY-MM
  };
}

const DOCS_EN: Record<DocType, string> = {
  CR: "Commercial Registration", NATIONAL_ID: "ID / Iqama", BALADY_LICENSE: "Balady (Municipal) License", NATIONAL_ADDRESS: "National Address",
  ZAKAT_CERT: "Zakat Certificate", VAT_CERT: "VAT Certificate", OTHER_LICENSE: "Other License", CONTRACT: "Signed Contract", PASSPORT: "Passport",
  WORK_CONTRACT: "Employment Contract", QUALIFICATION: "Qualification / Certificate", OTHER: "Other Document", CERTIFICATE: "Certificate",
  LETTER: "Letter", PAYMENT_RECEIPT: "Payment Receipt",
};
// عناوين بنود محفظة التراخيص (حسب المفتاح)
const LICENSES_EN: Record<string, string> = {
  CR: "Commercial Registration", MUNICIPAL: "Municipal License", CIVIL_DEFENSE: "Civil Defense License", ZAKAT: "Zakat Certificate",
  GOSI: "GOSI Certificate", SAUDIZATION: "Saudization Certificate", CHAMBER: "Chamber of Commerce Membership", NATIONAL_ADDRESS: "National Address",
  VAT: "VAT Certificate", WAGE_PROTECTION: "Wage Protection Compliance",
};
const dayWord = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "يوم" : n === 2 ? "يومان" : n <= 10 ? "أيام" : "يوماً"}`;

const ar = {
  dir: "rtl" as "rtl" | "ltr",
  lang: "ar" as Lang,
  sending: "جارٍ الإرسال…",
  portal: "بوابة العميل",
  switchTo: "English",
  footer: "هذه البوابة خاصة بمنشأتكم، يرجى عدم مشاركة رابطها مع غير المختصين",
  badLink: "الرابط غير صالح أو أُوقف. يسعدنا تواصلكم معنا مباشرة.",
  nav: { home: "الرئيسية", transactions: "المعاملات", invoices: "الفواتير والمستحقات", licenses: "التراخيص والوثائق", request: "اطلب خدمة", booking: "حجز موعد", report: "التقرير الشهري", messages: "تواصل معنا", agreements: "العروض والعقود", referrals: "رشّح لنا", aria: "أقسام البوابة" },
  titles: { transactions: "المعاملات", invoices: "الفواتير والمستحقات", licenses: "التراخيص والوثائق", request: "اطلب خدمة", messages: "تواصل معنا", tx: "تفاصيل المعاملة", booking: "حجز موعد", report: "التقرير الشهري", agreements: "العروض والعقود", referrals: "رشّح لنا" },
  app: {
    installTitle: "ثبّتوا البوابة كتطبيق على الجوال", installIos: ["اضغطوا زر المشاركة", "في سفاري، ثم «إضافة إلى الشاشة الرئيسية»."], installAndroid: "فتح أسرع بأيقونة على الشاشة الرئيسية، مع إشعارات بالتحديثات.",
    install: "تثبيت", close: "إغلاق", share: "مشاركة", enable: "فعّلوا الإشعارات على هذا الجهاز", enabling: "جارٍ التفعيل…", on: "الإشعارات مفعّلة على هذا الجهاز", off: "إيقاف",
    iosHint: "لتصلكم الإشعارات على آيفون: ثبّتوا البوابة على الشاشة الرئيسية وافتحوها من الأيقونة.", denied: "الإشعارات محظورة لهذا الموقع؛ يمكن السماح بها من إعدادات المتصفح أو الجهاز.",
    enabled: "فُعّلت الإشعارات. سيصلكم تنبيه عند تحديث معاملاتكم أو صدور فاتورة أو رد فريقنا.", failed: "تعذّر تفعيل الإشعارات على هذا الجهاز. يرجى المحاولة مرة أخرى.", disabled: "أُوقفت الإشعارات على هذا الجهاز.",
  },
  home: {
    welcome: "مرحباً بكم", greet: { morning: "صباح الخير", day: "طاب يومكم", evening: "مساء الخير" }, manager: "مسؤول حسابكم:", kOpen: "معاملات جارية", kDue: "المستحق عليكم", kLic: "تراخيص تحتاج تجديداً", none: "لا يوجد",
    todo: "يحتاج منكم", allGood: "لا يوجد ما يحتاج تصرفاً منكم الآن — شكراً لكم.", news: "آخر المستجدات", noNews: "لا توجد مستجدات بعد.",
    approval: (t: string) => `موافقتكم مطلوبة: ${t}`, sign: (t: string) => `بانتظار اعتمادكم: ${t}`, waiting: (t: string) => `معاملة متوقفة بانتظاركم: ${t}`, docs: (t: string) => `مستندات مطلوبة لمعاملة ${t}`,
    overdue: (v: string) => `مستحقات متأخرة ${v}`, overdueSub: "يمكنكم إرسال صورة التحويل من صفحة الفواتير",
    expired: "انتهى", expires: "ينتهي",
    proofs: (n: number, v: string) => `${n === 1 ? "إثبات تحويل" : `${n} إثباتات تحويل`} بمبلغ ${v} قيد المراجعة`, proofsSub: "سنسجّلها على حسابكم بعد مطابقتها مع البنك",
    replies: (n: number) => `لديكم ${n === 1 ? "رد جديد" : n === 2 ? "ردان جديدان" : `${n} ردود جديدة`} من فريقنا`,
  },
  tx: {
    tabs: { open: "الجارية", done: "المكتملة", cancelled: "الملغاة" }, allCompanies: "كل المنشآت", last12: "تظهر معاملات آخر 12 شهراً.", empty: "لا توجد معاملات هنا.",
    done: "مكتملة", cancelled: "ملغاة", ready: "جاهزة للتسليم", needApproval: "بانتظار موافقتكم", waiting: "متوقفة بانتظاركم", needDocs: "مستندات مطلوبة",
    started: "بدأت", startedOn: "بدأت في", expected: "الموعد المتوقع", estimate: "الإنجاز المتوقع تقريباً", soon: "نعمل على إنجازها في أقرب وقت", updated: "آخر تحديث", back: "→ كل المعاملات",
    current: "الحالة الحالية", lateNote: "نعمل على إنجازها في أقرب وقت، وسنوافيكم بالمستجدات.", doneStep: "مكتملة",
    approvals: "طلبات الموافقة", decide: "إرسال القرار", agree: "أوافق", disagree: "لا أوافق", deciderName: "الاسم الكامل لمتخذ القرار", decisionNote: "ملاحظات (مطلوبة عند عدم الموافقة)",
    consent: "أُقر بأنني مخوّل باتخاذ هذا القرار نيابةً عن المنشأة، وأن موافقتي الإلكترونية هذه مُلزِمة وتُسجَّل بتاريخها ووقتها.",
    approved: "وافق عليها", rejected: "لم يوافق عليها", pending: "بانتظار القرار", on: "في",
    sendDoc: "إرسال مستند لفريقنا", waitingFor: "المعاملة متوقفة بانتظاركم", missing: "مستندات مطلوبة لم تصلنا بعد:", docType: "نوع المستند", file: "الملف", note: "ملاحظة (اختياري)",
    fileHint: "PDF أو صورة، حتى 10 ميجابايت.", sendDocBtn: "إرسال المستند", delivery: "التسليم", delivered: (to: string, at: string) => `سُلّمت المخرجات إلى ${to} في ${at}`,
    noNews: "لا توجد مستجدات بعد، وسنوافيكم بها هنا.",
    stWorking: "نعمل عليها", stWaiting: "بانتظاركم", stReady: "جاهزة", stDone: "مكتملة",
    stWorkingSub: "فريقنا يعمل على معاملتكم ولا يلزمكم شيء الآن.", stWaitingSub: "نحتاج منكم إجراءً لنكمل — التفاصيل بالأسفل.", stReadySub: "معاملتكم جاهزة للتسليم.",
    whenTitle: "متى تنتهي معاملتك؟", whenDays: (n: number) => n <= 0 ? "اليوم" : n === 1 ? "خلال يوم واحد" : n === 2 ? "خلال يومين" : n <= 10 ? `خلال ${n} أيام تقريباً` : `خلال ${n} يوماً تقريباً`, whenLeft: (n: number) => n === 0 ? "في المرحلة الأخيرة" : n === 1 ? "بقيت مرحلة واحدة" : n === 2 ? "بقيت مرحلتان" : `بقيت ${n} مراحل`, whenPaused: "الموعد متوقف حتى استلام ما ينقص من جهتكم", whenNote: "الموعد تقديري وقد يتغير حسب الجهة الحكومية — سنبلغكم بأي تغيير.",
    progress: "نسبة الإنجاز", stepsDone: (d: number, n: number) => `أُنجزت ${d} من ${n} خطوات`, enteredOn: "منذ", timeline: "سجل المعاملة",
    evStart: "بدء المعاملة", evStage: (s: string) => `انتقلت إلى مرحلة «${s}»`, evApproved: (x: string) => `تمت الموافقة على «${x}»`, evRejected: (x: string) => `لم تتم الموافقة على «${x}»`,
  },
  inv: {
    title: "الفواتير والمستحقات", asOf: "كشف مختصر بتاريخ", totalDue: "إجمالي المستحق عليكم", overdue: "المتأخر عن موعده", none: "لا يوجد",
    open: "الفواتير المستحقة", total: "الإجمالي", lateInst: "أقساط متأخرة", nextInst: (v: string, d: string) => `القسط القادم ${v} في ${d}`, wasDue: "استحقت", dueOn: "تستحق", view: "عرض / تنزيل",
    fees: "رسوم حكومية سددناها عنكم", feesNote: "(خارج الفواتير، بلا ضريبة)", sadad: "سداد", allPaid: "لا توجد مستحقات قائمة — شكراً لكم.",
    bank: "للسداد بالتحويل البنكي", bankNote: "يُرجى ذكر رقم الفاتورة في وصف التحويل، ثم إرسال صورة الحوالة من النموذج أدناه.",
    proof: "إرسال إثبات تحويل", proofBtn: "إرسال الإثبات", amount: "المبلغ المحوَّل (ر.س) *", paidOn: "تاريخ التحويل *", forInv: "عن الفاتورة (اختياري)", general: "المستحقات عموماً (الأقدم أولاً)",
    payer: "اسم المحوِّل", payerPh: "كما يظهر في البنك", ref: "رقم العملية / المرجع", proofFile: "صورة الحوالة أو الإيصال (PDF أو صورة) *", note: "ملاحظة",
    prevProofs: "إثباتاتكم السابقة", history: "فواتير وإشعارات آخر 12 شهراً", paid: "مسددة",
    proofState: { PENDING: "قيد المراجعة", ACCEPTED: "تم التسجيل", REJECTED: "لم يُعتمد" },
    proofOnInv: (v: string) => `أرسلتم إثبات تحويل بمبلغ ${v} — قيد المراجعة`, proofGeneral: (v: string) => `إثباتات تحويل قيد المراجعة بمبلغ ${v} — ستُسجَّل على المستحقات بعد مطابقتها.`,
    payNow: "ادفع الآن", payNote: "ادفع إلكترونياً بأمان عبر بوابة دفع معتمدة: مدى، فيزا، ماستركارد، Apple Pay. لا نطّلع على بيانات بطاقتكم.",
    payErr: "تعذّر فتح صفحة الدفع حالياً. يُرجى المحاولة بعد قليل أو السداد بالتحويل البنكي.",
    payTitle: "نتيجة الدفع", payBack: "العودة إلى الفواتير",
    payState: {
      PAID: "تم استلام دفعتكم بنجاح وسُجّلت على الفاتورة. شكراً لكم.",
      INITIATED: "لم يتأكد الدفع بعد. إن أتممتم الدفع فسيُسجَّل تلقائياً خلال دقائق.",
      FAILED: "لم تكتمل عملية الدفع ولم يُخصم أي مبلغ. يمكنكم المحاولة مرة أخرى.",
      EXPIRED: "انتهت صلاحية رابط الدفع. يمكنكم البدء من جديد من صفحة الفواتير.",
      REVIEW: "عملية الدفع قيد المراجعة لدى فريقنا، وسنتواصل معكم قريباً. لا حاجة لإعادة الدفع.",
    },
  },
  lic: {
    title: "التراخيص والوثائق", intro: "حالة السجلات والتراخيص والشهادات النظامية لمنشآتكم كما هي مسجلة لدينا. نتابع مواعيد تجديدها ونتواصل معكم قبل انتهائها.",
    noCos: "لا توجد منشآت مسجلة بعد.", valid: "سارية", soon: "تنتهي قريباً", expired: "منتهية", noData: "لم تُسجَّل بيانات تراخيص لهذه المنشأة بعد.",
    state: { ok: "ساري", soon: "ينتهي قريباً", expired: "منتهٍ", missing: "غير مسجّل", na: "لا ينطبق" },
    expiresOn: "ينتهي", expiredSince: (n: number) => `منتهٍ منذ ${dayWord(n)}`, left: (n: number) => `متبقٍ ${dayWord(n)}`,
    upload: "إرسال وثيقة مجدّدة", uploadIntro: "جدّدتم ترخيصاً أو سجلاً بأنفسكم؟ أرسلوا الوثيقة الجديدة هنا، وسيراجعها فريقنا ويحدّث بيانات منشأتكم.", uploadBtn: "إرسال الوثيقة",
    company: "المنشأة *", choose: "اختر", docType: "نوع الوثيقة *", newExpiry: "تاريخ الانتهاء الجديد", note: "ملاحظة", file: "الملف (PDF أو صورة، حتى 10 ميجابايت) *",
    view: "عرض", download: "تحميل", received: "استلمنا الوثيقة — قيد المراجعة", receivedOn: (d: string) => `أرسلتموها في ${d}، وسيحدّث فريقنا البيانات بعد مراجعتها.`,
    uploadRenewed: "رفع الوثيقة المجدّدة", askRenew: "اطلبوا منا التجديد", pendingH: "وثائق استلمناها وقيد المراجعة",
    renewDetails: (doc: string, co: string) => `نرجو تجديد ${doc} لمنشأة ${co}.`,
  },
  req: {
    title: "اطلب خدمة", intro: "اطلبوا أي خدمة جديدة وأرفقوا ما لديكم من مستندات، وسيراجع فريقنا الطلب ويبدأ العمل عليه، وتظهر المعاملة في تبويب «المعاملات».",
    send: "إرسال الطلب", company: "المنشأة", noCompany: "— غير محددة —", service: "الخدمة المطلوبة *", other: "أخرى (اكتبها أدناه)", general: "خدمات عامة", otherPh: "الخدمة إن لم تجدوها في القائمة", otherAria: "خدمة أخرى",
    details: "تفاصيل الطلب *", detailsPh: "ما المطلوب تحديداً؟ وهل هناك موعد يهمكم؟", contact: "اسم مقدّم الطلب *", phone: "رقم الجوال للتواصل", files: (n: number) => `المستندات (حتى ${n} ملفات)`,
    filesHint: "PDF أو صور، بإجمالي 10 ميجابايت.", prev: "طلباتكم السابقة", follow: "تابع المعاملة ←",
    needDocs: "المستندات المطلوبة عادةً لهذه الخدمة — أرفقوا ما لديكم منها:",
    status: { NEW: "جديد — قيد المراجعة", CONVERTED: "قُبل وبدأ العمل عليه", REJECTED: "اعتذار" } as Record<IntakeStatus, string>,
  },
  msg: {
    title: "تواصل معنا", intro: (who: string | null) => (who ? `أرسلوا استفساركم أو طلبكم وسيرد عليكم مسؤول حسابكم ${who} هنا.` : "أرسلوا استفساركم أو طلبكم وسيرد عليكم فريقنا هنا."),
    urgent: "للأمور العاجلة:", list: "الرسائل", you: "أنتم", team: "فريقنا", new: "رسالة جديدة", send: "إرسال", sender: "اسم المرسل *", body: "الرسالة *", noPasswords: "لا ترسلوا كلمات مرور أو بيانات دخول عبر الرسائل.",
  },
  book: {
    title: "حجز موعد", intro: "احجزوا موعداً مع فريقنا: زيارة لمكتبنا أو اجتماع مرئي أو مكالمة هاتفية. يؤكد فريقنا الموعد ويظهر هنا، ويصلكم إشعار إن فعّلتموه.",
    newH: "طلب موعد جديد", kind: "نوع الموعد *", kinds: { OFFICE: "زيارة مكتبنا", VIDEO: "اجتماع مرئي", CALL: "مكالمة هاتفية" } as Record<BookingKind, string>,
    slot: "الموعد *", pick: "اختاروا اليوم والوقت", full: "محجوز", none: "لا توجد مواعيد متاحة حالياً — يسعدنا تواصلكم عبر «تواصل معنا».",
    topic: "موضوع الموعد *", topicPh: "ما الذي تودون مناقشته؟", contact: "اسم الحاضر *", phone: "رقم الجوال للتواصل", send: "طلب الموعد",
    duration: (n: number) => `مدة الموعد نحو ${n} دقيقة، والأوقات بتوقيت السعودية.`, limit: (n: number) => `يمكن أن يكون لديكم ${n === 2 ? "موعدان قائمان" : `${n} مواعيد قائمة`} كحد أقصى.`,
    mine: "مواعيدكم", upcoming: "القادمة", past: "السابقة", noMine: "لا توجد مواعيد بعد.", note: "من فريقنا:", with: "مع",
    cancel: "إلغاء الموعد", cancelQ: "إلغاء هذا الموعد؟",
    status: { REQUESTED: "بانتظار تأكيد فريقنا", CONFIRMED: "مؤكد", DECLINED: "تعذّر الموعد", CANCELLED: "ملغى", DONE: "تم" } as Record<BookingStatus, string>,
    homeNext: (d: string) => `موعدكم القادم: ${d}`,
  },
  rep: {
    title: "التقرير الشهري", intro: "ملخص ما أنجزناه لمنشآتكم خلال الشهر، ويمكن طباعته أو حفظه PDF.", month: "الشهر", show: "عرض", print: "طباعة / حفظ PDF",
    kOpened: "معاملات بدأت", kDone: "معاملات اكتملت", kOpen: "جارية حالياً", kWaiting: "بانتظار إجراء منكم",
    done: "المعاملات المكتملة خلال الشهر", opened: "المعاملات التي بدأت خلال الشهر", noneTx: "لا يوجد.",
    finance: "الملخص المالي للشهر", issued: "فواتير صدرت", paid: "مدفوعات استُلمت", balance: "الرصيد المستحق حالياً",
    lic: "تراخيص تنتهي خلال 60 يوماً", noLic: "لا توجد تراخيص قريبة الانتهاء.", expired: "منتهٍ",
    cols: { no: "الرقم", title: "المعاملة", company: "المنشأة", date: "التاريخ", doc: "الترخيص", expiry: "ينتهي في" },
    generated: (d: string) => `أُعدّ هذا التقرير في ${d}`, forClient: "تقرير شهري لعميلنا", partial: "الشهر الحالي لم يكتمل بعد — الأرقام حتى اليوم.",
    homeLink: "تقريركم الشهري",
  },
  agr: {
    title: "العروض والعقود", intro: "راجعوا عروض الأسعار والعقود المرسلة إليكم، واعتمدوها أو وقّعوها إلكترونياً من هنا.",
    pending: "بانتظار قراركم", history: "السابقة", none: "لا توجد عروض أو عقود بانتظاركم الآن.", noHistory: "لا يوجد بعد.",
    quote: "عرض سعر", contract: "عقد", validUntil: "صالح حتى", expired: "انتهت صلاحيته", open: "مراجعة واعتماد", view: "عرض",
    st: { ACCEPTED: "اعتمدتموه", REJECTED: "اعتذرتم عنه", SIGNED: "وقّعتموه", EXPIRED: "انتهت صلاحيته", CANCELLED: "أُلغي" },
    back: "← العروض والعقود", item: "البند", qty: "الكمية", price: "السعر", lineTotal: "الإجمالي",
    subtotal: "المجموع قبل الضريبة", vat: (r: string) => `ضريبة القيمة المضافة ${r}%`, total: "الإجمالي شاملاً الضريبة",
    govFees: "رسوم حكومية متوقعة (تُدفع للجهة، خارج العرض)", terms: "طريقة الدفع", notes: "ملاحظات وشروط",
    period: "مدة العقد", from: "من", to: "إلى", open_: "مفتوح", value: "القيمة", monthly: "شهرياً",
    decide: "قراركم", accept: "أعتمد العرض", decline: "أعتذر عن العرض", signC: "أوقّع العقد", declineC: "لديّ ملاحظات / لا أوقّع",
    name: "الاسم الكامل للمفوَّض *", role: "الصفة (مثال: المدير العام)", draw: "ارسموا توقيعكم في المربع *", clear: "مسح",
    drawHint: "بالإصبع على الجوال أو بالفأرة على الكمبيوتر.", reason: "سبب الاعتذار أو ملاحظاتكم *", note: "ملاحظة (اختياري)",
    consent: "أُقر بأنني مخوّل بالتوقيع نيابةً عن المنشأة، وأن اعتمادي الإلكتروني هذا مُلزِم ويُسجَّل بتاريخه ووقته وعنوان الاتصال وبصمة نص المستند.",
    submit: "إرسال", signedBy: (n: string, d: string) => `اعتُمد إلكترونياً بواسطة ${n} في ${d}`, declinedBy: (n: string, d: string) => `اعتذر ${n} في ${d}`,
    ref: "رمز التحقق", print: "طباعة / حفظ PDF",
  },
  refer: {
    title: "رشّح لنا", how: "كيف يعمل البرنامج؟",
    steps: ["أرسلوا لنا بيانات من ترشحونه من أصحاب المنشآت.", "يتواصل معه فريقنا ويعرض عليه خدماتنا.", "عند تعاقده وسداد مستحقاته تُضاف مكافأتكم وتظهر هنا."],
    reward: (v: string) => `المكافأة: ${v}`, rewardMin: (v: string) => `بعد أن تبلغ مدفوعات المنشأة المرشَّحة ${v}`, pct: (p: string, cap: string | null) => `${p}% من مدفوعات المنشأة المرشَّحة${cap ? ` (بحد أقصى ${cap})` : ""}`,
    form: "ترشيح جديد", name: "اسم الشخص *", company: "اسم المنشأة", phone: "رقم الجوال", note: "ملاحظة (مثال: يحتاج تأسيس شركة)", consent: "أُقر بأن المرشَّح موافق على تواصلكم معه.", send: "إرسال الترشيح",
    mine: "ترشيحاتكم", none: "لم ترسلوا ترشيحات بعد.", rewards: "مكافآتكم", noRewards: "لا توجد مكافآت بعد.", total: "إجمالي المكافآت المصروفة",
    lead: { NEW: "قيد المراجعة", CONTACTED: "تم التواصل", CONVERTED: "بدأ التعامل معنا", DECLINED: "لم يتم" },
    rw: { PENDING: "قيد الاعتماد", APPROVED: "معتمدة — بانتظار الصرف", PAID: "صُرفت", CANCELLED: "ملغاة" },
    forClient: (n: string) => `عن ترشيح ${n}`, off: "برنامج الترشيح متوقف حالياً.",
  },
  docs: null as Record<DocType, string> | null, // null = التسميات العربية الأصلية
  licTitle: (key: string, title: string) => { void key; return title; },
  invKind: null as Record<InvoiceKind, string> | null,
};

type Dict = typeof ar;

const en: Dict = {
  dir: "ltr",
  lang: "en",
  sending: "Sending…",
  portal: "Client Portal",
  switchTo: "العربية",
  footer: "This portal is private to your company. Please do not share its link with unauthorized persons.",
  badLink: "This link is invalid or has been deactivated. Please contact us directly.",
  nav: { home: "Home", transactions: "Transactions", invoices: "Invoices & Dues", licenses: "Licenses & Documents", request: "Request a Service", booking: "Book a Meeting", report: "Monthly Report", messages: "Contact Us", agreements: "Quotes & Contracts", referrals: "Refer a Friend", aria: "Portal sections" },
  titles: { transactions: "Transactions", invoices: "Invoices & Dues", licenses: "Licenses & Documents", request: "Request a Service", messages: "Contact Us", tx: "Transaction Details", booking: "Book a Meeting", report: "Monthly Report", agreements: "Quotes & Contracts", referrals: "Refer a Friend" },
  app: {
    installTitle: "Install the portal as an app on your phone", installIos: ["Tap the Share button", "in Safari, then “Add to Home Screen”."], installAndroid: "Faster access from your home screen, with update notifications.",
    install: "Install", close: "Close", share: "Share", enable: "Enable notifications on this device", enabling: "Enabling…", on: "Notifications are on for this device", off: "Turn off",
    iosHint: "To receive notifications on iPhone, add the portal to your Home Screen and open it from the icon.", denied: "Notifications are blocked for this site; you can allow them from your browser or device settings.",
    enabled: "Notifications enabled. You will be notified when a transaction is updated, an invoice is issued, or our team replies.", failed: "Could not enable notifications on this device. Please try again.", disabled: "Notifications turned off on this device.",
  },
  home: {
    welcome: "Welcome", greet: { morning: "Good morning", day: "Good afternoon", evening: "Good evening" }, manager: "Your account manager:", kOpen: "Open transactions", kDue: "Amount due", kLic: "Licenses needing renewal", none: "None",
    todo: "Action needed from you", allGood: "Nothing needs your action right now — thank you.", news: "Latest updates", noNews: "No updates yet.",
    approval: (t: string) => `Your approval is required: ${t}`, sign: (t: string) => `Awaiting your sign-off: ${t}`, waiting: (t: string) => `Transaction on hold awaiting you: ${t}`, docs: (t: string) => `Documents required for: ${t}`,
    overdue: (v: string) => `Overdue amount ${v}`, overdueSub: "You can send your transfer receipt from the Invoices page",
    expired: "Expired", expires: "Expires",
    proofs: (n: number, v: string) => `${n === 1 ? "Proof of transfer" : `${n} proofs of transfer`} for ${v} under review`, proofsSub: "We will record it on your account once matched with the bank",
    replies: (n: number) => (n === 1 ? "You have a new reply from our team" : `You have ${n} new replies from our team`),
  },
  tx: {
    tabs: { open: "Open", done: "Completed", cancelled: "Cancelled" }, allCompanies: "All companies", last12: "Showing the last 12 months.", empty: "No transactions here.",
    done: "Completed", cancelled: "Cancelled", ready: "Ready for delivery", needApproval: "Awaiting your approval", waiting: "On hold awaiting you", needDocs: "Documents needed",
    started: "Started", startedOn: "Started on", expected: "Expected by", estimate: "Estimated completion", soon: "We are working to complete it as soon as possible", updated: "Last updated", back: "← All transactions",
    current: "Current status", lateNote: "We are working to complete it as soon as possible and will keep you updated.", doneStep: "Completed",
    approvals: "Approval requests", decide: "Submit decision", agree: "I approve", disagree: "I do not approve", deciderName: "Full name of the decision maker", decisionNote: "Notes (required if not approving)",
    consent: "I confirm that I am authorized to make this decision on behalf of the company, and that this electronic approval is binding and recorded with its date and time.",
    approved: "Approved by", rejected: "Not approved by", pending: "Awaiting decision", on: "on",
    sendDoc: "Send a document to our team", waitingFor: "This transaction is on hold awaiting you", missing: "Required documents not yet received:", docType: "Document type", file: "File", note: "Note (optional)",
    fileHint: "PDF or image, up to 10 MB.", sendDocBtn: "Send document", delivery: "Delivery", delivered: (to: string, at: string) => `Deliverables handed to ${to} on ${at}`,
    noNews: "No updates yet — we will post them here.",
    stWorking: "In progress", stWaiting: "Awaiting you", stReady: "Ready", stDone: "Completed",
    stWorkingSub: "Our team is working on it — nothing is needed from you right now.", stWaitingSub: "We need an action from you to continue — see details below.", stReadySub: "Your transaction is ready for delivery.",
    whenTitle: "When will it be done?", whenDays: (n: number) => n <= 0 ? "Today" : n === 1 ? "Within 1 day" : `Within about ${n} days`, whenLeft: (n: number) => n === 0 ? "In the final stage" : n === 1 ? "1 stage left" : `${n} stages left`, whenPaused: "The timeline is paused until we receive what is missing from you", whenNote: "This is an estimate and may change depending on the government entity — we will let you know of any change.",
    progress: "Progress", stepsDone: (d: number, n: number) => `${d} of ${n} steps completed`, enteredOn: "since", timeline: "Transaction history",
    evStart: "Transaction started", evStage: (s: string) => `Moved to “${s}”`, evApproved: (x: string) => `“${x}” approved`, evRejected: (x: string) => `“${x}” not approved`,
  },
  inv: {
    title: "Invoices & Dues", asOf: "Summary as of", totalDue: "Total amount due", overdue: "Overdue", none: "None",
    open: "Outstanding invoices", total: "Total", lateInst: "Overdue installments", nextInst: (v: string, d: string) => `Next installment ${v} on ${d}`, wasDue: "Was due", dueOn: "Due", view: "View / Download",
    fees: "Government fees we paid on your behalf", feesNote: "(outside invoices, no VAT)", sadad: "SADAD", allPaid: "No outstanding dues — thank you.",
    bank: "Pay by bank transfer", bankNote: "Please mention the invoice number in the transfer description, then send the transfer receipt using the form below.",
    proof: "Send proof of transfer", proofBtn: "Send proof", amount: "Amount transferred (SAR) *", paidOn: "Transfer date *", forInv: "For invoice (optional)", general: "Outstanding dues in general (oldest first)",
    payer: "Payer name", payerPh: "As shown by the bank", ref: "Transaction / reference number", proofFile: "Transfer receipt (PDF or image) *", note: "Note",
    prevProofs: "Your previous submissions", history: "Invoices and notes — last 12 months", paid: "Paid",
    proofState: { PENDING: "Under review", ACCEPTED: "Recorded", REJECTED: "Not accepted" },
    proofOnInv: (v: string) => `You sent a proof of transfer for ${v} — under review`, proofGeneral: (v: string) => `Proofs of transfer under review totalling ${v} — they will be recorded against your dues once matched.`,
    payNow: "Pay now", payNote: "Pay securely online through a licensed payment gateway: mada, Visa, Mastercard, Apple Pay. We never see your card details.",
    payErr: "The payment page could not be opened right now. Please try again shortly or pay by bank transfer.",
    payTitle: "Payment result", payBack: "Back to invoices",
    payState: {
      PAID: "Your payment was received and recorded on the invoice. Thank you.",
      INITIATED: "The payment is not confirmed yet. If you completed it, it will be recorded automatically within minutes.",
      FAILED: "The payment was not completed and no amount was charged. You may try again.",
      EXPIRED: "The payment link has expired. You can start again from the invoices page.",
      REVIEW: "This payment is being reviewed by our team and we will contact you shortly. Please do not pay again.",
    },
  },
  lic: {
    title: "Licenses & Documents", intro: "The status of your companies' registrations, licenses and certificates as recorded with us. We track their renewal dates and contact you before they expire.",
    noCos: "No companies registered yet.", valid: "Valid", soon: "Expiring soon", expired: "Expired", noData: "No license data recorded for this company yet.",
    state: { ok: "Valid", soon: "Expiring soon", expired: "Expired", missing: "Not recorded", na: "Not applicable" },
    expiresOn: "Expires", expiredSince: (n: number) => `expired ${n.toLocaleString("en-US")} day${n === 1 ? "" : "s"} ago`, left: (n: number) => `${n.toLocaleString("en-US")} day${n === 1 ? "" : "s"} left`,
    upload: "Send a renewed document", uploadIntro: "Renewed a license or registration yourselves? Send the new document here and our team will review it and update your company records.", uploadBtn: "Send document",
    company: "Company *", choose: "Select", docType: "Document type *", newExpiry: "New expiry date", note: "Note", file: "File (PDF or image, up to 10 MB) *",
    view: "View", download: "Download", received: "Received — under review", receivedOn: (d: string) => `You sent it on ${d}. Our team will update the records after reviewing it.`,
    uploadRenewed: "Upload the renewed document", askRenew: "Ask us to renew", pendingH: "Documents received and under review",
    renewDetails: (doc: string, co: string) => `Please renew the ${doc} for ${co}.`,
  },
  req: {
    title: "Request a Service", intro: "Request any new service and attach the documents you have. Our team will review the request and start working on it, and the transaction will appear under “Transactions”.",
    send: "Submit request", company: "Company", noCompany: "— Not specified —", service: "Requested service *", other: "Other (describe below)", general: "General services", otherPh: "The service, if not in the list", otherAria: "Other service",
    details: "Request details *", detailsPh: "What exactly do you need? Is there a date that matters to you?", contact: "Requester name *", phone: "Mobile number", files: (n: number) => `Documents (up to ${n} files)`,
    filesHint: "PDF or images, 10 MB in total.", prev: "Your previous requests", follow: "Track the transaction →",
    needDocs: "Documents usually required for this service — attach what you have:",
    status: { NEW: "New — under review", CONVERTED: "Accepted — work started", REJECTED: "Declined" },
  },
  msg: {
    title: "Contact Us", intro: (who: string | null) => (who ? `Send your inquiry or request and your account manager ${who} will reply here.` : "Send your inquiry or request and our team will reply here."),
    urgent: "For urgent matters:", list: "Messages", you: "You", team: "Our team", new: "New message", send: "Send", sender: "Sender name *", body: "Message *", noPasswords: "Do not send passwords or login details in messages.",
  },
  book: {
    title: "Book a Meeting", intro: "Book a meeting with our team: a visit to our office, a video meeting or a phone call. Our team will confirm it here, and you will be notified if notifications are on.",
    newH: "Request a new meeting", kind: "Meeting type *", kinds: { OFFICE: "Visit our office", VIDEO: "Video meeting", CALL: "Phone call" },
    slot: "Date & time *", pick: "Choose a day and time", full: "booked", none: "No slots are available right now — please reach us via “Contact Us”.",
    topic: "Topic *", topicPh: "What would you like to discuss?", contact: "Attendee name *", phone: "Mobile number", send: "Request meeting",
    duration: (n: number) => `Meetings last about ${n} minutes. Times are in Saudi Arabia time (GMT+3).`, limit: (n: number) => `You can have up to ${n} upcoming meetings.`,
    mine: "Your meetings", upcoming: "Upcoming", past: "Past", noMine: "No meetings yet.", note: "From our team:", with: "with",
    cancel: "Cancel meeting", cancelQ: "Cancel this meeting?",
    status: { REQUESTED: "Awaiting our confirmation", CONFIRMED: "Confirmed", DECLINED: "Not available", CANCELLED: "Cancelled", DONE: "Held" },
    homeNext: (d: string) => `Your next meeting: ${d}`,
  },
  rep: {
    title: "Monthly Report", intro: "A summary of what we accomplished for your companies during the month. You can print it or save it as PDF.", month: "Month", show: "Show", print: "Print / Save PDF",
    kOpened: "Transactions started", kDone: "Transactions completed", kOpen: "Currently in progress", kWaiting: "Awaiting your action",
    done: "Completed during the month", opened: "Started during the month", noneTx: "None.",
    finance: "Financial summary for the month", issued: "Invoices issued", paid: "Payments received", balance: "Current balance due",
    lic: "Licenses expiring within 60 days", noLic: "No licenses are close to expiry.", expired: "Expired",
    cols: { no: "No.", title: "Transaction", company: "Company", date: "Date", doc: "License", expiry: "Expires" },
    generated: (d: string) => `Generated on ${d}`, forClient: "Monthly report for", partial: "The current month is not over yet — figures are up to today.",
    homeLink: "Your monthly report",
  },
  agr: {
    title: "Quotes & Contracts", intro: "Review the quotations and contracts sent to you, and accept or sign them electronically here.",
    pending: "Awaiting your decision", history: "Previous", none: "Nothing is awaiting your decision right now.", noHistory: "Nothing yet.",
    quote: "Quotation", contract: "Contract", validUntil: "Valid until", expired: "Expired", open: "Review & sign", view: "View",
    st: { ACCEPTED: "Accepted", REJECTED: "Declined", SIGNED: "Signed", EXPIRED: "Expired", CANCELLED: "Cancelled" },
    back: "← Quotes & Contracts", item: "Item", qty: "Qty", price: "Price", lineTotal: "Total",
    subtotal: "Subtotal (excl. VAT)", vat: (r: string) => `VAT ${r}%`, total: "Total incl. VAT",
    govFees: "Expected government fees (paid to the authority, not included)", terms: "Payment terms", notes: "Notes & terms",
    period: "Contract period", from: "From", to: "to", open_: "Open-ended", value: "Value", monthly: "per month",
    decide: "Your decision", accept: "Accept the quotation", decline: "Decline the quotation", signC: "Sign the contract", declineC: "I have comments / do not sign",
    name: "Full name of the authorized person *", role: "Title (e.g. General Manager)", draw: "Draw your signature in the box *", clear: "Clear",
    drawHint: "Use your finger on a phone or the mouse on a computer.", reason: "Reason or comments *", note: "Note (optional)",
    consent: "I confirm I am authorized to sign on behalf of the company, and that this electronic sign-off is binding and recorded with its date, time, connection address and a fingerprint of the document text.",
    submit: "Submit", signedBy: (n: string, d: string) => `Signed electronically by ${n} on ${d}`, declinedBy: (n: string, d: string) => `Declined by ${n} on ${d}`,
    ref: "Verification code", print: "Print / Save PDF",
  },
  refer: {
    title: "Refer a Friend", how: "How it works",
    steps: ["Send us the details of business owners you recommend.", "Our team contacts them and presents our services.", "Once they sign up and settle their dues, your reward is added and shown here."],
    reward: (v: string) => `Reward: ${v}`, rewardMin: (v: string) => `once the referred company's payments reach ${v}`, pct: (p: string, cap: string | null) => `${p}% of the referred company's payments${cap ? ` (up to ${cap})` : ""}`,
    form: "New referral", name: "Person's name *", company: "Company name", phone: "Mobile number", note: "Note (e.g. needs a company set-up)", consent: "I confirm the person agrees to be contacted by you.", send: "Send referral",
    mine: "Your referrals", none: "You have not sent any referrals yet.", rewards: "Your rewards", noRewards: "No rewards yet.", total: "Total rewards paid",
    lead: { NEW: "Under review", CONTACTED: "Contacted", CONVERTED: "Started working with us", DECLINED: "Did not proceed" },
    rw: { PENDING: "Pending approval", APPROVED: "Approved — awaiting payout", PAID: "Paid", CANCELLED: "Cancelled" },
    forClient: (n: string) => `For referring ${n}`, off: "The referral program is currently paused.",
  },
  docs: DOCS_EN,
  licTitle: (key: string, title: string) => LICENSES_EN[key] ?? title,
  invKind: { INVOICE: "Tax Invoice", CREDIT_NOTE: "Credit Note", DEBIT_NOTE: "Debit Note" },
};

export function portalDict(lang: Lang) {
  return { lang, t: lang === "en" ? en : ar, f: fmt(lang) };
}
export async function portalT() {
  return portalDict(await portalLang());
}

// رسائل الإجراءات (النجاح والخطأ) بالإنجليزية عند اختيارها في البوابة
const MSG_EN: Record<string, string> = {
  "الرابط غير صالح أو أُوقف. يسعدنا تواصلكم معنا مباشرة.": en.badLink,
  "الرابط غير صالح أو أُوقف": "This link is invalid or has been deactivated.",
  "تاريخ الانتهاء غير صحيح": "Invalid expiry date",
  "تعذّر الاستلام حالياً — يرجى التواصل معنا مباشرة": "We could not receive this right now — please contact us directly",
  "تم بلوغ الحد اليومي لرفع الوثائق. يرجى المحاولة غداً أو التواصل معنا.": "Daily document upload limit reached. Please try again tomorrow or contact us.",
  "تم بلوغ الحد اليومي للرسائل. يرجى التواصل معنا هاتفياً.": "Daily message limit reached. Please contact us by phone.",
  "حجم الملف يتجاوز 10 ميجابايت": "The file exceeds 10 MB",
  "يرجى اختيار الملف": "Please choose a file",
  "يرجى اختيار المنشأة": "Please select the company",
  "يرجى كتابة اسم المرسل": "Please enter the sender name",
  "يرجى كتابة الرسالة": "Please write your message",
  "يُقبل ملف PDF أو صورة (JPG / PNG / WEBP) فقط": "Only PDF or image files (JPG / PNG / WEBP) are accepted",
  "تم إرسال رسالتكم، وسيرد عليكم فريقنا هنا في أقرب وقت.": "Your message has been sent. Our team will reply here shortly.",
  "تم استلام الوثيقة، وسيراجعها فريقنا ويحدّث بيانات منشأتكم. شكراً لكم.": "Document received. Our team will review it and update your company records. Thank you.",
  "الطلب غير موجود أو الرابط غير صالح": "Request not found or the link is invalid",
  "المعاملة منتهية ولا تقبل مستندات جديدة. يسعدنا تواصلكم معنا مباشرة.": "This transaction is closed and no longer accepts documents. Please contact us directly.",
  "تم البت في هذا الطلب مسبقاً": "A decision has already been made on this request",
  "تم بلوغ الحد اليومي لرفع المستندات. يرجى المحاولة غداً أو التواصل معنا.": "Daily document upload limit reached. Please try again tomorrow or contact us.",
  "يرجى تأكيد الإقرار بالموافقة": "Please confirm the approval declaration",
  "يرجى توضيح سبب عدم الموافقة ليتواصل معكم فريقنا": "Please explain why you do not approve so our team can follow up",
  "يرجى كتابة الاسم الكامل لمن يتخذ القرار": "Please enter the full name of the decision maker",
  "تم استلام المستند، شكراً لكم. سيراجعه فريقنا ويواصل العمل على معاملتكم.": "Document received, thank you. Our team will review it and continue working on your transaction.",
  "شكراً لكم، تم تسجيل موافقتكم وسيواصل فريقنا العمل.": "Thank you — your approval has been recorded and our team will continue.",
  "تم تسجيل ردكم، وسيتواصل معكم فريقنا قريباً.": "Your response has been recorded; our team will contact you soon.",
  "إجمالي حجم المرفقات يتجاوز 10 ميجابايت": "Total attachment size exceeds 10 MB",
  "المنشأة المختارة غير صحيحة": "Invalid company selected",
  "تعذّر استلام الطلب حالياً. يرجى التواصل معنا مباشرة.": "We could not receive the request right now. Please contact us directly.",
  "تم بلوغ الحد اليومي للطلبات. يرجى المحاولة غداً أو التواصل معنا.": "Daily request limit reached. Please try again tomorrow or contact us.",
  "يرجى اختيار الخدمة المطلوبة أو كتابة وصفها": "Please select the service or describe it",
  "يرجى توضيح تفاصيل الطلب (10 أحرف على الأقل)": "Please describe the request (at least 10 characters)",
  "يرجى كتابة اسم مقدّم الطلب": "Please enter the requester name",
  "الفاتورة غير صحيحة": "Invalid invoice",
  "المبلغ غير منطقي — يرجى التحقق": "The amount looks incorrect — please check",
  "تاريخ التحويل أقدم من 6 أشهر — يرجى التواصل معنا مباشرة": "The transfer date is older than 6 months — please contact us directly",
  "تاريخ التحويل لا يكون في المستقبل": "The transfer date cannot be in the future",
  "تم بلوغ الحد اليومي لإرسال الإثباتات. يرجى المحاولة غداً أو التواصل معنا.": "Daily limit for transfer proofs reached. Please try again tomorrow or contact us.",
  "يرجى إرفاق صورة الحوالة أو إيصال التحويل": "Please attach the transfer receipt",
  "يرجى تحديد تاريخ التحويل": "Please specify the transfer date",
  "يرجى كتابة المبلغ المحوَّل بالأرقام (مثال: 1500)": "Please enter the transferred amount in numbers (e.g. 1500)",
  "تم استلام إثبات التحويل، وسيظهر في حسابكم بعد مراجعته من فريق الحسابات. شكراً لكم.": "Transfer proof received. It will appear in your account after review by our accounts team. Thank you.",
};
Object.assign(MSG_EN, {
  "المستند غير موجود أو لم يعد متاحاً": "This document is not available",
  "تم البت في هذا المستند مسبقاً": "A decision has already been recorded for this document",
  "انتهت صلاحية العرض — يرجى التواصل معنا لتحديثه": "This quotation has expired — please contact us to update it",
  "يرجى كتابة الاسم الكامل للمفوَّض": "Please enter the full name of the authorized person",
  "يرجى رسم التوقيع في المربع": "Please draw your signature in the box",
  "يرجى تأكيد الإقرار": "Please confirm the declaration",
  "يرجى توضيح سبب الاعتذار أو ملاحظاتكم": "Please state the reason or your comments",
  "شكراً لكم، تم اعتماد العرض وسيبدأ فريقنا الإجراءات.": "Thank you. The quotation is accepted and our team will start.",
  "شكراً لكم، تم توقيع العقد وحُفظت نسخته الموقّعة.": "Thank you. The contract is signed and the signed copy is saved.",
  "تم تسجيل ردكم، وسيتواصل معكم فريقنا قريباً.": "Your response is recorded. Our team will contact you soon.",
  "يرجى اختيار نوع الموعد": "Please choose the meeting type",
  "يرجى اختيار الموعد": "Please choose a date and time",
  "هذا الموعد لم يعد متاحاً — يرجى اختيار موعد آخر": "This slot is no longer available — please choose another",
  "يرجى كتابة موضوع الموعد": "Please describe the meeting topic",
  "يرجى كتابة اسم الحاضر": "Please enter the attendee name",
  "رقم الجوال غير صحيح": "Invalid mobile number",
  "تم بلوغ الحد اليومي لطلبات المواعيد. يرجى التواصل معنا.": "Daily limit for meeting requests reached. Please contact us.",
  "لديكم مواعيد قائمة بالحد الأقصى — يمكن إلغاء أحدها أو انتظار انعقاده": "You already have the maximum number of upcoming meetings — cancel one or wait until it takes place",
  "تم استلام طلب الموعد، وسيؤكده فريقنا ويصلكم الرد هنا.": "Meeting request received. Our team will confirm it here.",
  "الموعد غير موجود": "Meeting not found",
  "لا يمكن إلغاء هذا الموعد": "This meeting cannot be cancelled",
  "تم إلغاء الموعد.": "The meeting has been cancelled.",
  "برنامج الترشيح متوقف حالياً.": "The referral program is currently paused.",
  "يرجى كتابة اسم المرشَّح": "Please enter the person's name",
  "يرجى كتابة رقم الجوال أو اسم المنشأة": "Please enter a mobile number or company name",
  "يرجى تأكيد موافقة المرشَّح على التواصل": "Please confirm the person agrees to be contacted",
  "تم بلوغ الحد اليومي للترشيحات. شكراً لكم.": "Daily referral limit reached. Thank you.",
  "شكراً لترشيحكم! سيتواصل فريقنا معه، وتتابعون الحالة من هنا.": "Thank you for your referral! Our team will contact them, and you can follow the status here.",
});
const MSG_EN_RE: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^الحد الأقصى (\d+) مرفقات/, (m) => `Maximum ${m[1]} attachments`],
  [/^الملف «(.+)» غير مدعوم/, (m) => `The file “${m[1]}” is not accepted (PDF or images only)`],
  [/^تم استلام طلبكم برقم (\S+)/, (m) => `Your request ${m[1]} has been received. Our team will review it and contact you.`],
];
function toEn(s: string) {
  if (MSG_EN[s]) return MSG_EN[s];
  for (const [re, fn] of MSG_EN_RE) { const m = s.match(re); if (m) return fn(m); }
  return s;
}

/** ترجمة نتيجة إجراء من البوابة عند اختيار الإنجليزية (الكوكي لا تصل إلا من صفحات /portal) */
export async function localizeResult<T extends { error?: string; success?: string } | undefined | void>(r: T): Promise<T> {
  if (!r || (await portalLang()) !== "en") return r;
  const o = r as { error?: string; success?: string };
  return { ...o, ...(o.error && { error: toEn(o.error) }), ...(o.success && { success: toEn(o.success) }) } as T;
}
