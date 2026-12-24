// «اقرأ من صورة»: صورة إقامة أو سجل تجاري ← رقم وتاريخ انتهاء مقترح. الصورة تُعالج في الذاكرة ولا تُحفظ.
import { getApiUser } from "@/lib/auth";
import { baseDb } from "@/lib/db";
import { ocrSettings, readDocument } from "@/lib/ocr";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getApiUser();
  if (!user) return Response.json({ enabled: false }, { status: 401 });
  return Response.json({ enabled: (await ocrSettings()).enabled });
}

export async function POST(req: Request) {
  const user = await getApiUser();
  if (!user) return Response.json({ error: "غير مسموح" }, { status: 401 });
  if (!(await ocrSettings()).enabled) return Response.json({ error: "قراءة المستندات غير مفعّلة" }, { status: 403 });
  const fd = await req.formData().catch(() => null);
  const file = fd?.get("file");
  const kind = fd?.get("kind") === "cr" ? "cr" : "iqama";
  if (!(file instanceof File)) return Response.json({ error: "اختر صورة" }, { status: 400 });
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return Response.json({ error: "الصيغة غير مدعومة — صورة JPG أو PNG فقط" }, { status: 400 });
  if (file.size > 6 * 1024 * 1024) return Response.json({ error: "الصورة أكبر من 6 ميجا" }, { status: 400 });
  try {
    const r = await readDocument(Buffer.from(await file.arrayBuffer()), kind);
    // سجل التدقيق: من استخدم القراءة ومتى (بدون أي محتوى من الصورة)
    await baseDb.auditLog.create({ data: { userId: user.id, userName: user.name, action: "OCR", model: kind === "cr" ? "Company" : "CompanyWorker", fields: [] } }).catch(() => null);
    return Response.json(r);
  } catch (e) {
    return Response.json({ error: (e as Error).message || "تعذّرت القراءة" }, { status: 500 });
  }
}
