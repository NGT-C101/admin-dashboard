// بوابة العميل: «رشّح لنا» — برنامج الإحالة، الترشيحات السابقة وحالتها، والمكافآت
import { Gift, Send } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { portalRefer } from "@/app/portal/referral-actions";
import { portalClient } from "@/lib/client-portal";
import { db } from "@/lib/db";
import { portalT } from "@/lib/portal-i18n";
import { LEAD_STATUS_STYLES, REWARD_STATUS_STYLES, getReferralPolicy } from "@/lib/referrals";

export async function generateMetadata() { return { title: (await portalT()).t.titles.referrals }; }

const input = "w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-sm";

export default async function PortalReferrals({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const { lang, t: T, f } = await portalT();
  const t = T.refer;
  const [policy, leads, rewards] = await Promise.all([
    getReferralPolicy(db),
    db.referralLead.findMany({ where: { referrerId: client.id }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, name: true, company: true, status: true, createdAt: true } }),
    db.referralReward.findMany({ where: { referrerId: client.id }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, amount: true, status: true, createdAt: true, paidAt: true, referred: { select: { name: true } } } }),
  ]);
  const paidTotal = rewards.filter((r) => r.status === "PAID").reduce((s, r) => s + Number(r.amount), 0);
  const rewardText = policy.kind === "FIXED" ? f.sar(policy.value) : t.pct(String(policy.value), policy.maxReward > 0 ? f.sar(policy.maxReward) : null);

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <div className="rounded-2xl bg-[#0d1a3d] p-5 text-white">
        <div className="flex items-center gap-2 text-[#e7cf95]"><Gift size={20} aria-hidden="true" /><h1 className="font-display text-xl font-bold text-[#e7cf95]">{t.title}</h1></div>
        {/* النص من إعداد الشركة بالعربية؛ يظهر بالإنجليزية الوصف العام بدلاً منه */}
        <p className="mt-2 text-sm text-white/85">{lang === "en" ? t.steps[2] : policy.portalText}</p>
        {policy.enabled && (
          <p className="mt-3 inline-block rounded-full bg-[#d4a548] px-3 py-1 text-sm font-bold text-[#0d1a3d]">
            {t.reward(rewardText)}{policy.minPaid > 0 && <span className="font-normal"> — {t.rewardMin(f.sar(policy.minPaid))}</span>}
          </p>
        )}
      </div>

      {policy.enabled ? (
        <>
          <section className="space-y-2">
            <h2 className="font-bold text-[#0d1a3d]">{t.how}</h2>
            <ol className="grid gap-2 sm:grid-cols-3">
              {t.steps.map((s, i) => (
                <li key={i} className="flex gap-2 rounded-2xl border border-neutral-200 p-3 text-sm">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#fbf6ea] text-xs font-bold text-[#0d1a3d] ring-1 ring-[#d4a548]">{i + 1}</span>{s}
                </li>
              ))}
            </ol>
          </section>
          <section className="space-y-2">
            <h2 className="font-bold text-[#0d1a3d]">{t.form}</h2>
            <ActionForm action={portalRefer} pendingLabel={T.sending} submitLabel={t.send} className="space-y-3">
              <input type="hidden" name="portal" value={token} />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-sm"><span>{t.name}</span><input name="name" required minLength={3} maxLength={100} className={input} /></label>
                <label className="block space-y-1 text-sm"><span>{t.company}</span><input name="company" maxLength={150} className={input} /></label>
                <label className="block space-y-1 text-sm"><span>{t.phone}</span><input name="phone" inputMode="tel" dir="ltr" maxLength={20} placeholder="05xxxxxxxx" className={input} /></label>
                <label className="block space-y-1 text-sm"><span>{t.note}</span><input name="note" maxLength={500} className={input} /></label>
              </div>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="agree" required className="mt-1" /> {t.consent}</label>
              <p className="flex items-center gap-1 text-[11px] text-neutral-500"><Send size={12} aria-hidden="true" /> {T.footer}</p>
            </ActionForm>
          </section>
        </>
      ) : <p className="rounded-2xl bg-neutral-100 p-4 text-sm text-neutral-700">{t.off}</p>}

      <section className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-bold text-[#0d1a3d]">{t.rewards}</h2>
          {paidTotal > 0 && <span className="text-sm text-neutral-600">{t.total}: <b className="text-emerald-700">{f.sar(paidTotal)}</b></span>}
        </div>
        {rewards.length ? (
          <ul className="space-y-2">
            {rewards.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 rounded-2xl border border-neutral-200 p-3 text-sm">
                <span className="min-w-0">
                  <b className="block truncate">{t.forClient(r.referred.name)}</b>
                  <span className="text-xs text-neutral-500">{f.date(r.paidAt ?? r.createdAt)}</span>
                </span>
                <span className="shrink-0 text-end">
                  <b className="block text-[#0d1a3d]">{f.sar(r.amount)}</b>
                  <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] ring-1 ${REWARD_STATUS_STYLES[r.status]}`}>{t.rw[r.status]}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-neutral-500">{t.noRewards}</p>}
      </section>

      <section className="space-y-2">
        <h2 className="font-bold text-[#0d1a3d]">{t.mine}</h2>
        {leads.length ? (
          <ul className="space-y-2">
            {leads.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 rounded-2xl border border-neutral-200 p-3 text-sm">
                <span className="min-w-0">
                  <b className="block truncate">{l.name}{l.company && <span className="font-normal text-neutral-600"> — {l.company}</span>}</b>
                  <span className="text-xs text-neutral-500">{f.date(l.createdAt)}</span>
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ring-1 ${LEAD_STATUS_STYLES[l.status]}`}>{t.lead[l.status]}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-neutral-500">{t.none}</p>}
      </section>
    </div>
  );
}
