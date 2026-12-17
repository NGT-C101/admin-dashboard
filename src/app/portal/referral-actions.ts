"use server";

// بوابة العميل: ترشيح منشأة أو شخص لبرنامج الإحالة (يصل لمدير حساب العميل أو مديري العملاء)
import { revalidatePath } from "next/cache";
import { portalClient, portalHref } from "@/lib/client-portal";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { notify, sectionUsers } from "@/lib/notifications";
import { localizeResult } from "@/lib/portal-i18n";
import { getReferralPolicy } from "@/lib/referrals";
import { DAY_MS } from "@/lib/time";

const BAD = "الرابط غير صالح أو أُوقف. يسعدنا تواصلكم معنا مباشرة.";
const DAILY = 5;

async function portalReferImpl(_p: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get("portal") ?? "");
  const client = await portalClient(token);
  if (!client) return { error: BAD };
  if (!(await getReferralPolicy(db)).enabled) return { error: "برنامج الترشيح متوقف حالياً." };
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
  const company = String(fd.get("company") ?? "").trim().slice(0, 150) || null;
  const phone = String(fd.get("phone") ?? "").replace(/[\s-]/g, "").slice(0, 20) || null;
  const note = String(fd.get("note") ?? "").trim().slice(0, 500) || null;
  if (name.length < 3) return { error: "يرجى كتابة اسم المرشَّح" };
  if (phone && !/^\+?\d{8,15}$/.test(phone)) return { error: "رقم الجوال غير صحيح" };
  if (!phone && !company) return { error: "يرجى كتابة رقم الجوال أو اسم المنشأة" };
  if (fd.get("agree") !== "on") return { error: "يرجى تأكيد موافقة المرشَّح على التواصل" };
  const recent = await db.referralLead.count({ where: { referrerId: client.id, byClient: true, createdAt: { gte: new Date(Date.now() - DAY_MS) } } });
  if (recent >= DAILY) return { error: "تم بلوغ الحد اليومي للترشيحات. شكراً لكم." };
  await db.referralLead.create({ data: { referrerId: client.id, name, company, phone, note, byClient: true } });
  await notify({
    to: client.accountManagerId ? [client.accountManagerId] : await sectionUsers("clients", "MANAGE"), actorId: null,
    kind: "CLIENT", href: "/clients/referrals", title: `ترشيح جديد من العميل ${client.name}`, body: company ?? name,
  });
  revalidatePath(portalHref(token, "/referrals"));
  revalidatePath("/clients/referrals");
  return { success: "شكراً لترشيحكم! سيتواصل فريقنا معه، وتتابعون الحالة من هنا." };
}

export async function portalRefer(p: FormState, fd: FormData): Promise<FormState> {
  return localizeResult(await portalReferImpl(p, fd));
}
