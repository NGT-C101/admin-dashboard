"use server";

// المستندات الإلزامية لكل خدمة
import { revalidatePath } from "next/cache";
import type { DocType } from "@prisma/client";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { DOC_TYPE_LABELS } from "@/lib/documents";

export async function saveRequiredDocs(fd: FormData) {
  await requireSection("clients", "MANAGE");
  const id = String(fd.get("id") ?? "");
  const docs = fd.getAll("docs").map(String).filter((d): d is DocType => d in DOC_TYPE_LABELS);
  await db.serviceType.updateMany({ where: { id }, data: { requiredDocs: [...new Set(docs)] } });
  revalidatePath("/clients/required-docs");
}
