"use server";

// تطبيق اقتراحات لوحة الخدمات: المدة المعيارية من الواقع، والسعر المقترح للهامش المستهدف
import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { servicesOverview, setTargetMargin } from "@/lib/service-insights-server";

const refresh = (id?: string) => {
  revalidatePath("/requests/services");
  revalidatePath("/requests/services/insights");
  if (id) revalidatePath(`/requests/library/${id}`);
};

export async function saveTargetMargin(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("requests", "MANAGE");
  const n = Number(String(fd.get("margin") ?? "").trim());
  if (!Number.isFinite(n) || n < 0 || n > 90) return { error: "أدخل نسبة بين 0 و90" };
  await setTargetMargin(n);
  refresh();
  return { success: "حُفظ الهامش المستهدف" };
}

// تُعاد الحسابات على الخادم (لا يُقبل رقم من النموذج) حتى لا يُطبَّق اقتراح قديم أو معدَّل
async function rowsFor() {
  const user = await requireSection("requests", "MANAGE");
  return { rows: (await servicesOverview(user)).rows };
}

export async function applySuggestedSla(fd: FormData) {
  const { rows } = await rowsFor();
  const id = String(fd.get("id") ?? "");
  const r = rows.find((x) => x.id === id);
  if (!r?.sla?.differs) return;
  await db.serviceType.update({ where: { id }, data: { slaDays: r.sla.suggested } });
  refresh(id);
}

export async function applyAllSuggestedSla(fd: FormData) {
  void fd;
  const { rows } = await rowsFor();
  const list = rows.filter((r) => r.sla?.differs);
  await db.$transaction(list.map((r) => db.serviceType.update({ where: { id: r.id }, data: { slaDays: r.sla!.suggested } })));
  refresh();
}

export async function applySuggestedPrice(fd: FormData) {
  const { rows } = await rowsFor();
  const id = String(fd.get("id") ?? "");
  const r = rows.find((x) => x.id === id);
  if (!r?.advice.suggested) return;
  await db.serviceType.update({ where: { id }, data: { stdFee: r.advice.suggested } });
  refresh(id);
}
