"use server";

// خطة التجديدات: عرض سعر واحد للبنود المختارة، أو فتح معاملاتها دفعة واحدة؛ وعرض تجديد العقد
import { serviceDefaults } from "@/lib/tx-workflow";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { contractRenewalQuote, createDraftQuote } from "@/lib/renewal-quotes";
import { renewalPlan, serviceIdsFor } from "@/lib/renewals";
import { pickAssignee } from "@/lib/transactions";
import { nextTxNumber } from "@/lib/tx-number";
import { applyServiceHandoffs } from "@/lib/handoffs";

async function selected(fd: FormData) {
  const clientId = String(fd.get("clientId") ?? "");
  const keys = new Set(fd.getAll("keys").map(String));
  const plan = await renewalPlan({ clientId, pastDays: 90 });
  return { clientId, items: plan.filter((i) => keys.has(i.key)) };
}
const back = (clientId: string, q: string) => redirect(`/clients/directory/${clientId}?tab=renewals&${q}`);

export async function renewalQuote(fd: FormData) {
  const user = await requireSection("requests", "EDIT");
  const { clientId, items } = await selected(fd);
  if (!items.length) back(clientId, "err=pick");
  const client = await db.client.findUnique({ where: { id: clientId }, select: { name: true, prices: { select: { serviceTypeId: true, price: true } } } });
  const svc = await serviceIdsFor(items);
  const contractIds = items.filter((i) => i.contractId).map((i) => i.contractId!);
  const contracts = contractIds.length ? await db.contract.findMany({ where: { id: { in: contractIds } }, select: { id: true, type: true, value: true } }) : [];
  const lines = items.map((i) => {
    const sid = svc(i);
    const k = contracts.find((c) => c.id === i.contractId);
    const special = client?.prices.find((p) => p.serviceTypeId === sid)?.price;
    return {
      description: i.title, serviceTypeId: sid,
      quantity: k?.type === "MONTHLY" ? 12 : 1,
      unitPrice: Number(k ? k.value ?? 0 : special ?? 0),
    };
  });
  const cos = new Set(items.map((i) => i.companyId));
  const q = await createDraftQuote({
    clientId, companyId: cos.size === 1 ? [...cos][0] : null, userId: user.id,
    title: `تجديدات ${client?.name ?? ""}`, lines,
    notes: "عرض مجمّع لتجديد الوثائق والتراخيص التي قارب موعد انتهائها. البنود بلا سعر تُستكمل قبل الإرسال.",
  });
  redirect(`/requests/quotes/${q.id}`);
}

export async function renewalTransactions(fd: FormData) {
  const user = await requireSection("requests", "EDIT");
  const { clientId, items } = await selected(fd);
  const todo = items.filter((i) => i.companyId && !i.contractId && !i.openTx);
  if (!todo.length) back(clientId, "err=none");
  const firstStage = await db.stage.findFirst({ where: { active: true, kind: "OPEN" }, orderBy: { order: "asc" } });
  if (!firstStage) back(clientId, "err=stage");
  const svc = await serviceIdsFor(todo);
  const services = await db.serviceType.findMany({ where: { id: { in: todo.map(svc).filter((x): x is string => !!x) } }, select: { id: true, govEntityId: true } });
  for (const i of todo) {
    const sid = svc(i);
    const assignee = await pickAssignee(db, sid);
    const due = i.due > new Date() ? i.due : null;
    const tx = await db.transaction.create({
      data: {
        number: await nextTxNumber(),
        ...(await serviceDefaults(db, sid, due, i.companyId)),
        title: i.title, companyId: i.companyId!, serviceTypeId: sid, govEntityId: services.find((s) => s.id === sid)?.govEntityId ?? null,
        workerId: i.workerId ?? null, complianceId: i.complianceId ?? null, ...(due ? { dueDate: due } : {}),
        stageId: firstStage!.id, createdById: user.id, assigneeId: assignee?.id ?? null,
        events: { create: [
          { stageId: firstStage!.id, note: "تم إنشاء المعاملة من خطة التجديدات", userId: user.id },
          ...(assignee ? [{ type: "ASSIGN" as const, userId: user.id, targetUserId: assignee.id, createdAt: new Date(Date.now() + 1000), note: `أُسندت تلقائياً إلى ${assignee.name} (${assignee.reason})` }] : []),
        ] },
      },
    });
    if (assignee) await notify({ to: [assignee.id], actorId: user.id, kind: "TRANSACTION", href: `/requests/all/${tx.id}`, title: `أُسندت إليك المعاملة ${txNumber(tx.number)} — بانتظار استلامك`, body: tx.title });
    await applyServiceHandoffs(tx, user);
  }
  revalidatePath(`/clients/directory/${clientId}`);
  back(clientId, `done=${todo.length}`);
}

export async function renewContractQuote(fd: FormData) {
  const user = await requireSection("requests", "EDIT");
  const id = String(fd.get("id") ?? "");
  const pct = Math.max(-50, Math.min(100, Number(fd.get("pct")) || 0));
  const q = await contractRenewalQuote(id, pct, user.id);
  if (!q) redirect(`/clients/contracts/${id}`);
  redirect(`/requests/quotes/${q.id}`);
}
