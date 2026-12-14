// إعدادات «اسأل فوزي» التي يضبطها مدير النظام (تُحفظ في AppMeta) + هوية المكتب من بيانات المنشأة
import "server-only";
import { aiEnabled } from "@/lib/ai";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";

const KEY = "fawzi-settings";

export type FawziSettings = {
  enabled: boolean; // إيقاف/تشغيل فوزي للجميع دون حذف المفتاح
  dailyLimit: number; // طلبات لكل موظف في اليوم
  instructions: string; // تعليمات المكتب الخاصة (الأسلوب، السياسات، ما يُذكر وما لا يُذكر للعملاء)
  dataAccess: boolean; // السماح لفوزي بالبحث في بيانات المنصة (بصلاحيات كل مستخدم)
  morningBrief: boolean; // إشعار صباحي لكل موظف بأولويات يومه (أيام العمل)
  monthlyCapSar: number; // سقف التكلفة التقريبية للشهر بالريال (0 = بلا سقف): عند بلوغه يتوقف فوزي للجميع حتى الشهر التالي
};

export const DEFAULT_FAWZI: FawziSettings = { enabled: true, dailyLimit: 40, instructions: "", dataAccess: true, morningBrief: true, monthlyCapSar: 0 };
export const MAX_INSTRUCTIONS = 2000;

export async function getFawziSettings(): Promise<FawziSettings> {
  const row = await db.appMeta.findUnique({ where: { key: KEY } });
  try { return row ? { ...DEFAULT_FAWZI, ...JSON.parse(row.value) } : DEFAULT_FAWZI; } catch { return DEFAULT_FAWZI; }
}

export async function saveFawziSettings(s: FawziSettings) {
  const value = JSON.stringify(s);
  await db.appMeta.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
}

/** فوزي متاح الآن: المفتاح موجود على الخادم والمدير لم يوقفه */
export async function fawziOn() {
  return aiEnabled() && (await getFawziSettings()).enabled;
}

/** اسم المكتب كما يوقّع به فوزي الرسائل */
export async function officeName() {
  const p = await getCompanyProfile();
  return p.contractName || p.legalName || "المكتب";
}

/** فقرة الهوية والتعليمات الخاصة التي تُضاف لكل طلب */
export async function fawziIdentity(userName: string) {
  const [s, office] = await Promise.all([getFawziSettings(), officeName()]);
  const lines = [
    `اسم المكتب: ${office}. عند صياغة رسالة أو خطاب باسم المكتب وقّعه باسم المكتب «${office}»${userName ? ` واسم الموظف «${userName}»` : ""} بدل الخانات الفارغة، ولا تترك خانات بين أقواس إلا لمعلومة لا تعرفها فعلاً.`,
  ];
  if (s.instructions.trim()) lines.push(`تعليمات المكتب الخاصة (التزم بها):\n${s.instructions.trim().slice(0, MAX_INSTRUCTIONS)}`);
  return { text: lines.join("\n"), settings: s };
}
