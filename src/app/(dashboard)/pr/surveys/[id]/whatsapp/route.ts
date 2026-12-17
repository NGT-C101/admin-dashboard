// فتح رسالة واتساب الجاهزة للعميل مع رابط الاستبيان، وتسجيل وقت الإرسال
import { NextResponse } from "next/server";
import { getApiUser, isCrossSiteRequest } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSendSurvey, canViewSurvey, surveyUrl, surveyWhatsapp } from "@/lib/surveys";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getApiUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  if (isCrossSiteRequest(req)) return new NextResponse("طلب غير مسموح", { status: 403 });
  const { id } = await params;
  const s = await db.survey.findUnique({
    where: { id },
    include: {
      client: { select: { name: true, phone: true } },
      transaction: { select: { title: true, number: true, confidential: true, assigneeId: true, participants: { select: { userId: true } } } },
    },
  });
  if (!s || s.status !== "PENDING" || !canSendSurvey(user) || !canViewSurvey(user, s)) return NextResponse.redirect(new URL(`/pr/surveys/${id}`, req.url));
  const link = surveyWhatsapp(s.client.phone, { clientName: s.client.name, url: await surveyUrl(s.token), txTitle: s.transaction?.title, txNo: s.transaction?.number });
  if (!link) return NextResponse.redirect(new URL(`/pr/surveys/${id}?nophone=1`, req.url));
  if (!s.sentAt) await db.survey.update({ where: { id }, data: { sentAt: new Date() } });
  return NextResponse.redirect(link);
}
