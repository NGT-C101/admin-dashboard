"use server";

// أزرار «يومي» السريعة: تنفّذ الإجراء نفسه الموجود في صفحته (بنفس الصلاحيات والقيود) ثم تحدّث الصفحة
import { revalidatePath } from "next/cache";
import { completeTask } from "../../tasks/actions";
import { decideExtension } from "../tx-actions";
import { toggleStep } from "../workflow-actions";

export async function quickStep(fd: FormData) {
  await toggleStep(fd);
  revalidatePath("/requests/today");
}

export async function quickExtension(fd: FormData) {
  await decideExtension({}, fd);
  revalidatePath("/requests/today");
}

export async function quickTask(fd: FormData) {
  await completeTask({}, fd);
  revalidatePath("/requests/today");
}
