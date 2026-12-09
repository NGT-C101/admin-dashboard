// اكتمال بيانات العميل، وقائمة استلام العميل الجديد (تُحسب من البيانات نفسها)
import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

export const QUALITY_FIELDS = {
  phone: "الجوال", nationalId: "رقم الهوية", city: "المدينة", manager: "مدير الحساب", source: "مصدر العميل",
  company: "شركة مسجّلة", crNumber: "رقم السجل التجاري", crExpiry: "تاريخ انتهاء السجل", nitaqat: "نطاق المنشأة", rep: "مفوّض / جهة اتصال",
} as const;
export type QualityKey = keyof typeof QUALITY_FIELDS;

export type OnboardStep = { key: string; label: string; done: boolean; tab: string };

const SELECT = {
  id: true, name: true, status: true, createdAt: true, onboardedAt: true, phone: true, nationalId: true, city: true, source: true, accountManagerId: true,
  accountManager: { select: { name: true } },
  companies: { select: { crNumber: true, crExpiry: true, nitaqat: true, _count: { select: { transactions: true, documents: true } } } },
  _count: { select: { representatives: true, contracts: true, quotes: true, interactions: true, documents: true } },
} satisfies Prisma.ClientSelect;
type Row = Prisma.ClientGetPayload<{ select: typeof SELECT }>;

function evaluate(c: Row) {
  const cos = c.companies;
  const has: Record<QualityKey, boolean> = {
    phone: !!c.phone, nationalId: !!c.nationalId, city: !!c.city, manager: !!c.accountManagerId, source: !!c.source,
    company: cos.length > 0, crNumber: cos.length > 0 && cos.every((x) => x.crNumber), crExpiry: cos.length > 0 && cos.every((x) => x.crExpiry),
    nitaqat: cos.length > 0 && cos.every((x) => x.nitaqat), rep: c._count.representatives > 0,
  };
  const keys = Object.keys(QUALITY_FIELDS) as QualityKey[];
  const missing = keys.filter((k) => !has[k]);
  const steps: OnboardStep[] = [
    { key: "contact", label: "بيانات التواصل والهوية", done: has.phone && has.nationalId, tab: "overview" },
    { key: "manager", label: "تعيين مدير حساب", done: has.manager, tab: "overview" },
    { key: "company", label: "تسجيل الشركة وسجلها التجاري", done: has.company && has.crNumber && has.crExpiry, tab: "companies" },
    { key: "docs", label: "رفع المستندات الأساسية", done: c._count.documents + cos.reduce((s, x) => s + x._count.documents, 0) > 0, tab: "documents" },
    { key: "rep", label: "تسجيل المفوّض أو جهة الاتصال", done: has.rep, tab: "representatives" },
    { key: "deal", label: "عقد أو عرض سعر", done: c._count.contracts + c._count.quotes > 0, tab: "contracts" },
    { key: "tx", label: "فتح أول معاملة", done: cos.some((x) => x._count.transactions > 0), tab: "transactions" },
    { key: "call", label: "تسجيل أول تواصل", done: c._count.interactions > 0, tab: "communications" },
  ];
  return {
    id: c.id, name: c.name, status: c.status, createdAt: c.createdAt, onboardedAt: c.onboardedAt, manager: c.accountManager?.name ?? null, managerId: c.accountManagerId,
    score: Math.round(((keys.length - missing.length) / keys.length) * 100), missing, steps, stepsDone: steps.filter((s) => s.done).length,
  };
}
export type ClientCheck = ReturnType<typeof evaluate>;

export async function clientChecks(where: Prisma.ClientWhereInput) {
  const rows = await db.client.findMany({ where: { archivedAt: null, ...where }, select: SELECT, orderBy: { createdAt: "desc" } });
  return rows.map(evaluate);
}
export async function clientCheck(id: string) {
  return (await clientChecks({ id }))[0] ?? null;
}
