"use server";

// باقات الخدمات: تعريف الباقة (للإدارة) وفتحها لشركة كمعاملة أم وتحتها معاملة لكل خدمة
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError, optionalDate, optionalText } from "@/lib/forms";
import { txNumber } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { checkPackageAfterTx } from "@/lib/client-service";
import { overdueNewWorkAlert } from "@/lib/client-overdue";
import { applyServiceHandoffs } from "@/lib/handoffs";
import { BUNDLE_MAX_ITEMS, splitPrice } from "@/lib/service-insights";
import { pickAssignee } from "@/lib/transactions";
import { nextTxNumber } from "@/lib/tx-number";
import { runRules } from "@/lib/tx-rules";
import { serviceDefaults } from "@/lib/tx-workflow";


const PATH = "/requests/bundles";

const bundleSchema = z.object({
  name: z.string().trim().min(3, "اسم الباقة قصير").max(80),
  description: optionalText,
  price: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "أدخل سعر الباقة بالأرقام").transform(Number).refine((n) => n > 0 && n <= 10_000_000, "سعر غير صحيح"),
});

async function readItems(fd: FormData) {
  const ids = [...new Set(fd.getAll("serviceIds").map(String).filter(Boolean))];
  if (ids.length < 2) return { error: "الباقة تحتاج خدمتين على الأقل" } as const;
  if (ids.length > BUNDLE_MAX_ITEMS) return { error: `الحد الأقصى ${BUNDLE_MAX_ITEMS} خدمة في الباقة` } as const;
  const found = await db.serviceType.findMany({ where: { id: { in: ids }, active: true }, select: { id: true } });
  if (found.length !== ids.length) return { error: "بعض الخدمات المختارة غير متاحة" } as const;
  return { ids } as const;
}

export async function saveBundle(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "MANAGE");
  const parsed = bundleSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const items = await readItems(fd);
  if ("error" in items) return { error: items.error };
  const id = String(fd.get("id") ?? "");
  const dup = await db.serviceBundle.findFirst({ where: { name: parsed.data.name, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
  if (dup) return { error: "توجد باقة بنفس الاسم" };
  const create = items.ids.map((serviceTypeId, order) => ({ serviceTypeId, order }));
  if (id) {
    const b = await db.serviceBundle.findUnique({ where: { id }, select: { id: true } });
    if (!b) return { error: "الباقة غير موجودة" };
    await db.$transaction([
      db.serviceBundleItem.deleteMany({ where: { bundleId: id } }),
      db.serviceBundle.update({ where: { id }, data: { ...parsed.data, items: { create } } }),
    ]);
  } else {
    await db.serviceBundle.create({ data: { ...parsed.data, createdById: user.id, items: { create } } });
  }
  revalidatePath(PATH);
  return { success: id ? "حُفظت الباقة" : "أُضيفت الباقة" };
}

export async function toggleBundle(fd: FormData) {
  await requireSection("requests", "MANAGE");
  const b = await db.serviceBundle.findUnique({ where: { id: String(fd.get("id") ?? "") }, select: { id: true, active: true } });
  if (!b) return;
  await db.serviceBundle.update({ where: { id: b.id }, data: { active: !b.active } });
  revalidatePath(PATH);
}

export async function deleteBundle(fd: FormData) {
  await requireSection("requests", "MANAGE");
  const id = String(fd.get("id") ?? "");
  // الباقة التي فُتحت منها معاملات تُوقف ولا تُحذف حتى يبقى أثرها في المعاملات
  if (await db.transaction.count({ where: { bundleId: id } })) {
    await db.serviceBundle.updateMany({ where: { id }, data: { active: false } });
  } else {
    await db.serviceBundle.deleteMany({ where: { id } });
  }
  revalidatePath(PATH);
}

const openSchema = z.object({
  bundleId: z.string().min(1),
  companyId: z.string().min(1, "يرجى اختيار الشركة"),
  dueDate: optionalDate,
  priority: z.enum(["NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
});

export async function openBundle(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const parsed = openSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  const bundle = await db.serviceBundle.findFirst({
    where: { id: d.bundleId, active: true },
    include: { items: { orderBy: { order: "asc" }, include: { serviceType: { select: { id: true, name: true, active: true, govEntityId: true, stdFee: true, stdGovFees: true } } } } },
  });
  if (!bundle) return { error: "الباقة غير متاحة" };
  const services = bundle.items.map((i) => i.serviceType).filter((s) => s.active);
  if (services.length < 2) return { error: "الباقة تحتوي أقل من خدمتين متاحتين — راجعها من صفحة الباقات" };
  const company = await db.company.findFirst({ where: { id: d.companyId, client: { archivedAt: null } }, select: { id: true, name: true, clientId: true } });
  if (!company) return { error: "الشركة غير موجودة" };
  const firstStage = await db.stage.findFirst({ where: { active: true, kind: "OPEN" }, orderBy: { order: "asc" } });
  if (!firstStage) return { error: "لا توجد مراحل معرّفة — يرجى إضافة المراحل من الإعدادات أولاً" };

  const choice = String(fd.get("assigneeId") ?? "auto");
  let fixed: { id: string; name: string } | null = null;
  if (choice && choice !== "auto") {
    fixed = await db.user.findFirst({ where: { id: choice, active: true }, select: { id: true, name: true } });
    if (!fixed) return { error: "الموظف المختار غير موجود" };
  }

  const fees = splitPrice(Number(bundle.price), services.map((s) => (s.stdFee != null ? Number(s.stdFee) : null)));
  const list = services.map((s) => s.name).join("، ");
  const parentAssignee = choice === "auto" ? await pickAssignee(db, null) : fixed;
  const parent = await db.transaction.create({
    data: {
      number: await nextTxNumber(),
      title: `باقة «${bundle.name}»`,
      description: `${bundle.description ? `${bundle.description}\n` : ""}الخدمات: ${list}\nسعر الباقة موزّع على المعاملات الفرعية.`,
      companyId: company.id, bundleId: bundle.id, stageId: firstStage.id, createdById: user.id,
      assigneeId: parentAssignee?.id ?? null, priority: d.priority, dueDate: d.dueDate,
      events: { create: [{ stageId: firstStage.id, userId: user.id, note: `فُتحت من باقة «${bundle.name}» (${services.length} خدمات)` }] },
    },
  });

  const per = new Map<string, { nos: string[]; ids: string[] }>();
  const add = (uid: string | undefined | null, id: string, no: number) => {
    if (!uid) return;
    const g = per.get(uid) ?? { nos: [], ids: [] };
    g.nos.push(txNumber(no)); g.ids.push(id); per.set(uid, g);
  };
  add(parentAssignee?.id, parent.id, parent.number);
  for (const [i, s] of services.entries()) {
    const assignee = choice === "auto" ? await pickAssignee(db, s.id) : fixed;
    const defaults = await serviceDefaults(db, s.id, d.dueDate, company.id);
    const tx = await db.transaction.create({
      data: {
        number: await nextTxNumber(),
        title: s.name, companyId: company.id, serviceTypeId: s.id, govEntityId: s.govEntityId,
        fee: fees[i], govFees: s.stdGovFees, priority: d.priority, dueDate: d.dueDate,
        ...defaults,
        parentId: parent.id, stageId: firstStage.id, createdById: user.id, assigneeId: assignee?.id ?? null,
        events: {
          create: [
            { stageId: firstStage.id, userId: user.id, note: `فُتحت ضمن باقة «${bundle.name}» تحت المعاملة ${txNumber(parent.number)}` },
            ...(assignee ? [{ type: "ASSIGN" as const, userId: user.id, targetUserId: assignee.id, createdAt: new Date(Date.now() + 1000), note: choice === "auto" ? `أُسندت تلقائياً إلى ${assignee.name}` : `أُسندت إلى ${assignee.name}` }] : []),
          ],
        },
      },
    });
    add(assignee?.id, tx.id, tx.number);
    await applyServiceHandoffs(tx, user);
    await runRules(db, "CREATED", tx.id);
  }
  for (const [uid, g] of per) {
    await notify({
      to: [uid], actorId: user.id, kind: "TRANSACTION",
      href: g.ids.length === 1 ? `/requests/all/${g.ids[0]}` : `/requests/all/${parent.id}`,
      title: g.ids.length === 1 ? `أُسندت إليك المعاملة ${g.nos[0]} — بانتظار استلامك` : `أُسندت إليك ${g.ids.length} معاملات من باقة «${bundle.name}» — بانتظار استلامك`,
      body: g.nos.slice(0, 6).join("، "),
    });
  }
  await checkPackageAfterTx(company.id, user.id);
  await overdueNewWorkAlert(company.clientId, `فُتحت باقة «${bundle.name}»`, `/requests/all/${parent.id}`, user.id);
  revalidatePath(PATH);
  revalidatePath("/requests/all");
  redirect(`/requests/all/${parent.id}`);
}
