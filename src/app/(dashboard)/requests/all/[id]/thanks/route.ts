// رسالة شكر بعد الإنجاز: تُنشئ رابط التقييم إن لم يوجد ثم تفتح واتساب برسالة جاهزة يراجعها الموظف ويرسلها بنفسه
import { NextResponse } from "next/server";
import { getApiUser, isCrossSiteRequest } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSendSurvey, ensureTxSurvey, surveyUrl, surveyWhatsapp } from "@/lib/surveys";
import { canSeeTx } from "@/lib/transactions";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getApiUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  if (isCrossSiteRequest(req)) return new NextResponse("طلب غير مسموح", { status: 403 });
  const { id } = await params;
  const back = NextResponse.redirect(new URL(`/requests/all/${id}`, req.url));
  const tx = await db.transaction.findUnique({
    where: { id },
    select: { id: true, number: true, title: true, confidential: true, assigneeId: true, stage: { select: { kind: true } }, participants: { select: { userId: true } }, company: { select: { client: { select: { name: true, phone: true } } } } },
  });
  if (!tx || !canSeeTx(user, tx) || !canSendSurvey(user) || tx.stage.kind !== "DONE") return back;
  await ensureTxSurvey(tx.id, user.id);
  const s = await db.survey.findUnique({ where: { transactionId: tx.id }, select: { id: true, token: true, status: true, sentAt: true } });
  if (!s || s.status !== "PENDING") return back;
  const link = surveyWhatsapp(tx.company.client.phone, { clientName: tx.company.client.name, url: await surveyUrl(s.token), txTitle: tx.title, txNo: tx.number });
  if (!link) return back;
  if (!s.sentAt) await db.survey.update({ where: { id: s.id }, data: { sentAt: new Date() } });
  return NextResponse.redirect(link);
}
