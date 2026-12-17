// فتح رسالة واتساب جاهزة لعميل (من قالب أو طلب مستندات ناقصة) وتسجيلها في سجل التواصل
import { NextResponse } from "next/server";
import { can, getApiUser, isCrossSiteRequest } from "@/lib/auth";
import { db } from "@/lib/db";
import { docReadiness, docsRequestText, messageVars, pickCompany, waText } from "@/lib/client-service";
import { renderTemplate } from "@/lib/client-service-labels";
import { BRAND } from "@/lib/brand";
import { getCompanyProfile } from "@/lib/company";
import { portalUrl } from "@/lib/portal";
import { RENEWAL_REMIND_PREFIX, remindable, renewalPlan, renewalReminderText } from "@/lib/renewals";

export async function GET(req: Request) {
  const user = await getApiUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  if (isCrossSiteRequest(req)) return new NextResponse("طلب غير مسموح", { status: 403 });
  const u = new URL(req.url).searchParams;
  const back = (q = "") => NextResponse.redirect(new URL(`/clients/messages${q}`, req.url));
  if (!can(user, "clients", "EDIT") && !can(user, "requests", "EDIT")) return back();
  const client = await db.client.findUnique({
    where: { id: u.get("c") ?? "" },
    select: {
      id: true, number: true, name: true, phone: true, phone2: true, city: true, portalToken: true, accountManager: { select: { name: true } },
      companies: { select: { id: true, name: true, crNumber: true, crExpiry: true, nitaqat: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!client) return back();
  const phone = u.get("p") === "2" ? client.phone2 : client.phone ?? client.phone2;
  const co = pickCompany(client, { cr: u.get("cr") ?? undefined, nitaqat: u.get("nq") ?? undefined }, u.get("co"));

  let body: string, summary: string;
  if (u.get("kind") === "renewals") {
    // تذكير العميل بكل ما يقترب انتهاؤه ولم تُفتح له معاملة (رسالة واحدة مجمّعة)
    const items = remindable(await renewalPlan({ clientId: client.id, pastDays: 90, months: 4 }));
    if (!items.length) return NextResponse.redirect(new URL(`/clients/directory/${client.id}?tab=renewals`, req.url));
    const profile = await getCompanyProfile();
    body = renewalReminderText({ clientName: client.name, items, sender: profile.legalName || BRAND.company, portal: client.portalToken ? await portalUrl(client.portalToken) : null });
    summary = `${RENEWAL_REMIND_PREFIX}: ${items.map((i) => i.title).join("، ")}`;
  } else if (u.get("kind") === "docs") {
    // طلب المستندات الناقصة لخدمة
    if (!co) return back();
    const svc = await db.serviceType.findUnique({ where: { id: u.get("s") ?? "" }, select: { name: true, requiredDocs: true } });
    if (!svc) return back();
    const items = (await docReadiness(co.id, svc.requiredDocs)).filter((x) => x.state !== "ok");
    if (!items.length) return NextResponse.redirect(new URL(`/clients/companies/${co.id}?tab=documents`, req.url));
    body = docsRequestText({ clientName: client.name, companyName: co.name, serviceName: svc.name, items });
    summary = `طلب مستندات ناقصة لخدمة «${svc.name}» (${co.name}): ${items.map((x) => x.label).join("، ")}`;
  } else {
    if (!can(user, "clients", "EDIT")) return back();
    const t = await db.messageTemplate.findUnique({ where: { id: u.get("t") ?? "" } });
    if (!t || !t.active) return back();
    body = renderTemplate(t.body, messageVars(client, co));
    summary = `رسالة واتساب من قالب «${t.title}»`;
    await db.messageTemplate.update({ where: { id: t.id }, data: { usedCount: { increment: 1 } } });
  }
  const link = waText(phone, body);
  if (!link) return back("?nophone=1");
  await db.interaction.create({ data: { clientId: client.id, companyId: co?.id, type: "WHATSAPP", summary: summary.slice(0, 1000), createdById: user.id } });
  return NextResponse.redirect(link);
}
