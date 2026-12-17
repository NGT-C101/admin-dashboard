"use server";

// تقديم طلب خدمة إلكتروني من رابط «اطلب خدمة» أو من بوابة العميل (بدون تسجيل دخول، بالرمز السري)
import { localizeResult } from "@/lib/portal-i18n";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { INTAKE_DAILY_LIMIT, INTAKE_MAX_FILES, intakeNumber, validRequestToken } from "@/lib/intake";
import { notify, sectionUsers } from "@/lib/notifications";
import { validPortalToken } from "@/lib/portal";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { DAY_MS } from "@/lib/time";

async function submitIntakeImpl(_prev: FormState, fd: FormData): Promise<FormState> {
  // من رابط «اطلب خدمة» (token) أو من بوابة العميل (portal)
  const token = String(fd.get("token") ?? ""), portal = String(fd.get("portal") ?? "");
  const sel = { id: true, name: true, archivedAt: true, accountManagerId: true } as const;
  const client = validRequestToken(token) ? await db.client.findUnique({ where: { requestToken: token }, select: sel })
    : validPortalToken(portal) ? await db.client.findUnique({ where: { portalToken: portal }, select: sel }) : null;
  if (!client || client.archivedAt) return { error: "الرابط غير صالح أو أُوقف. يسعدنا تواصلكم معنا مباشرة." };
  const recent = await db.txIntake.count({ where: { clientId: client.id, createdAt: { gte: new Date(Date.now() - DAY_MS) } } });
  if (recent >= INTAKE_DAILY_LIMIT) return { error: "تم بلوغ الحد اليومي للطلبات. يرجى المحاولة غداً أو التواصل معنا." };

  const s = (k: string, n: number) => String(fd.get(k) ?? "").trim().slice(0, n);
  const companyId = s("companyId", 40);
  const company = companyId ? await db.company.findFirst({ where: { id: companyId, clientId: client.id }, select: { id: true } }) : null;
  if (companyId && !company) return { error: "المنشأة المختارة غير صحيحة" };
  const serviceTypeId = s("serviceTypeId", 40);
  const service = serviceTypeId ? await db.serviceType.findFirst({ where: { id: serviceTypeId, active: true }, select: { id: true, name: true } }) : null;
  const other = s("serviceOther", 150);
  if (!service && other.length < 3) return { error: "يرجى اختيار الخدمة المطلوبة أو كتابة وصفها" };
  const details = s("details", 2000);
  if (details.length < 10) return { error: "يرجى توضيح تفاصيل الطلب (10 أحرف على الأقل)" };
  const contactName = s("contactName", 100);
  if (contactName.length < 3) return { error: "يرجى كتابة اسم مقدّم الطلب" };
  const contactPhone = s("contactPhone", 20).replace(/[^\d+]/g, "") || null;

  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > INTAKE_MAX_FILES) return { error: `الحد الأقصى ${INTAKE_MAX_FILES} مرفقات` };
  if (files.reduce((n, f) => n + f.size, 0) > MAX_FILE_BYTES) return { error: "إجمالي حجم المرفقات يتجاوز 10 ميجابايت" };
  const uploads: { buf: Buffer; name: string; ext: string; mime: string }[] = [];
  for (const f of files) {
    const buf = Buffer.from(await f.arrayBuffer());
    const kind = detectType(buf);
    if (!kind) return { error: `الملف «${f.name.slice(0, 60)}» غير مدعوم. يُقبل PDF أو صورة (JPG / PNG / WEBP) فقط` };
    uploads.push({ buf, name: f.name.replace(/[\\/]/g, "_").slice(0, 200) || `document.${kind.ext}`, ext: kind.ext, mime: kind.mime });
  }
  const managers = await sectionUsers("requests", "MANAGE");
  const owner = client.accountManagerId ?? managers[0]; // السجلات تتطلب مستخدماً: تُنسب لمسؤول العميل
  if (!owner) return { error: "تعذّر استلام الطلب حالياً. يرجى التواصل معنا مباشرة." };
  const { headers } = await import("next/headers");
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 64) || null;

  const keys: string[] = [];
  let intake;
  try {
    for (const u of uploads) keys.push(await saveFile(u.buf, u.ext));
    intake = await db.txIntake.create({
      data: {
        clientId: client.id, companyId: company?.id ?? null, serviceTypeId: service?.id ?? null, serviceName: service?.name ?? other,
        details, contactName, contactPhone, ip,
        documents: {
          create: uploads.map((u, i) => ({
            type: "OTHER" as const, fileName: u.name, mimeType: u.mime, size: u.buf.length, storageKey: keys[i], uploadedById: owner,
            title: "مرفوع من العميل مع طلب الخدمة — يُرجى التحقق",
          })),
        },
      },
    });
  } catch (e) {
    await Promise.all(keys.map((k) => deleteStoredFile(k).catch(() => {})));
    throw e;
  }
  await notify({
    to: [client.accountManagerId, ...managers], kind: "TRANSACTION", href: "/requests/intake",
    title: `طلب خدمة إلكتروني جديد ${intakeNumber(intake.number)} من ${client.name}`, body: `${intake.serviceName}\n${details}`,
  });
  revalidatePath(portal ? `/portal/${portal}/request` : `/request/${token}`);
  return { success: `تم استلام طلبكم برقم ${intakeNumber(intake.number)}، وسيتواصل معكم فريقنا قريباً. يمكنكم متابعة حالته من هذه الصفحة.` };
}

export async function submitIntake(p: FormState, fd: FormData): Promise<FormState> {
  return localizeResult(await submitIntakeImpl(p, fd)); // ترجمة الرسالة إن اختار العميل الإنجليزية في البوابة
}
