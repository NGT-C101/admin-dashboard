import { NextResponse, type NextRequest } from "next/server";
import { can, getApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { canSeeTx, visibleTxWhere } from "@/lib/transactions";

// معاينة سريعة عند المرور على رابط معاملة أو عميل — بيانات عامة فقط (بلا أرقام هواتف أو هويات أو مبالغ)، وبنفس صلاحيات الصفحة
const TX = /^\/requests\/all\/([a-z0-9]{20,40})$/;
const CL = /^\/clients\/directory\/([a-z0-9]{20,40})$/;

export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user || user.mustChangePassword) return NextResponse.json(null, { status: 401 });
  const href = req.nextUrl.searchParams.get("href") ?? "";
  const no = { headers: { "Cache-Control": "private, max-age=30" } };

  const t = href.match(TX);
  if (t) {
    if (!can(user, "requests")) return NextResponse.json(null, { status: 403 });
    const tx = await db.transaction.findUnique({
      where: { id: t[1] },
      select: {
        number: true, title: true, confidential: true, assigneeId: true, dueDate: true, waitingSince: true,
        participants: { select: { userId: true } }, stage: { select: { name: true, color: true, kind: true } },
        assignee: { select: { name: true } }, company: { select: { name: true } }, govEntity: { select: { name: true } },
      },
    });
    if (!tx || !canSeeTx(user, tx)) return NextResponse.json(null, { status: 404 });
    return NextResponse.json({
      kind: "tx", title: tx.title, no: txNumber(tx.number), stage: tx.stage.name, color: tx.stage.color,
      lines: [
        tx.company.name, tx.govEntity?.name ?? null,
        `المسؤول: ${tx.assignee?.name ?? "بلا مسؤول"}`,
        tx.stage.kind === "OPEN" ? (tx.waitingSince ? "بانتظار العميل" : tx.dueDate ? `الموعد: ${formatDate(tx.dueDate)}` : null) : null,
      ].filter(Boolean),
      late: tx.stage.kind === "OPEN" && !tx.waitingSince && !!tx.dueDate && tx.dueDate < new Date(),
      confidential: tx.confidential,
    }, no);
  }

  const c = href.match(CL);
  if (c) {
    if (!can(user, "clients")) return NextResponse.json(null, { status: 403 });
    const cl = await db.client.findUnique({
      where: { id: c[1] },
      select: { name: true, status: true, city: true, accountManager: { select: { name: true } }, _count: { select: { companies: true } } },
    });
    if (!cl) return NextResponse.json(null, { status: 404 });
    const open = await db.transaction.count({ where: { AND: [visibleTxWhere(user), { company: { clientId: c[1] }, stage: { kind: "OPEN" } }] } });
    return NextResponse.json({
      kind: "client", title: cl.name, stage: cl.status === "ACTIVE" ? "نشط" : cl.status === "LEAD" ? "محتمل" : "غير نشط", color: cl.status === "ACTIVE" ? "#0e9f7e" : "#93a0bb",
      lines: [
        `${cl._count.companies} ${cl._count.companies === 1 ? "شركة" : "شركات"} · ${open} معاملة جارية`,
        cl.accountManager ? `مسؤول الحساب: ${cl.accountManager.name}` : null,
        cl.city,
      ].filter(Boolean),
    }, no);
  }
  return NextResponse.json(null, { status: 404 });
}
