// بوابة العميل: محفظة تراخيص كل منشأة (السجل التجاري، البلدية، الزكاة، الضريبة…) وحالتها، ورفع وثيقة مجدّدة
import Link from "next/link";
import { CalendarClock, CheckCircle2, Clock, Download, Eye, FileUp, Hash, Inbox, RefreshCw, TriangleAlert } from "lucide-react";
import GovLogo from "@/components/clients/GovLogo";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { portalUploadDoc } from "@/app/portal/actions";
import { portalClient, portalHref, portalWallets } from "@/lib/client-portal";
import { DOC_TYPE_LABELS, docTypesFor } from "@/lib/documents";
import { portalT } from "@/lib/portal-i18n";
import { uploadTypeFor } from "@/lib/license-wallet";
import { riyadhToday } from "@/lib/time";

export async function generateMetadata() { return { title: (await portalT()).t.titles.licenses }; }

const TONE = {
  ok: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  soon: "bg-amber-50 text-amber-800 ring-amber-200",
  expired: "bg-rose-50 text-rose-700 ring-rose-200",
  missing: "bg-neutral-100 text-neutral-600 ring-neutral-200",
  na: "bg-neutral-100 text-neutral-600 ring-neutral-200",
} as const;

export default async function PortalLicenses({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ co?: string; type?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const client = await portalClient(token);
  if (!client) return null;
  const { t: T, f } = await portalT();
  const t = T.lic;
  const docLabel = (d: keyof typeof DOC_TYPE_LABELS) => (T.docs ?? DOC_TYPE_LABELS)[d];
  const today = riyadhToday();
  const wallets = await portalWallets(client.companies.map((c) => c.id), today);
  const types = docTypesFor("company").filter((t) => t !== "OTHER");
  // اختيار المنشأة والنوع مسبقاً عند الضغط على «رفع الوثيقة المجدّدة» من بطاقة
  const preCo = client.companies.find((c) => c.id === sp.co)?.id ?? (client.companies.length === 1 ? client.companies[0].id : "");
  const preType = sp.type && (types as string[]).includes(sp.type) ? sp.type : "CR";
  const docUrl = (id: string, dl = false) => portalHref(token, `/doc/${id}${dl ? "?download=1" : ""}`);
  const act = "flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#0d1a3d] ring-1 ring-neutral-200 hover:ring-[#d4a548]";

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <div>
        <h1 className="text-xl font-bold">{t.title}</h1>
        <p className="mt-1 text-sm text-neutral-600">{t.intro}</p>
      </div>
      {wallets.length === 0 && <p className="rounded-xl bg-neutral-50 p-6 text-center text-sm text-neutral-500">{t.noCos}</p>}

      {wallets.map(({ co, w, pendingOther }) => (
        <section key={co.id} className="space-y-3" aria-labelledby={`co-${co.id}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id={`co-${co.id}`} className="font-bold">{co.name}</h2>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700 ring-1 ring-emerald-200">{t.valid} {w.valid}</span>
              {w.soon > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800 ring-1 ring-amber-200">{t.soon} {w.soon}</span>}
              {w.expired > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700 ring-1 ring-rose-200">{t.expired} {w.expired}</span>}
            </div>
          </div>
          {w.cards.length === 0 ? <p className="rounded-xl bg-neutral-50 p-4 text-sm text-neutral-500">{t.noData}</p> : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {w.cards.map((c) => (
                <li key={c.key} className="flex gap-3 rounded-2xl border border-neutral-200 p-4">
                  <GovLogo gov={c.gov} size={40} />
                  <div className="min-w-0 flex-1 space-y-1 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <b>{T.licTitle(c.key, c.title)}</b>
                      {c.pending ? (
                        <span className="flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-xs text-sky-900 ring-1 ring-sky-200"><Inbox size={12} aria-hidden="true" /> {t.received}</span>
                      ) : (
                        <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ring-1 ${TONE[c.state]}`}>
                          {c.state === "ok" ? <CheckCircle2 size={12} aria-hidden="true" /> : c.state === "soon" ? <Clock size={12} aria-hidden="true" /> : <TriangleAlert size={12} aria-hidden="true" />}
                          {t.state[c.state]}
                        </span>
                      )}
                    </div>
                    {c.number && <div className="flex items-center gap-1 text-xs text-neutral-600"><Hash size={12} aria-hidden="true" /> <span dir="ltr">{c.number}</span></div>}
                    {c.expiryDate && (
                      <div className="flex items-center gap-1 text-xs text-neutral-600">
                        <CalendarClock size={12} aria-hidden="true" /> {t.expiresOn} {f.date(c.expiryDate)}
                        {c.daysLeft != null && <b className={c.daysLeft < 0 ? "text-rose-700" : c.daysLeft <= 60 ? "text-amber-800" : ""}> — {c.daysLeft < 0 ? t.expiredSince(-c.daysLeft) : t.left(c.daysLeft)}</b>}
                      </div>
                    )}
                    {c.pending && <p className="text-xs text-sky-900">{t.receivedOn(f.date(c.pending.createdAt))}</p>}
                    {(c.doc || (!c.pending && (c.state === "expired" || c.state === "soon"))) && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {c.doc && <a href={docUrl(c.doc.id)} target="_blank" rel="noopener" className={act}><Eye size={13} aria-hidden="true" /> {t.view}</a>}
                        {c.doc && <a href={docUrl(c.doc.id, true)} className={act}><Download size={13} aria-hidden="true" /> {t.download}</a>}
                        {!c.pending && (c.state === "expired" || c.state === "soon") && <>
                          <Link href={`?co=${co.id}&type=${uploadTypeFor(c.key)}#up-h`} className={act}><FileUp size={13} aria-hidden="true" /> {t.uploadRenewed}</Link>
                          <Link href={portalHref(token, `/request?co=${co.id}&renew=${encodeURIComponent(c.key)}`)} className={act}><RefreshCw size={13} aria-hidden="true" /> {t.askRenew}</Link>
                        </>}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {pendingOther.length > 0 && (
            <div className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900 ring-1 ring-sky-200">
              <b className="flex items-center gap-1.5"><Inbox size={15} aria-hidden="true" /> {t.pendingH}</b>
              <ul className="mt-1 space-y-0.5 text-xs">
                {pendingOther.map((d) => <li key={d.id}>{docLabel(d.type)} — {f.date(d.createdAt)}</li>)}
              </ul>
            </div>
          )}
        </section>
      ))}

      {client.companies.length > 0 && (
        <section className="scroll-mt-20 space-y-3 rounded-2xl border border-[#0d1a3d]/20 p-4" aria-labelledby="up-h">
          <h2 id="up-h" className="flex scroll-mt-20 items-center gap-2 font-bold"><FileUp size={18} aria-hidden="true" /> {t.upload}</h2>
          <p className="text-sm text-neutral-600">{t.uploadIntro}</p>
          <ActionForm key={`${preCo}-${preType}`} action={portalUploadDoc} pendingLabel={T.sending} submitLabel={t.uploadBtn} className="space-y-3">
            <input type="hidden" name="portal" value={token} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm"><span className="mb-1 block">{t.company}</span>
                <select name="companyId" required defaultValue={preCo} className="input">
                  <option value="" disabled>{t.choose}</option>
                  {client.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label className="block text-sm"><span className="mb-1 block">{t.docType}</span>
                <select name="docType" defaultValue={preType} className="input">
                  {types.map((d) => <option key={d} value={d}>{docLabel(d)}</option>)}
                  <option value="OTHER">{docLabel("OTHER")}</option>
                </select>
              </label>
              <label className="block text-sm"><span className="mb-1 block">{t.newExpiry}</span><DateField lang={T.lang} name="expiresAt" /></label>
              <label className="block text-sm"><span className="mb-1 block">{t.note}</span><input name="note" maxLength={200} className="input" /></label>
              <label className="block text-sm sm:col-span-2"><span className="mb-1 block">{t.file}</span><input type="file" name="file" required accept="application/pdf,image/jpeg,image/png,image/webp" className="input" /></label>
            </div>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
