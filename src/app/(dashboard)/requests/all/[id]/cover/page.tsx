import { randomBytes } from "node:crypto";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import { requireSection } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, txNumber } from "@/lib/format";
import { qrSvg } from "@/lib/letters";
import { PRIORITY_LABELS, canSeeTx } from "@/lib/transactions";

export const metadata = { title: "غلاف ملف المعاملة" };

// غلاف يُطبع ويُلصق على الملف الورقي: رمز QR يفتح صفحة تحقق عامة (كالخطابات) منها رابط المعاملة للموظفين
export default async function TxCoverPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSection("requests");
  const { id } = await params;
  const tx = await db.transaction.findUnique({
    where: { id },
    include: {
      company: { select: { name: true, crNumber: true, client: { select: { name: true, phone: true } } } },
      serviceType: { select: { name: true, requiredDocs: true } }, govEntity: { select: { name: true } }, assignee: { select: { name: true } },
      participants: { select: { userId: true } }, steps: { orderBy: { order: "asc" }, select: { title: true, doneAt: true } },
      parent: { select: { number: true, title: true } },
      children: { orderBy: { createdAt: "asc" }, select: { number: true, title: true } },
      events: {
        where: { note: { not: null } }, orderBy: { createdAt: "asc" },
        select: { id: true, note: true, external: true, byClient: true, createdAt: true, user: { select: { name: true } }, stage: { select: { name: true } } },
      },
    },
  });
  if (!tx || !canSeeTx(user, tx)) notFound();
  const { headers } = await import("next/headers");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  // رمز التحقق يُنشأ مرة واحدة عند أول طباعة للغلاف
  let token = tx.verifyToken;
  if (!token) {
    token = randomBytes(16).toString("hex");
    await db.transaction.update({ where: { id: tx.id }, data: { verifyToken: token } });
  }
  const url = `${proto}://${host}/verify/tx/${token}`;
  const qr = await qrSvg(url);
  const rows: [string, React.ReactNode][] = [
    ["العميل", tx.company.client.name],
    ["الشركة", tx.company.name],
    ["السجل التجاري", tx.company.crNumber ? <span dir="ltr">{tx.company.crNumber}</span> : null],
    ["جوال العميل", tx.company.client.phone ? <span dir="ltr">{tx.company.client.phone}</span> : null],
    ["الجهة", tx.govEntity?.name],
    ["الخدمة", tx.serviceType?.name],
    ["المسؤول", tx.assignee?.name],
    ["الموعد المستهدف", tx.dueDate ? formatDate(tx.dueDate) : null],
    ["الأولوية", tx.priority !== "NORMAL" ? PRIORITY_LABELS[tx.priority] : null],
    ["تاريخ الفتح", formatDate(tx.createdAt)],
  ];

  return (
    <div className="space-y-4">
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
        <Link href={`/requests/all/${tx.id}`} className="link text-sm">→ العودة إلى المعاملة</Link>
        <PrintButton />
      </div>
      <p className="print:hidden text-xs text-navy-200">اطبع الغلاف وضعه على الملف الورقي. تصوير الرمز بالجوال يفتح صفحة التحقق من الملف (مثل الخطابات)، ومنها يفتح الموظف المعاملة على المنصة.</p>
      <article className="mx-auto max-w-3xl bg-white p-8 text-ink shadow-sm print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b-4 border-navy-800 pb-4">
          <div className="min-w-0 space-y-2">
            <p className="text-sm text-neutral-500">ملف معاملة{tx.confidential && " — سرية"}</p>
            <p className="text-5xl font-extrabold text-navy-900" dir="ltr">{txNumber(tx.number)}</p>
            <h1 className="text-2xl font-bold">{tx.title}</h1>
            {tx.parent && <p className="text-sm">فرعية من <b dir="ltr">{txNumber(tx.parent.number)}</b> — {tx.parent.title}</p>}
          </div>
          <div className="shrink-0 text-center">
            <div className="size-40 [&>svg]:size-full" aria-label="رمز QR للتحقق من ملف المعاملة" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="mt-1 text-[10px] text-neutral-500">امسح للتحقق من الملف</p>
          </div>
        </header>
        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 text-base">
          {rows.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="border-b border-neutral-100 pb-2"><dt className="text-xs text-neutral-500">{k}</dt><dd className="font-semibold">{v}</dd></div>
          ))}
        </dl>
        {tx.steps.length > 0 && (
          <section className="mt-6">
            <h2 className="mb-2 font-bold text-navy-900">خطوات العمل</h2>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
              {tx.steps.map((s, i) => <li key={i} className="flex items-center gap-2"><span className="inline-block size-4 shrink-0 border-2 border-navy-800 text-center text-[10px] leading-3">{s.doneAt ? "✓" : ""}</span>{s.title}</li>)}
            </ul>
          </section>
        )}
        {tx.children.length > 0 && (
          <section className="mt-6">
            <h2 className="mb-2 font-bold text-navy-900">المعاملات الفرعية</h2>
            <ul className="space-y-1 text-sm">{tx.children.map((c) => <li key={c.number}><b dir="ltr">{txNumber(c.number)}</b> — {c.title}</li>)}</ul>
          </section>
        )}
        <section className="mt-6">
          <h2 className="mb-2 font-bold text-navy-900">ملاحظات{tx.events.length > 0 && <span className="ms-2 text-xs font-normal text-neutral-500">جميع تعليقات المعاملة ({tx.events.length})</span>}</h2>
          {tx.events.length > 0 && (
            <ol className="mb-4 divide-y divide-neutral-200 text-sm">
              {tx.events.map((e) => (
                <li key={e.id} className="break-inside-avoid py-2">
                  <p className="text-xs text-neutral-500">
                    <b className="text-neutral-700">{e.byClient ? "العميل (رابط المتابعة)" : e.user.name}</b> · {formatDateTime(e.createdAt)}
                    {e.stage && <> · إلى «{e.stage.name}»</>}{e.external && !e.byClient && " · موجّه للعميل"}
                  </p>
                  <p className="whitespace-pre-line">{e.note}</p>
                </li>
              ))}
            </ol>
          )}
          <div className="space-y-6">{[0, 1, 2].map((i) => <div key={i} className="border-b border-dashed border-neutral-300" />)}</div>
        </section>
        <footer className="mt-8 flex items-center justify-between border-t border-neutral-200 pt-3 text-xs text-neutral-500">
          <Image src={BRAND.logoOnLight} alt={BRAND.short} width={100} height={56} className="h-auto w-20" />
          <span>{BRAND.company}</span>
        </footer>
      </article>
    </div>
  );
}
