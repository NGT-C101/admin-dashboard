"use server";

// اعتماد أو رفض طلب حذف (شخص غير مقدّم الطلب، بالصلاحية المطلوبة)
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canApprovePerm, executeDeletion, type DelKind } from "@/lib/deletion";
import { notify } from "@/lib/notifications";

type State = { error?: string; success?: string } | undefined;

async function load(fd: FormData) {
  const user = await requireUser();
  const r = await db.deletionRequest.findUnique({ where: { id: String(fd.get("id") ?? "") } });
  if (!r || r.status !== "PENDING") return { error: "الطلب غير موجود أو بُتّ فيه" } as const;
  if (r.requestedById === user.id) return { error: "لا يمكنك اعتماد طلب حذف قدّمته بنفسك" } as const;
  if (!canApprovePerm(user, r.perm)) return { error: "ليست لديك صلاحية اعتماد هذا الطلب" } as const;
  return { user, r } as const;
}

export async function approveDeletion(_p: State, fd: FormData): Promise<State> {
  const x = await load(fd);
  if ("error" in x) return { error: x.error };
  const { user, r } = x;
  // نحجز الطلب أولاً حتى لا يُنفَّذ مرتين
  const claimed = await db.deletionRequest.updateMany({ where: { id: r.id, status: "PENDING" }, data: { status: "APPROVED", decidedById: user.id, decidedBy: user.name, decidedAt: new Date() } });
  if (!claimed.count) return { error: "بُتّ في الطلب للتو" };
  const err = await executeDeletion(r.kind as DelKind, r.recordId);
  if (err) {
    await db.deletionRequest.update({ where: { id: r.id }, data: { status: "REJECTED", decidedBy: `${user.name} — تعذّر: ${err}` } });
    revalidatePath("/approvals/deletions");
    return { error: `تعذّر الحذف: ${err}` };
  }
  await notify({ to: [r.requestedById], actorId: user.id, kind: "SECURITY", href: "/approvals/deletions?tab=done", title: "تمت الموافقة على طلب الحذف ونُفّذ", body: r.label });
  revalidatePath("/approvals/deletions");
  revalidatePath(r.href);
  return { success: "تم الحذف" };
}

export async function rejectDeletion(_p: State, fd: FormData): Promise<State> {
  const x = await load(fd);
  if ("error" in x) return { error: x.error };
  const { user, r } = x;
  await db.deletionRequest.updateMany({ where: { id: r.id, status: "PENDING" }, data: { status: "REJECTED", decidedById: user.id, decidedBy: user.name, decidedAt: new Date() } });
  await notify({ to: [r.requestedById], actorId: user.id, kind: "SECURITY", href: "/approvals/deletions?tab=done", title: "رُفض طلب الحذف — بقي السجل كما هو", body: r.label });
  revalidatePath("/approvals/deletions");
  revalidatePath(r.href);
  return { success: "رُفض الطلب وبقي السجل" };
}

// مقدّم الطلب يسحبه
export async function cancelDeletion(fd: FormData) {
  const user = await requireUser();
  await db.deletionRequest.deleteMany({ where: { id: String(fd.get("id") ?? ""), requestedById: user.id, status: "PENDING" } });
  revalidatePath("/approvals/deletions");
}
