// معاملات العميل: الجارية والمنتهية خلال آخر 12 شهراً
import Link from "next/link";
import { CheckCircle2, FileSignature, FileUp, Hourglass, XCircle } from "lucide-react";
import { portalClient, portalHref, portalTxWhere } from "@/lib/client-portal";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import { portalT } from "@/lib/portal-i18n";
import { validDocTypesByCompany } from "@/lib/client-service";
import { DAY_MS, riyadhToday } from "@/lib/time";

// حلقة تقدّم صغيرة بجانب كل معاملة (شكل التطبيقات)
function PtRing({ pct, label }: { pct: number | null; label: string }) {
  if (pct === null) return null;
  const r = 19, c = 2 * Math.PI * r;
  return (
    <span className="pt-ring" role="img" aria-label={`${label}: ${pct}%`}>
      <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
        <circle cx="24" cy="24" r={r} fill="none" stroke="#eef0f5" strokeWidth="5" />
        <circle cx="24" cy="24" r={r} fill="none" stroke={pct === 100 ? "#0e9f7e" : "#d4a548"} strokeWidth="5" strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 24 24)" className="pt-ring-arc" style={{ ["--len" as string]: `${c}` }} />
      </svg>
      <b>{pct}<small>%</small></b>
    </span>
  );
}

export async function generateMetadata() { return { title: (await portalT()).t.titles.transactions }; }

const TABS = [["open"], ["done"], ["cancelled"]] as const;

export default async function PortalTransactions({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ tab?: string; company?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const client = await portalClient(token);
  if (!client) return null;
  const { t: T, f } = await portalT();
  const t = T.tx;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "open";
  const company = client.companies.some((c) => c.id === sp.company) ? sp.company! : null;
  const yearAgo = new Date(riyadhToday().getTime() - 365 * DAY_MS);
  const base = { ...portalTxWhere(client.id), ...(company && { companyId: company }) };
  const kindOf = { open: "OPEN", done: "DONE", cancelled: "CANCELLED" } as const;
  const where = { ...base, stage: { kind: kindOf[tab as keyof typeof kindOf] }, ...(tab !== "open" && { updatedAt: { gte: yearAgo } }) };
  const [txs, counts] = await Promise.all([
    db.transaction.findMany({
      where, orderBy: tab === "open" ? [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }] : { updatedAt: "desc" }, take: 100,
      select: {
        id: true, number: true, title: true, dueDate: true, createdAt: true, updatedAt: true, waitingSince: true, companyId: true, serviceType: { select: { requiredDocs: true } },
        company: { select: { name: true } }, stage: { select: { id: true, name: true, readyForDelivery: true } }, steps: { select: { doneAt: true } },
        _count: { select: { approvals: { where: { status: "PENDING" } } } },
      },
    }),
    Promise.all(TABS.map(([k]) => db.transaction.count({ where: { ...base, stage: { kind: kindOf[k] }, ...(k !== "open" && { updatedAt: { gte: yearAgo } }) } }))),
  ]);
  // نسبة الإنجاز لكل معاملة (نفس منطق صفحة المعاملة): من خطوات العمل، وإلا من موقع المرحلة بين المراحل الجارية
  const openStages = tab === "open" ? await db.stage.findMany({ where: { kind: "OPEN" }, orderBy: { order: "asc" }, select: { id: true } }) : [];
  const pctOf = (x: (typeof txs)[number]) => {
    if (tab === "done") return 100;
    if (tab === "cancelled") return null;
    const d = x.steps.filter((s) => s.doneAt).length;
    if (x.steps.length) return Math.min(95, Math.round((d / x.steps.length) * 100));
    const i = openStages.findIndex((s) => s.id === x.stage.id);
    return Math.min(95, Math.round((Math.max(0, i) / Math.max(1, openStages.length)) * 100));
  };
  const today = riyadhToday();
  // المعاملات الجارية التي تنقصها مستندات مطلوبة للخدمة (استعلام واحد لكل المنشآت)
  const needDocs = new Set<string>();
  if (tab === "open") {
    const withReq = txs.filter((x) => x.serviceType?.requiredDocs.length && !x.waitingSince);
    if (withReq.length) {
      const have = await validDocTypesByCompany([...new Set(withReq.map((x) => x.companyId))]);
      for (const x of withReq) if (x.serviceType!.requiredDocs.some((d) => !(have[x.companyId] ?? []).includes(d))) needDocs.add(x.id);
    }
  }
  const q = (t: string, c: string | null) => `?tab=${t}${c ? `&company=${c}` : ""}`;

  return (
    <div className="space-y-5 p-5 sm:p-6">
      <h1 className="text-xl font-bold">{T.titles.transactions}</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="flex gap-1 rounded-xl bg-neutral-100 p-1">
          {TABS.map(([k], i) => (
            <Link key={k} role="tab" aria-selected={tab === k} href={q(k, company)} className={`rounded-lg px-3 py-1.5 text-sm ${tab === k ? "bg-white font-semibold shadow-sm" : "text-neutral-600"}`}>
              {t.tabs[k]} <span className="text-xs text-neutral-500">({counts[i]})</span>
            </Link>
          ))}
        </div>
        {client.companies.length > 1 && (
          <div className="flex flex-wrap gap-1 text-xs">
            <Link href={q(tab, null)} className={`rounded-full px-3 py-1 ring-1 ${!company ? "bg-[#0d1a3d] text-white ring-[#0d1a3d]" : "ring-neutral-300"}`}>{t.allCompanies}</Link>
            {client.companies.map((c) => <Link key={c.id} href={q(tab, c.id)} className={`rounded-full px-3 py-1 ring-1 ${company === c.id ? "bg-[#0d1a3d] text-white ring-[#0d1a3d]" : "ring-neutral-300"}`}>{c.name}</Link>)}
          </div>
        )}
      </div>
      {tab !== "open" && <p className="text-xs text-neutral-500">{t.last12}</p>}

      {txs.length === 0 ? <p className="rounded-xl bg-neutral-50 p-6 text-center text-sm text-neutral-500">{t.empty}</p> : (
        <ul className="space-y-2">
          {txs.map((x) => {
            const late = tab === "open" && x.dueDate && x.dueDate < today && !x.waitingSince;
            return (
              <li key={x.id}>
                <Link href={portalHref(token, `/tx/${x.id}`)} className="block rounded-2xl border border-neutral-200 p-4 transition hover:border-[#d4a548] hover:shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <PtRing pct={pctOf(x)} label={T.tx.progress} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-neutral-500"><bdi dir="ltr">{txNumber(x.number)}</bdi> · {x.company.name}</p>
                      <p className="font-semibold">{x.title}</p>
                    </div>
                    <span className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${tab === "done" ? "bg-emerald-50 text-emerald-700" : tab === "cancelled" ? "bg-neutral-100 text-neutral-600" : "bg-amber-50 text-amber-900"}`}>
                      {tab === "done" ? <CheckCircle2 size={13} aria-hidden="true" /> : tab === "cancelled" ? <XCircle size={13} aria-hidden="true" /> : <span className={`pt-pulse ${x.stage.readyForDelivery ? "is-ready" : ""}`} aria-hidden="true" />}
                      {tab === "done" ? t.done : tab === "cancelled" ? t.cancelled : x.stage.readyForDelivery ? t.ready : x.stage.name}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                    {x._count.approvals > 0 && tab === "open" && <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900"><FileSignature size={12} aria-hidden="true" /> {t.needApproval}</span>}
                    {needDocs.has(x.id) && <span className="flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-900"><FileUp size={12} aria-hidden="true" /> {t.needDocs}</span>}
                    {x.waitingSince && tab === "open" && <span className="flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-900"><Hourglass size={12} aria-hidden="true" /> {t.waiting}</span>}
                    <span className="text-neutral-500">
                      {tab === "open" ? <>{t.started} {f.date(x.createdAt)}{x.dueDate && <> · {t.expected} {f.date(x.dueDate)}</>}{late && ` · ${t.soon}`}</> : <>{t.updated} {f.date(x.updatedAt)}</>}
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
