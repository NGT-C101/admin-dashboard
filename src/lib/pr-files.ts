// مرفقات العلاقات العامة: الحفظ (PDF/صور حتى 10 ميجا، يُفحص النوع من المحتوى) — حتى 10 ملفات لكل سجل
import "server-only";
import { db } from "./db";
import { MAX_FILE_BYTES, detectType, saveFile } from "./storage";

export const MAX_PR_FILES = 10;
export type PrFileOwner = { agreementId: string } | { eventId: string } | { campaignId: string } | { contentId: string } | { mentionId: string };

export async function savePrFiles(owner: PrFileOwner, fd: FormData, userId: string) {
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return null;
  const existing = await db.prFile.count({ where: owner });
  if (existing + files.length > MAX_PR_FILES) return `الحد الأقصى ${MAX_PR_FILES} مرفقات`;
  for (const f of files) if (f.size > MAX_FILE_BYTES) return `حجم الملف «${f.name}» أكبر من 10 ميجا`;
  for (const f of files) {
    const buf = Buffer.from(await f.arrayBuffer());
    const kind = detectType(buf);
    if (!kind) return `نوع الملف «${f.name}» غير مدعوم (PDF أو صورة فقط)`;
    await db.prFile.create({ data: { ...owner, fileName: f.name.slice(0, 200), mimeType: kind.mime, size: f.size, storageKey: await saveFile(buf, kind.ext), uploadedById: userId } });
  }
  return null;
}
