// فتح مستند حسب صلاحية القسم اللي المستند تبعه
import { can, getApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSeeTx } from "@/lib/transactions";
import { orgScope, seesHandoff } from "@/lib/handoffs";
import { readStoredFile } from "@/lib/storage";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getApiUser();
  if (!user) return new Response("غير مسموح", { status: 403 });
  const { id } = await params;
  const doc = await db.document.findUnique({ where: { id }, include: {
    transaction: { select: { confidential: true, assigneeId: true, participants: { select: { userId: true } } } },
    event: { select: { transaction: { select: { confidential: true, assigneeId: true, participants: { select: { userId: true } } } } } },
    purchase: { select: { requestedById: true } },
    handoff: { select: { sectionId: true, unitId: true, assigneeId: true, createdById: true, transaction: { select: { confidential: true, assigneeId: true, participants: { select: { userId: true } } } } } },
    payment: { select: { transaction: { select: { confidential: true, assigneeId: true, participants: { select: { userId: true } } } } } },
    pettySpend: { select: { fund: { select: { custodianId: true } } } },
    orgItem: { select: { ownerId: true } },
    candidate: { select: { job: { select: { hiringManagerId: true } }, interviews: { select: { interviewerId: true } } } },
  } });
  if (!doc) return new Response("غير موجود", { status: 404 });

  // مستند الموظف: لصاحب الإدارة الكاملة على الموظفين أو للموظف نفسه
  // مرفق إسناد بين الإدارات: لمن يرى الإسناد (أعضاء الإدارة المستهدفة والطالب ومن يرى المعاملة)
  const allowed = doc.handoff
    ? seesHandoff(user, await orgScope(user.employeeId), doc.handoff, doc.handoff.transaction)
    : doc.candidate // سيرة المرشح: لمن يطّلع على الموظفين ولمدير التوظيف وللمقابِلين
    ? can(user, "employees", "VIEW") || doc.candidate.job.hiringManagerId === user.id || doc.candidate.interviews.some((i) => i.interviewerId === user.id)
    : doc.pettySpend // إيصال العهدة النقدية: للحسابات ولأمين العهدة
    ? can(user, "accounts", "VIEW") || doc.pettySpend.fund.custodianId === user.id
    : doc.orgItem // نسخة رخصة أو اشتراك للشركة: للشؤون الإدارية ولمسؤول البند
    ? can(user, "admin-affairs", "VIEW") || doc.orgItem.ownerId === user.id
    : doc.vehicleLogId // إيصال وقود/صيانة سيارة: للشؤون الإدارية والحسابات ولمن سجّله
    ? can(user, "admin-affairs", "VIEW") || can(user, "accounts", "VIEW") || doc.uploadedById === user.id
    : doc.supplierBillId // فاتورة المورد: للحسابات
    ? can(user, "accounts", "VIEW")
    : doc.expenseId || doc.paymentProofId
    ? can(user, "accounts", "VIEW")
    : doc.employeeId
    ? can(user, "employees", "MANAGE") || user.employeeId === doc.employeeId
    : doc.transaction ? can(user, "requests", "VIEW") && canSeeTx(user, doc.transaction)
    : doc.event ? can(user, "requests", "VIEW") && canSeeTx(user, doc.event.transaction)
    : doc.payment ? can(user, "requests", "VIEW") && canSeeTx(user, doc.payment.transaction)
    : doc.purchase ? can(user, "admin-affairs", "VIEW") || doc.purchase.requestedById === user.id
    : doc.letterId || doc.assetId ? can(user, "admin-affairs", "VIEW")
    : doc.intakeId ? can(user, "requests", "VIEW") // مرفق طلب خدمة إلكتروني لم يُحوَّل بعد
    : can(user, "clients", "VIEW");
  if (!allowed) return new Response("غير مسموح", { status: 403 });

  const data = await readStoredFile(doc.storageKey).catch(() => null);
  if (!data) return new Response("الملف غير موجود على الخادم", { status: 404 });

  const download = new URL(req.url).searchParams.has("download");
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Length": String(data.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
