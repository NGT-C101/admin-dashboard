"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { requireSection } from "@/lib/auth";
import type { Clause, ContractContent, ContractVars } from "@/lib/contract-doc";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";

const reval = (id: string) => { revalidatePath(`/clients/contracts/${id}`); revalidatePath("/clients/contracts"); };
const asClauses = (v: unknown): Clause[] => (Array.isArray(v) ? v.filter((c): c is Clause => !!c && typeof c === "object" && "title" in c && "body" in c) : []);

function snapshot(t: { title: string; preamble: string; clauses: unknown }): ContractContent {
  return { title: t.title, preamble: t.preamble, clauses: asClauses(t.clauses) };
}

// إنشاء نص العقد من قالب (أو إعادة توليده) — غير متاح بعد الاعتماد
export async function applyTemplate(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("clients", "EDIT");
  const c = await db.contract.findUnique({ where: { id: String(fd.get("id")) } });
  if (!c) return { error: "العقد غير موجود" };
  if (c.approvedAt) return { error: "العقد معتمد؛ ألغِ الاعتماد أولاً" };
  const t = await db.contractTemplate.findUnique({ where: { id: String(fd.get("templateId")) } });
  if (!t) return { error: "يرجى اختيار القالب" };
  const old = (c.vars ?? {}) as ContractVars;
  await db.contract.update({
    where: { id: c.id },
    data: { templateId: t.id, content: snapshot(t), vars: { ...old, services: t.services } },
  });
  reval(c.id);
  return { success: "تم إنشاء نص العقد من القالب" };
}

// البيانات المتغيرة: ممثل الطرف الثاني، المهل، الخدمات المختارة
const varsSchema = z.object({
  id: z.string(),
  repName: z.string().trim().max(150).optional(),
  repId: z.string().trim().regex(/^$|^\d{10}$/, "رقم الهوية / الإقامة 10 أرقام").optional(),
  repTitle: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(30).optional(),
  payDays: z.coerce.number().int().min(1, "مهلة السداد من 1 إلى 30 يوماً").max(30, "مهلة السداد من 1 إلى 30 يوماً"),
  renewNoticeDays: z.coerce.number().int().min(0).max(365),
  cancelNoticeDays: z.coerce.number().int().min(0).max(365),
  extraServices: z.string().optional(),
});

export async function saveContractVars(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("clients", "EDIT");
  const p = varsSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const c = await db.contract.findUnique({ where: { id: p.data.id } });
  if (!c?.content) return { error: "أنشئ نص العقد أولاً" };
  if (c.approvedAt) return { error: "العقد معتمد؛ ألغِ الاعتماد أولاً" };
  const picked = fd.getAll("services").map(String).filter(Boolean);
  const extra = (p.data.extraServices ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
  const { id, extraServices, ...rest } = p.data;
  void extraServices;
  const vars: ContractVars = { ...rest, services: [...picked, ...extra].slice(0, 60) };
  await db.contract.update({ where: { id }, data: { vars } });
  reval(id);
  return { success: "تم حفظ بيانات العقد" };
}

// تعديل نص العقد لهذا العميل فقط (العنوان، الديباجة، البنود)
export async function saveContractText(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("clients", "EDIT");
  const c = await db.contract.findUnique({ where: { id: String(fd.get("id")) } });
  if (!c?.content) return { error: "أنشئ نص العقد أولاً" };
  if (c.approvedAt) return { error: "العقد معتمد؛ ألغِ الاعتماد أولاً" };
  const content = readContent(fd);
  if ("error" in content) return { error: content.error };
  await db.contract.update({ where: { id: c.id }, data: { content: content.data } });
  reval(c.id);
  return { success: "تم حفظ نص العقد" };
}

function readContent(fd: FormData): { data: ContractContent } | { error: string } {
  const title = String(fd.get("title") ?? "").trim();
  const preamble = String(fd.get("preamble") ?? "").trim();
  if (title.length < 3) return { error: "يرجى كتابة عنوان العقد" };
  const n = Math.min(Number(fd.get("count")) || 0, 40);
  const clauses: Clause[] = [];
  for (let i = 0; i < n; i++) {
    const t = String(fd.get(`ct_${i}`) ?? "").trim(), b = String(fd.get(`cb_${i}`) ?? "").trim();
    if (fd.get(`cd_${i}`) === "on" || (!t && !b)) continue; // حذف البند
    if (!t) return { error: `يرجى كتابة عنوان البند رقم ${i + 1}` };
    clauses.push({ title: t.slice(0, 200), body: b.slice(0, 8000) });
  }
  const nt = String(fd.get("ct_new") ?? "").trim(), nb = String(fd.get("cb_new") ?? "").trim();
  if (nt) clauses.push({ title: nt.slice(0, 200), body: nb.slice(0, 8000) });
  if (!clauses.length) return { error: "العقد يحتاج بنداً واحداً على الأقل" };
  return { data: { title: title.slice(0, 200), preamble: preamble.slice(0, 8000), clauses } };
}

// اعتماد العقد (يظهر توقيع الطرف الأول وختمه في المطبوع) أو إلغاء الاعتماد
export async function toggleApproveContract(fd: FormData) {
  const user = await requireSection("clients", "MANAGE");
  const c = await db.contract.findUnique({ where: { id: String(fd.get("id")) } });
  if (!c?.content) return;
  const approve = !c.approvedAt;
  await db.contract.update({ where: { id: c.id }, data: approve ? { approvedAt: new Date(), approvedById: user.id } : { approvedAt: null, approvedById: null, ...(c.clientSignedAt ? {} : { signRequestedAt: null }) } }); // لا يُوقَّع نص قيد التعديل
  await audit({ action: "UPDATE", model: "Contract", recordId: c.id, note: approve ? "اعتماد نص العقد" : "إلغاء اعتماد نص العقد" });
  reval(c.id);
}

// ===== قوالب العقود =====
export async function saveTemplate(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("clients", "MANAGE");
  const id = String(fd.get("templateId") ?? "");
  const name = String(fd.get("name") ?? "").trim();
  const type = String(fd.get("type") ?? "MONTHLY");
  if (name.length < 3) return { error: "يرجى كتابة اسم القالب" };
  if (!["ONE_TIME", "MONTHLY", "ANNUAL"].includes(type)) return { error: "نوع غير صحيح" };
  const content = readContent(fd);
  if ("error" in content) return { error: content.error };
  const services = String(fd.get("servicesText") ?? "").split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 60);
  const data = { name: name.slice(0, 150), type: type as "MONTHLY", ...content.data, clauses: content.data.clauses, services, active: fd.get("active") !== "off" };
  if (id) await db.contractTemplate.update({ where: { id }, data });
  else {
    const t = await db.contractTemplate.create({ data });
    redirect(`/clients/contracts/templates/${t.id}`);
  }
  revalidatePath("/clients/contracts/templates");
  return { success: "تم حفظ القالب" };
}

export async function duplicateTemplate(fd: FormData) {
  await requireSection("clients", "MANAGE");
  const t = await db.contractTemplate.findUnique({ where: { id: String(fd.get("templateId")) } });
  if (!t) return;
  const copy = await db.contractTemplate.create({
    data: { name: `${t.name} (نسخة)`, type: t.type, title: t.title, preamble: t.preamble, services: t.services, clauses: t.clauses as object, active: false },
  });
  redirect(`/clients/contracts/templates/${copy.id}`);
}
