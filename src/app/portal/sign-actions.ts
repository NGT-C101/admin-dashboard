"use server";

// بوابة العميل: اعتماد عرض السعر أو الاعتذار عنه، وتوقيع العقد إلكترونياً (بالاسم والتوقيع المرسوم والإقرار)
// يُحفظ مع القرار: بصمة نص المستند وقت القرار، والوقت، وعنوان IP، ونوع المتصفح
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { portalClient, portalHref } from "@/lib/client-portal";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { notify, sectionUsers } from "@/lib/notifications";
import { contractHash, quoteHash, validSignatureImage } from "@/lib/portal-sign";
import { localizeResult } from "@/lib/portal-i18n";
import { afterQuoteAccepted } from "@/lib/quote-accept";
import { quoteNumber } from "@/lib/quotes";
import { riyadhToday } from "@/lib/time";

const GONE = "المستند غير موجود أو لم يعد متاحاً";
const DONE = "تم البت في هذا المستند مسبقاً";

type Parsed = { sign: boolean; name: string; title: string | null; note: string | null; image: string | null };
function parse(fd: FormData): Parsed | { error: string } {
  const sign = fd.get("decision") === "sign";
  const name = String(fd.get("signerName") ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
  const title = String(fd.get("signerTitle") ?? "").trim().slice(0, 80) || null;
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000) || null;
  if (name.length < 3) return { error: "يرجى كتابة الاسم الكامل للمفوَّض" };
  if (!sign) return note ? { sign, name, title, note, image: null } : { error: "يرجى توضيح سبب الاعتذار أو ملاحظاتكم" };
  const image = validSignatureImage(fd.get("signature"));
  if (!image) return { error: "يرجى رسم التوقيع في المربع" };
  if (fd.get("agree") !== "on") return { error: "يرجى تأكيد الإقرار" };
  return { sign, name, title, note, image };
}

async function requestMeta() {
  const h = await headers();
  return {
    ip: (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 64) || null,
    userAgent: (h.get("user-agent") ?? "").slice(0, 300) || null,
  };
}

async function staffFor(createdById: string, accountManagerId: string | null, section: "requests" | "clients") {
  const to = [createdById, accountManagerId].filter((x): x is string => !!x);
  return to.length ? to : await sectionUsers(section, "MANAGE");
}

async function decideQuoteImpl(_p: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get("portal") ?? "");
  const client = await portalClient(token);
  if (!client) return { error: GONE };
  const q = await db.quote.findFirst({ where: { id: String(fd.get("id") ?? ""), clientId: client.id, status: { in: ["SENT", "ACCEPTED", "REJECTED"] } }, include: { items: { orderBy: { order: "asc" } } } });
  if (!q) return { error: GONE };
  if (q.status !== "SENT") return { error: DONE };
  if (q.validUntil < riyadhToday()) return { error: "انتهت صلاحية العرض — يرجى التواصل معنا لتحديثه" };
  const d = parse(fd);
  if ("error" in d) return d;
  const now = new Date();
  // تحديث مشروط: لا يُسجَّل قراران على العرض نفسه
  const r = await db.quote.updateMany({
    where: { id: q.id, status: "SENT" },
    data: d.sign ? { status: "ACCEPTED", decidedAt: now } : { status: "REJECTED", decidedAt: now, rejectReason: `من بوابة العميل: ${d.note}`.slice(0, 1000) },
  });
  if (!r.count) return { error: DONE };
  await db.portalSignature.create({
    data: {
      clientId: client.id, quoteId: q.id, decision: d.sign ? "SIGNED" : "DECLINED", signerName: d.name, signerTitle: d.title,
      note: d.note, image: d.image, docHash: quoteHash(q), ...(await requestMeta()),
    },
  });
  if (d.sign) await afterQuoteAccepted(q.id, q.createdById);
  await notify({
    to: await staffFor(q.createdById, client.accountManagerId, "requests"), kind: "CLIENT", href: `/requests/quotes/${q.id}`,
    title: `${d.sign ? "اعتمد العميل" : "اعتذر العميل عن"} عرض السعر ${quoteNumber(q.number)} من البوابة`,
    body: d.sign ? `بواسطة ${d.name}${q.transactionId ? "" : " — يمكن تحويله إلى معاملة الآن"}` : `${d.name}: ${d.note}`,
  });
  revalidatePath(portalHref(token, "/agreements"));
  revalidatePath(`/requests/quotes/${q.id}`);
  revalidatePath("/requests/quotes");
  return { success: d.sign ? "شكراً لكم، تم اعتماد العرض وسيبدأ فريقنا الإجراءات." : "تم تسجيل ردكم، وسيتواصل معكم فريقنا قريباً." };
}

async function signContractImpl(_p: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get("portal") ?? "");
  const client = await portalClient(token);
  if (!client) return { error: GONE };
  const c = await db.contract.findFirst({ where: { id: String(fd.get("id") ?? ""), clientId: client.id, signRequestedAt: { not: null }, cancelledAt: null } });
  if (!c?.content) return { error: GONE };
  if (c.clientSignedAt) return { error: DONE };
  const d = parse(fd);
  if ("error" in d) return d;
  const now = new Date();
  if (d.sign) {
    const r = await db.contract.updateMany({ where: { id: c.id, clientSignedAt: null, signRequestedAt: { not: null } }, data: { clientSignedAt: now } });
    if (!r.count) return { error: DONE };
  } else {
    // الاعتذار يُنهي طلب التوقيع الحالي؛ يعدّل فريقنا العقد ثم يطلب التوقيع من جديد
    const r = await db.contract.updateMany({ where: { id: c.id, clientSignedAt: null, signRequestedAt: c.signRequestedAt }, data: { signRequestedAt: null } });
    if (!r.count) return { error: DONE };
  }
  await db.portalSignature.create({
    data: {
      clientId: client.id, contractId: c.id, decision: d.sign ? "SIGNED" : "DECLINED", signerName: d.name, signerTitle: d.title,
      note: d.note, image: d.image, docHash: contractHash(c), ...(await requestMeta()),
    },
  });
  await notify({
    to: await staffFor(c.createdById, client.accountManagerId, "clients"), kind: "CLIENT", href: `/clients/contracts/${c.id}`,
    title: d.sign ? `وقّع العميل العقد «${c.title}» من البوابة` : `لدى العميل ملاحظات على العقد «${c.title}» ولم يوقّعه`,
    body: d.sign ? `بواسطة ${d.name}` : `${d.name}: ${d.note}`,
  });
  revalidatePath(portalHref(token, "/agreements"));
  revalidatePath(`/clients/contracts/${c.id}`);
  return { success: d.sign ? "شكراً لكم، تم توقيع العقد وحُفظت نسخته الموقّعة." : "تم تسجيل ردكم، وسيتواصل معكم فريقنا قريباً." };
}

export async function portalDecideQuote(p: FormState, fd: FormData): Promise<FormState> {
  return localizeResult(await decideQuoteImpl(p, fd));
}
export async function portalSignContract(p: FormState, fd: FormData): Promise<FormState> {
  return localizeResult(await signContractImpl(p, fd));
}
