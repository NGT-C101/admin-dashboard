// الأقسام الإدارية للشركة وإداراتها — القائمة نفسها في قاعدة البيانات (OrgSection / OrgUnit) وقابلة للتعديل
import { can, type CurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { ArtKind } from "@/components/sections/SectionArt";

// الأيقونات المتاحة للقسم (المفتاح يُحفظ في قاعدة البيانات)
export const ORG_ICONS = {
  headset: "سماعة الدعم", wallet: "محفظة", target: "هدف", megaphone: "مكبّر صوت", crown: "تاج",
  users: "أشخاص", messages: "محادثات", clipboard: "معاملات", folder: "ملفات", building: "مبنى", scale: "ميزان", cpu: "معالج",
} as const;
export type OrgIcon = keyof typeof ORG_ICONS;

// الرسومات الذهبية المتاحة للبطاقة
export const ORG_ARTS: Record<ArtKind, string> = {
  support: "الدعم الفني", accounts: "أعمدة مالية", marketing: "التسويق", pr: "مكبّر صوت", executive: "عدّاد الأداء",
  employees: "فريق العمل", service: "خدمة العملاء", requests: "مسار المعاملات", "admin-affairs": "ملفات وختم",
  clients: "مبنى زجاجي", attendance: "ساعة وتقويم", settings: "تروس",
};

export const isOrgIcon = (v: string): v is OrgIcon => v in ORG_ICONS;
export const isOrgArt = (v: string): v is ArtKind => v in ORG_ARTS;

// تعديل الأقسام: مدير النظام أو من لديه إدارة كاملة على قسم الموظفين
export function canManageOrg(user: CurrentUser) {
  return user.isAdmin || can(user, "employees", "MANAGE");
}

export async function loadOrg() {
  return db.orgSection.findMany({
    orderBy: [{ order: "asc" }, { name: "asc" }],
    select: { id: true, name: true, units: { orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true } } },
  });
}
export type OrgOption = Awaited<ReturnType<typeof loadOrg>>[number];
