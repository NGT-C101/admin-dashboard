// بوابة العميل: نص العقد وتوقيعه إلكترونياً
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck } from "lucide-react";
import { contractNumber } from "@/components/ContractsTable";
import PrintButton from "@/components/PrintButton";
import ContractDocument, { contractValues } from "@/components/contracts/ContractDocument";
import PortalSignForm from "@/components/portal/PortalSignForm";
import SignatureRecord from "@/components/portal/SignatureRecord";
import { portalClient, portalHref } from "@/lib/client-portal";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { portalT } from "@/lib/portal-i18n";
import { portalSignContract } from "../../../../sign-actions";

export async function generateMetadata() { return { title: (await portalT()).t.titles.agreements }; }

export default async function PortalContract({ params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const c = await db.contract.findFirst({
    where: { id, clientId: client.id, OR: [{ signRequestedAt: { not: null }, cancelledAt: null }, { clientSignedAt: { not: null } }] },
    include: { client: true, company: true, signatures: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!c?.content) notFound();
  const { t: T, f } = await portalT();
  const t = T.agr;
  const profile = await getCompanyProfile();
  const sig = c.signatures[0];
  const open = !c.clientSignedAt && !!c.signRequestedAt && !c.cancelledAt;

  return (
    <div className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={portalHref(token, "/agreements")} className="text-sm font-semibold text-[#0d1a3d] hover:underline">{t.back}</Link>
        <PrintButton label={t.print} />
      </div>
      <header className="space-y-1">
        <p className="text-xs text-neutral-500">{t.contract} · <span dir="ltr">{contractNumber(c.number)}</span>{c.company && ` · ${c.company.name}`}</p>
        <h1 className="font-display text-xl font-bold text-[#0d1a3d]">{c.title}</h1>
        <p className="text-sm text-neutral-600">
          {t.period}: {t.from} {f.date(c.startDate)} {c.endDate ? `${t.to} ${f.date(c.endDate)}` : `· ${t.open_}`}
          {c.value != null && <> · {t.value}: <b>{f.sar(c.value)}</b>{c.type === "MONTHLY" && ` ${t.monthly}`}</>}
        </p>
        {c.approvedAt && <p className="flex items-center gap-1 text-xs font-semibold text-emerald-700"><BadgeCheck size={14} aria-hidden="true" /> معتمد وموقّع من الطرف الأول</p>}
      </header>
      <article dir="rtl" className="rounded-2xl border border-neutral-200 bg-white p-5">
        <ContractDocument c={c} profile={profile} values={contractValues(c, profile)} />
      </article>
      {sig && <SignatureRecord s={sig} when={f.dateTime(sig.createdAt)} l={t} />}
      {open && (
        <section className="rounded-2xl border-2 border-[#d4a548]/60 bg-[#fffdf7] p-4 print:hidden">
          <PortalSignForm action={portalSignContract} portal={token} id={c.id}
            l={{ decide: t.decide, yes: t.signC, no: t.declineC, name: t.name, role: t.role, draw: t.draw, clear: t.clear, drawHint: t.drawHint, reason: t.reason, note: t.note, consent: t.consent, submit: t.submit, sending: T.sending }} />
        </section>
      )}
    </div>
  );
}
