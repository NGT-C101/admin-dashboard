// بوابة العميل: تفاصيل عرض السعر واعتماده أو الاعتذار عنه
import Link from "next/link";
import { notFound } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import PortalSignForm from "@/components/portal/PortalSignForm";
import SignatureRecord from "@/components/portal/SignatureRecord";
import { portalClient, portalHref } from "@/lib/client-portal";
import { db } from "@/lib/db";
import { portalT } from "@/lib/portal-i18n";
import { quoteNumber } from "@/lib/quotes";
import { riyadhToday } from "@/lib/time";
import { portalDecideQuote } from "../../../../sign-actions";

export async function generateMetadata() { return { title: (await portalT()).t.titles.agreements }; }

export default async function PortalQuote({ params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const q = await db.quote.findFirst({
    where: { id, clientId: client.id, status: { in: ["SENT", "ACCEPTED", "REJECTED"] } },
    include: { items: { orderBy: { order: "asc" } }, company: { select: { name: true } }, signatures: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!q) notFound();
  const { t: T, f } = await portalT();
  const t = T.agr;
  const sig = q.signatures[0];
  const open = q.status === "SENT" && q.validUntil >= riyadhToday();
  const cell = "px-3 py-2";

  return (
    <div className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={portalHref(token, "/agreements")} className="text-sm font-semibold text-[#0d1a3d] hover:underline">{t.back}</Link>
        <PrintButton label={t.print} />
      </div>
      <header>
        <p className="text-xs text-neutral-500">{t.quote} · <span dir="ltr">{quoteNumber(q.number)}</span>{q.company && ` · ${q.company.name}`}</p>
        <h1 className="font-display text-xl font-bold text-[#0d1a3d]">{q.title}</h1>
        <p className="text-sm text-neutral-600">{q.status === "SENT" && !open ? t.expired : `${t.validUntil} ${f.date(q.validUntil)}`}</p>
      </header>
      <div className="overflow-x-auto rounded-2xl border border-neutral-200">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-xs text-neutral-600">
            <tr><th className={`${cell} text-start`}>{t.item}</th><th className={`${cell} text-center`}>{t.qty}</th><th className={`${cell} hidden text-end sm:table-cell`}>{t.price}</th><th className={`${cell} text-end`}>{t.lineTotal}</th></tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {q.items.map((i) => (
              <tr key={i.id}><td className={`${cell} min-w-36`}>{i.description}</td><td className={`${cell} text-center`}>{Number(i.quantity)}</td><td className={`${cell} hidden text-end sm:table-cell`}>{f.sar(i.unitPrice)}</td><td className={`${cell} whitespace-nowrap text-end`}>{f.sar(i.lineTotal)}</td></tr>
            ))}
          </tbody>
          <tfoot className="text-sm">
            <tr className="border-t border-neutral-200"><td className="hidden sm:table-cell" /><td colSpan={2} className={`${cell} text-end text-neutral-600`}>{t.subtotal}</td><td className={`${cell} whitespace-nowrap text-end`}>{f.sar(q.subtotal)}</td></tr>
            <tr><td className="hidden sm:table-cell" /><td colSpan={2} className={`${cell} text-end text-neutral-600`}>{t.vat(String(Number(q.vatRate)))}</td><td className={`${cell} whitespace-nowrap text-end`}>{f.sar(q.vatAmount)}</td></tr>
            <tr className="bg-[#fbf6ea] font-bold text-[#0d1a3d]"><td className="hidden sm:table-cell" /><td colSpan={2} className={`${cell} text-end`}>{t.total}</td><td className={`${cell} whitespace-nowrap text-end`}>{f.sar(q.total)}</td></tr>
          </tfoot>
        </table>
      </div>
      {q.govFees != null && Number(q.govFees) > 0 && <p className="text-sm text-neutral-700">{t.govFees}: <b>{f.sar(q.govFees)}</b></p>}
      {q.paymentTerms && <p className="text-sm"><b>{t.terms}:</b> {q.paymentTerms}</p>}
      {q.notes && <div className="text-sm"><b>{t.notes}</b><p className="whitespace-pre-line text-neutral-700">{q.notes}</p></div>}

      {sig && <SignatureRecord s={sig} when={f.dateTime(sig.createdAt)} l={t} />}
      {open && (
        <section className="rounded-2xl border-2 border-[#d4a548]/60 bg-[#fffdf7] p-4 print:hidden">
          <PortalSignForm action={portalDecideQuote} portal={token} id={q.id}
            l={{ decide: t.decide, yes: t.accept, no: t.decline, name: t.name, role: t.role, draw: t.draw, clear: t.clear, drawHint: t.drawHint, reason: t.reason, note: t.note, consent: t.consent, submit: t.submit, sending: T.sending }} />
        </section>
      )}
    </div>
  );
}
