// بوابة العميل: العروض والعقود — ما ينتظر اعتمادكم أو توقيعكم، والسابق
import Link from "next/link";
import { CheckCircle2, FileSignature, FileText, XCircle } from "lucide-react";
import { portalClient, portalHref } from "@/lib/client-portal";
import { db } from "@/lib/db";
import { portalT } from "@/lib/portal-i18n";
import { quoteNumber } from "@/lib/quotes";
import { contractNumber } from "@/components/ContractsTable";
import { DAY_MS, riyadhToday } from "@/lib/time";

export async function generateMetadata() { return { title: (await portalT()).t.titles.agreements }; }

type Item = { key: string; kind: "q" | "c"; id: string; code: string; title: string; amount: string | null; sub: string; pending: boolean; state?: "ok" | "no" | "off"; at: Date };

export default async function PortalAgreements({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const { t: T, f } = await portalT();
  const t = T.agr;
  const today = riyadhToday();
  const since = new Date(Date.now() - 365 * DAY_MS);
  const [quotes, contracts] = await Promise.all([
    db.quote.findMany({
      where: { clientId: client.id, status: { in: ["SENT", "ACCEPTED", "REJECTED"] }, OR: [{ status: "SENT" }, { decidedAt: { gte: since } }] },
      orderBy: { createdAt: "desc" }, take: 50,
      select: { id: true, number: true, title: true, total: true, status: true, validUntil: true, decidedAt: true, sentAt: true, createdAt: true },
    }),
    db.contract.findMany({
      where: { clientId: client.id, OR: [{ signRequestedAt: { not: null }, cancelledAt: null }, { clientSignedAt: { gte: since } }] },
      orderBy: { createdAt: "desc" }, take: 50,
      select: { id: true, number: true, title: true, value: true, type: true, signRequestedAt: true, clientSignedAt: true, startDate: true },
    }),
  ]);
  const items: Item[] = [
    ...quotes.map((q): Item => {
      const expired = q.status === "SENT" && q.validUntil < today;
      return {
        key: `q${q.id}`, kind: "q", id: q.id, code: quoteNumber(q.number), title: q.title, amount: f.sar(q.total),
        sub: q.status === "SENT" ? (expired ? t.expired : `${t.validUntil} ${f.date(q.validUntil)}`) : `${q.status === "ACCEPTED" ? t.st.ACCEPTED : t.st.REJECTED} · ${f.date(q.decidedAt)}`,
        pending: q.status === "SENT" && !expired, state: q.status === "ACCEPTED" ? "ok" : q.status === "REJECTED" ? "no" : expired ? "off" : undefined,
        at: q.sentAt ?? q.createdAt,
      };
    }),
    ...contracts.map((c): Item => ({
      key: `c${c.id}`, kind: "c", id: c.id, code: contractNumber(c.number), title: c.title,
      amount: c.value != null ? `${f.sar(c.value)}${c.type === "MONTHLY" ? ` ${t.monthly}` : ""}` : null,
      sub: c.clientSignedAt ? `${t.st.SIGNED} · ${f.date(c.clientSignedAt)}` : `${t.period}: ${f.date(c.startDate)}`,
      pending: !c.clientSignedAt, state: c.clientSignedAt ? "ok" : undefined, at: c.clientSignedAt ?? c.signRequestedAt ?? c.startDate,
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  const pending = items.filter((i) => i.pending), past = items.filter((i) => !i.pending);

  const Row = ({ i }: { i: Item }) => (
    <li>
      <Link href={portalHref(token, `/agreements/${i.kind}/${i.id}`)} className="flex items-center gap-3 rounded-2xl border border-neutral-200 p-4 transition hover:border-[#d4a548] hover:bg-[#fbf6ea]">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#0d1a3d] text-[#e7cf95]" aria-hidden="true">{i.kind === "q" ? <FileText size={18} /> : <FileSignature size={18} />}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-neutral-500">{i.kind === "q" ? t.quote : t.contract} · <span dir="ltr">{i.code}</span></span>
          <b className="block truncate text-[#0d1a3d]">{i.title}</b>
          <span className="flex items-center gap-1 text-xs text-neutral-600">
            {i.state === "ok" && <CheckCircle2 size={13} className="text-emerald-600" aria-hidden="true" />}
            {i.state === "no" && <XCircle size={13} className="text-rose-600" aria-hidden="true" />}
            {i.sub}
          </span>
        </span>
        <span className="shrink-0 text-end">
          {i.amount && <b className="block text-sm text-[#0d1a3d]">{i.amount}</b>}
          {i.pending && <span className="mt-1 inline-block rounded-full bg-[#d4a548] px-2.5 py-0.5 text-xs font-bold text-[#0d1a3d]">{t.open}</span>}
        </span>
      </Link>
    </li>
  );

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <div>
        <h1 className="font-display text-xl font-bold text-[#0d1a3d]">{t.title}</h1>
        <p className="text-sm text-neutral-600">{t.intro}</p>
      </div>
      <section className="space-y-2">
        <h2 className="font-bold text-[#0d1a3d]">{t.pending}</h2>
        {pending.length ? <ul className="space-y-2">{pending.map((i) => <Row key={i.key} i={i} />)}</ul> : <p className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">{t.none}</p>}
      </section>
      <section className="space-y-2">
        <h2 className="font-bold text-[#0d1a3d]">{t.history}</h2>
        {past.length ? <ul className="space-y-2">{past.map((i) => <Row key={i.key} i={i} />)}</ul> : <p className="text-sm text-neutral-500">{t.noHistory}</p>}
      </section>
    </div>
  );
}
