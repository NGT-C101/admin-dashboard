// بوابة العميل: طلب خدمة جديدة مع المستندات، ومتابعة حالة الطلبات السابقة
import Link from "next/link";
import { Send } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { submitIntake } from "@/app/request/actions";
import ServicePicker from "@/components/portal/ServicePicker";
import { portalClient, portalHref, portalTxWhere, portalWallets } from "@/lib/client-portal";
import { DOC_TYPE_LABELS } from "@/lib/documents";
import { riyadhToday } from "@/lib/time";
import { db } from "@/lib/db";
import { portalT } from "@/lib/portal-i18n";
import { INTAKE_MAX_FILES, INTAKE_STATUS, intakeNumber } from "@/lib/intake";

export async function generateMetadata() { return { title: (await portalT()).t.titles.request }; }

const input = "w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-sm";

export default async function PortalRequest({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ co?: string; renew?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const client = await portalClient(token);
  if (!client) return null;
  const { t: T, f } = await portalT();
  const t = T.req;
  const companies = client.companies;
  const [services, intakes] = await Promise.all([
    db.serviceType.findMany({ where: { active: true }, orderBy: [{ govEntity: { order: "asc" } }, { name: "asc" }], select: { id: true, name: true, requiredDocs: true, govEntity: { select: { name: true } } } }),
    db.txIntake.findMany({ where: { clientId: client.id }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, number: true, serviceName: true, status: true, note: true, createdAt: true, transactionId: true } }),
  ]);
  const ids = intakes.map((i) => i.transactionId).filter((x): x is string => !!x);
  // المعاملات السرية لا تظهر في البوابة
  const visible = new Set((await db.transaction.findMany({ where: { id: { in: ids }, ...portalTxWhere(client.id) }, select: { id: true } })).map((t) => t.id));
  const docLabel = (d: keyof typeof DOC_TYPE_LABELS) => (T.docs ?? DOC_TYPE_LABELS)[d];
  const groups = Object.entries(Object.groupBy(services, (s) => s.govEntity?.name ?? t.general))
    .map(([g, list]) => [g, list!.map((s) => ({ id: s.id, name: s.name, docs: s.requiredDocs.map(docLabel) }))] as [string, { id: string; name: string; docs: string[] }[]]);
  // «اطلبوا منا التجديد» من بطاقة ترخيص: المنشأة والخدمة ونص الطلب جاهزة
  const preCo = companies.find((c) => c.id === sp.co) ?? null;
  let preService = "", preDetails = "";
  if (preCo && sp.renew) {
    const card = (await portalWallets([preCo.id], riyadhToday()))[0]?.w.cards.find((c) => c.key === sp.renew);
    if (card) {
      preDetails = T.lic.renewDetails(T.licTitle(card.key, card.title), preCo.name);
      // أول كلمة مفتاحية بالترتيب (الأدق أولاً، مثل «تجديد رخصة نشاط تجاري» قبل «رخصة نشاط»)
      for (const k of card.services) { const hit = services.find((s) => s.name.includes(k)); if (hit) { preService = hit.id; break; } }
    }
  }

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <div>
        <h1 className="text-xl font-bold">{t.title}</h1>
        <p className="mt-1 text-sm text-neutral-600">{t.intro}</p>
      </div>
      <ActionForm action={submitIntake} pendingLabel={T.sending} submitLabel={t.send} className="space-y-3">
        <input type="hidden" name="portal" value={token} />
        {companies.length > 0 && (
          <label className="block space-y-1 text-sm"><span>{t.company}</span>
            <select name="companyId" defaultValue={preCo?.id ?? (companies.length === 1 ? companies[0].id : "")} className={input}>
              <option value="">{t.noCompany}</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <ServicePicker groups={groups} label={t.service} otherLabel={t.other} hint={t.needDocs} defaultValue={preService} className={input} />
        <input name="serviceOther" maxLength={150} placeholder={t.otherPh} className={input} aria-label={t.otherAria} />
        <label className="block space-y-1 text-sm"><span>{t.details}</span>
          <textarea name="details" required minLength={10} maxLength={2000} rows={4} placeholder={t.detailsPh} defaultValue={preDetails} className={input} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-sm"><span>{t.contact}</span><input name="contactName" required maxLength={100} className={input} /></label>
          <label className="block space-y-1 text-sm"><span>{t.phone}</span><input name="contactPhone" inputMode="tel" dir="ltr" maxLength={20} placeholder="05xxxxxxxx" className={input} /></label>
        </div>
        <label className="block space-y-1 text-sm"><span>{t.files(INTAKE_MAX_FILES)}</span>
          <input type="file" name="files" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="block w-full text-sm file:me-3 file:rounded-lg file:border-0 file:bg-[#0d1a3d] file:px-3 file:py-2 file:text-white" />
        </label>
        <p className="flex items-center gap-1 text-[11px] text-neutral-500"><Send size={12} /> {t.filesHint}</p>
      </ActionForm>

      {intakes.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">{t.prev}</h2>
          <ul className="space-y-2">
            {intakes.map((i) => {
              const txId = i.transactionId && visible.has(i.transactionId) ? i.transactionId : null;
              return (
                <li key={i.id} className="rounded-xl border border-neutral-200 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <b>{i.serviceName}</b>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] ring-1 ${INTAKE_STATUS[i.status].cls}`}>{t.status[i.status]}</span>
                  </div>
                  <p className="text-[11px] text-neutral-500"><bdi dir="ltr">{intakeNumber(i.number)}</bdi> · {f.dateTime(i.createdAt)}</p>
                  {i.status === "REJECTED" && i.note && <p className="mt-1 text-xs text-rose-700">{i.note}</p>}
                  {txId && <Link href={portalHref(token, `/tx/${txId}`)} className="mt-1 inline-block text-xs font-semibold text-[#0d1a3d] underline">{t.follow}</Link>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
