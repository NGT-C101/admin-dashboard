"use server";

// دفعة معاملات متطابقة: فتح عدة معاملات لنفس الشركة والخدمة بضغطة واحدة
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError, optionalDate, optionalMoney, optionalText } from "@/lib/forms";
import { txNumber } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { checkPackageAfterTx } from "@/lib/client-service";
import { pickAssignee } from "@/lib/transactions";
import { serviceDefaults } from "@/lib/tx-workflow";
import { runRules } from "@/lib/tx-rules";
import { nextTxNumber } from "@/lib/tx-number";
import { overdueNewWorkAlert } from "@/lib/client-overdue";
import { applyServiceHandoffs } from "@/lib/handoffs";
import { serviceFeeDefaults } from "@/lib/gov-library";
import { BATCH_MAX, batchItemTitle, batchPath, parseBatchLines } from "@/lib/tx-batch";

const schema = z.object({
  companyId: z.string().min(1, "يرجى اختيار الشركة"),
  title: z.string().trim().min(3, "يرجى إدخال عنوان واضح للدفعة (مثل: تجديد إقامة)").max(120),
  description: optionalText,
  serviceTypeId: optionalText,
  govEntityId: optionalText,
  fee: optionalMoney,
  govFees: optionalMoney,
  dueDate: optionalDate,
  priority: z.enum(["NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  confidential: z.string().optional().transform((v) => v === "on"),
});

export async function createTxBatch(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const parsed = schema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;

  const company = await db.company.findFirst({ where: { id: d.companyId, client: { archivedAt: null } }, select: { id: true, clientId: true } });
  if (!company) return { error: "الشركة غير موجودة" };

  // البنود: عمال مختارون من عمالة الشركة + أسطر حرة
  const workerIds = fd.getAll("workerIds").map(String).filter(Boolean);
  const workers = workerIds.length
    ? await db.companyWorker.findMany({ where: { id: { in: workerIds }, companyId: company.id }, select: { id: true, name: true }, orderBy: { name: "asc" } })
    : [];
  const lines = parseBatchLines(String(fd.get("lines") ?? ""));
  const items = [
    ...workers.map((w) => ({ label: w.name, workerId: w.id as string | null })),
    ...lines.map((l) => ({ label: l, workerId: null })),
  ];
  if (items.length < 2) return { error: "الدفعة تحتاج بندين على الأقل: اختر عمالاً أو اكتب سطراً لكل معاملة" };
  if (items.length > BATCH_MAX) return { error: `الحد الأقصى ${BATCH_MAX} معاملة في الدفعة الواحدة` };

  const firstStage = await db.stage.findFirst({ where: { active: true, kind: "OPEN" }, orderBy: { order: "asc" } });
  if (!firstStage) return { error: "لا توجد مراحل معرّفة — يرجى إضافة المراحل من الإعدادات أولاً" };

  // المسؤول: موظف واحد للكل، أو توزيع تلقائي لكل معاملة على حدة، أو بدون
  const choice = String(fd.get("assigneeId") ?? "auto");
  let fixed: { id: string; name: string } | null = null;
  if (choice && choice !== "auto") {
    fixed = await db.user.findFirst({ where: { id: choice, active: true }, select: { id: true, name: true } });
    if (!fixed) return { error: "الموظف المختار غير موجود" };
  }

  const fees = await serviceFeeDefaults(db, d.serviceTypeId, d); // الأتعاب والرسوم المعتادة لو تُركت فارغة
  const batch = await db.txBatch.create({ data: { title: d.title, companyId: company.id, serviceTypeId: d.serviceTypeId ?? null, createdById: user.id } });
  const perAssignee = new Map<string, { name: string; ids: string[]; nos: string[] }>();
  for (const it of items) {
    const assignee = choice === "auto" ? await pickAssignee(db, d.serviceTypeId) : fixed;
    const defaults = await serviceDefaults(db, d.serviceTypeId, d.dueDate, company.id);
    const tx = await db.transaction.create({
      data: {
        number: await nextTxNumber(),
        ...d,
        ...fees,
        title: batchItemTitle(d.title, it.label),
        ...defaults,
        workerId: it.workerId,
        batchId: batch.id,
        assigneeId: assignee?.id ?? null,
        stageId: firstStage.id,
        createdById: user.id,
        events: {
          create: [
            { stageId: firstStage.id, note: `تم إنشاء المعاملة ضمن دفعة «${d.title}» (${items.length} معاملات)`, userId: user.id },
            ...(assignee ? [{
              type: "ASSIGN" as const, userId: user.id, targetUserId: assignee.id, createdAt: new Date(Date.now() + 1000),
              note: choice === "auto" ? `أُسندت تلقائياً إلى ${assignee.name}` : `أُسندت إلى ${assignee.name}`,
            }] : []),
          ],
        },
      },
    });
    if (assignee) {
      const g = perAssignee.get(assignee.id) ?? { name: assignee.name, ids: [], nos: [] };
      g.ids.push(tx.id); g.nos.push(txNumber(tx.number));
      perAssignee.set(assignee.id, g);
    }
    await applyServiceHandoffs(tx, user);
    await runRules(db, "CREATED", tx.id);
  }
  // إشعار واحد لكل موظف بدل إشعار لكل معاملة
  for (const [id, g] of perAssignee) {
    await notify({
      to: [id], actorId: user.id, kind: "TRANSACTION",
      href: g.ids.length === 1 ? `/requests/all/${g.ids[0]}` : batchPath(batch.id),
      title: g.ids.length === 1 ? `أُسندت إليك المعاملة ${g.nos[0]} — بانتظار استلامك` : `أُسندت إليك ${g.ids.length} معاملات من دفعة «${d.title}» — بانتظار استلامك`,
      body: g.nos.slice(0, 6).join("، "),
    });
  }
  await checkPackageAfterTx(company.id, user.id);
  await overdueNewWorkAlert(company.clientId, `فُتحت دفعة من ${items.length} معاملات`, batchPath(batch.id), user.id);
  revalidatePath("/requests/batches");
  redirect(batchPath(batch.id));
}
