// صلاحيات القسم الإداري الافتراضية: تُطبَّق على حساب الموظف عند انضمامه للقسم أو بطلب من مدير النظام.
// تُرفع الصلاحية ولا تُخفَّض أبداً (لا تُسحب صلاحية منحها المدير يدوياً)، ولا تُمس حسابات مديري النظام.
import "server-only";
import type { Department, PermLevel, Prisma } from "@prisma/client";
import { db } from "./db";
import { SECTIONS } from "./nav";

export type SectionPerms = Partial<Record<Department, PermLevel>>;
const RANK: Record<PermLevel, number> = { VIEW: 1, EDIT: 2, MANAGE: 3 };
const DEPTS = new Set<string>(SECTIONS.map((s) => s.department));

export function readSectionPerms(v: Prisma.JsonValue | null | undefined): SectionPerms {
  const out: SectionPerms = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, lv] of Object.entries(v)) {
    if (DEPTS.has(k) && (lv === "VIEW" || lv === "EDIT" || lv === "MANAGE")) out[k as Department] = lv;
  }
  return out;
}

export function parseSectionPerms(fd: FormData): SectionPerms {
  const out: SectionPerms = {};
  for (const s of SECTIONS) {
    const v = String(fd.get(`perm_${s.department}`) ?? "");
    if (v === "VIEW" || v === "EDIT" || v === "MANAGE") out[s.department] = v;
  }
  return out;
}

/** رفع صلاحيات مستخدم إلى الحد الأدنى لقسمه؛ يعيد عدد الصلاحيات التي تغيّرت */
export async function raiseToSectionPerms(userId: string, perms: SectionPerms) {
  const entries = Object.entries(perms) as [Department, PermLevel][];
  if (!entries.length) return 0;
  const u = await db.user.findUnique({ where: { id: userId }, select: { role: true, permissions: { select: { section: true, level: true } } } });
  if (!u || u.role === "ADMIN") return 0;
  const cur = new Map(u.permissions.map((p) => [p.section, p.level]));
  let changed = 0;
  for (const [section, level] of entries) {
    const have = cur.get(section);
    if (have && RANK[have] >= RANK[level]) continue;
    await db.permission.upsert({ where: { userId_section: { userId, section } }, update: { level }, create: { userId, section, level } });
    changed++;
  }
  return changed;
}

/** تطبيق صلاحيات قسم الموظف على حسابه (بعد تعيين إدارته أو منحه حساب دخول) */
export async function applyEmployeeSectionPerms(employeeId: string) {
  const e = await db.employee.findUnique({ where: { id: employeeId }, select: { userId: true, status: true, orgUnit: { select: { section: { select: { defaultPerms: true } } } } } });
  if (!e?.userId || e.status === "TERMINATED" || !e.orgUnit) return 0;
  return raiseToSectionPerms(e.userId, readSectionPerms(e.orgUnit.section.defaultPerms));
}
