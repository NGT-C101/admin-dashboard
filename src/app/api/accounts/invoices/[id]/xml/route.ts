import { NextResponse } from "next/server";
import { can, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { invoiceNumber } from "@/lib/invoices";

// تنزيل مستند الفاتورة الإلكترونية (المعتمد من «فاتورة» أو المُرسَل ما لم يُعتمد)
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || !can(user, "accounts", "VIEW")) return new NextResponse("غير مصرح", { status: 403 });
  const { id } = await params;
  const inv = await db.invoice.findUnique({ where: { id }, select: { kind: true, number: true, status: true, zatcaXml: true, zatcaStatus: true } });
  if (!inv?.zatcaXml || inv.status !== "ISSUED") return new NextResponse("غير موجود", { status: 404 });
  const name = `${invoiceNumber(inv.kind, inv.number)}${inv.zatcaStatus === "CLEARED" ? "" : "-pending"}.xml`;
  return new NextResponse(inv.zatcaXml, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
