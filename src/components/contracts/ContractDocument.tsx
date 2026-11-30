// نص العقد بعد ملء الخانات — يُستخدم في المعاينة والطباعة
import type { Client, Company, Contract } from "@prisma/client";
import type { CompanyProfile } from "@/lib/company";
import { type Block, type ContractContent, type ContractVars, fill, fillValues, monthsBetween, toBlocks } from "@/lib/contract-doc";

type C = Contract & { client: Client; company: Company | null };

export function contractValues(c: C, p: CompanyProfile) {
  const content = c.content as ContractContent;
  const partyName = c.company ? (/^(شركة|مؤسسة)/.test(c.company.name) ? c.company.name : `شركة / ${c.company.name}`) : c.client.name;
  return fillValues({
    date: c.startDate,
    company: { contractName: p.contractName || p.legalName, crNumber: p.crNumber, city: p.city, repName: p.repName, repTitle: p.repTitle, phone: p.phone },
    partyName, partyCr: c.company?.crNumber ?? null,
    client: { name: c.client.name, nationalId: c.client.nationalId, phone: c.client.phone },
    value: c.value == null ? null : Number(c.value), months: monthsBetween(c.startDate, c.endDate),
    vars: (c.vars ?? {}) as ContractVars, clausesCount: content.clauses.length,
  });
}

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="space-y-2">
      {blocks.map((b, i) =>
        b.kind === "h" ? <p key={i} className="pt-1 font-bold text-navy-900">◆ {b.text}</p>
        : b.kind === "note" ? <p key={i} className="font-bold">{b.text}</p>
        : b.kind === "li" ? <p key={i} className="relative pr-5 before:absolute before:right-0 before:top-[0.7em] before:size-1.5 before:bg-ink before:content-['']">{b.text}</p>
        : <p key={i}>{b.text}</p>,
      )}
    </div>
  );
}

export default function ContractDocument({ c, profile, values }: { c: C; profile: CompanyProfile; values: Record<string, string> }) {
  const content = c.content as ContractContent;
  void profile;
  return (
    <div className="space-y-5 text-[15px] leading-8 text-ink">
      <h2 className="text-center text-lg font-bold underline underline-offset-8">{fill(content.title, values)}</h2>
      <Blocks blocks={toBlocks(fill(content.preamble, values))} />
      {content.clauses.map((cl, i) => (
        <section key={i} className="space-y-1 break-inside-avoid-page">
          <h3 className="font-bold text-navy-900"><span className="underline underline-offset-4">{fill(cl.title, values)}</span></h3>
          <Blocks blocks={toBlocks(fill(cl.body, values))} />
        </section>
      ))}
    </div>
  );
}
