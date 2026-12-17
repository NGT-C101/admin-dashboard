// برنامج الإحالة: الترشيحات الواردة من العملاء (البوابة أو يدوياً)، تحويلها إلى عملاء محتملين، ومكافآت المُحيلين
import Link from "next/link";
import { Gift, HandCoins, UserPlus, Users } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR } from "@/lib/format";
import { LEAD_STATUS_LABELS, LEAD_STATUS_STYLES, REWARD_STATUS_LABELS, REWARD_STATUS_STYLES, getReferralPolicy } from "@/lib/referrals";
import { addReferralLead, convertLead, decideReward, saveReferralPolicyAction, setLeadStatus } from "../referral-actions";

export const metadata = { title: "برنامج الإحالة" };

const Chip = ({ cls, children }: { cls: string; children: React.ReactNode }) => <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] ring-1 ${cls}`}>{children}</span>;

export default async function ReferralsPage({ searchParams }: { searchParams: Promise<{ lead?: string }> }) {
  const user = await requireSection("clients");
  const sp = await searchParams;
  const leadFilter = ["NEW", "CONTACTED", "CONVERTED", "DECLINED"].includes(sp.lead ?? "") ? sp.lead as "NEW" : null;
  const edit = can(user, "clients", "EDIT");
  const manage = can(user, "clients", "MANAGE");
  const decide = manage || can(user, "accounts", "MANAGE");
  const seeMoney = decide || can(user, "accounts");

  const [policy, leads, leadCounts, rewards, referred, clients] = await Promise.all([
    getReferralPolicy(db),
    db.referralLead.findMany({
      where: leadFilter ? { status: leadFilter } : { status: { in: ["NEW", "CONTACTED"] } }, orderBy: { createdAt: "desc" }, take: 100,
      select: { id: true, name: true, company: true, phone: true, note: true, status: true, byClient: true, createdAt: true, referrer: { select: { id: true, name: true } }, convertedClient: { select: { id: true, name: true } }, handledBy: { select: { name: true } } },
    }),
    db.referralLead.groupBy({ by: ["status"], _count: true }),
    db.referralReward.findMany({
      orderBy: [{ createdAt: "desc" }], take: 100,
      select: { id: true, amount: true, basis: true, status: true, note: true, createdAt: true, decidedAt: true, paidAt: true, referrer: { select: { id: true, name: true } }, referred: { select: { id: true, name: true } }, decidedBy: { select: { name: true } } },
    }),
    db.client.groupBy({ by: ["referredById"], where: { referredById: { not: null }, archivedAt: null }, _count: true }),
    edit ? db.client.findMany({ where: { archivedAt: null, status: { not: "LEAD" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : Promise.resolve([]),
  ]);
  const cnt = (s: string) => leadCounts.find((c) => c.status === s)?._count ?? 0;
  const sum = (s: string) => rewards.filter((r) => r.status === s).reduce((a, r) => a + Number(r.amount), 0);
  const topIds = [...referred].sort((a, b) => b._count - a._count).slice(0, 8);
  const names = new Map((await db.client.findMany({ where: { id: { in: topIds.map((t) => t.referredById!) } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  const totalReferred = referred.reduce((a, r) => a + r._count, 0);
  const rewardText = policy.kind === "FIXED" ? formatSAR(policy.value) : `${policy.value}% من مدفوعات العميل المُحال${policy.maxReward ? ` (بسقف ${formatSAR(policy.maxReward)})` : ""}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="برنامج الإحالة"
        subtitle={policy.enabled ? `المكافأة: ${rewardText} — تُستحق عندما تبلغ مدفوعات العميل المُحال ${formatSAR(policy.minPaid)}` : "البرنامج متوقف حالياً — لا يظهر للعملاء ولا تُرصد مكافآت جديدة"}
        crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "برنامج الإحالة" }]}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon={Users} label="عملاء مُحالون" value={<span className="nx-num">{totalReferred}</span>} hint={`من ${referred.length} عميل مُحيل`} />
        <Kpi icon={UserPlus} label="ترشيحات بانتظار التواصل" value={<span className="nx-num">{cnt("NEW")}</span>} hint={`تم التواصل: ${cnt("CONTACTED")} · تحوّلت: ${cnt("CONVERTED")}`} />
        <Kpi icon={Gift} label="مكافآت بانتظار الاعتماد" value={seeMoney ? formatSAR(sum("PENDING")) : <span className="nx-num">{rewards.filter((r) => r.status === "PENDING").length}</span>} tone="text-gold-300" />
        <Kpi icon={HandCoins} label="مكافآت صُرفت" value={seeMoney ? formatSAR(sum("PAID")) : <span className="nx-num">{rewards.filter((r) => r.status === "PAID").length}</span>} hint={seeMoney ? `معتمدة بانتظار الصرف: ${formatSAR(sum("APPROVED"))}` : undefined} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card overflow-hidden lg:col-span-2">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-5 py-3">
            <h2 className="font-bold text-navy-900">الترشيحات</h2>
            <nav className="flex flex-wrap gap-1 text-xs" aria-label="تصفية الترشيحات">
              {([[null, "المفتوحة"], ["NEW", "جديدة"], ["CONTACTED", "تم التواصل"], ["CONVERTED", "تحوّلت"], ["DECLINED", "لم تتم"]] as const).map(([k, l]) => (
                <Link key={l} href={k ? `?lead=${k}` : "?"} prefetch={false} aria-current={leadFilter === k ? "page" : undefined}
                  className={`rounded-full px-2.5 py-1 ring-1 ${leadFilter === k ? "bg-navy-900 text-white ring-navy-900" : "ring-neutral-200 hover:bg-neutral-50"}`}>{l}</Link>
              ))}
            </nav>
          </header>
          {leads.length === 0 ? <p className="p-6 text-center text-sm text-neutral-500">لا توجد ترشيحات هنا.</p> : (
            <ul className="divide-y divide-neutral-100">
              {leads.map((l) => (
                <li key={l.id} className="space-y-2 px-5 py-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <b className="text-navy-900">{l.name}</b>{l.company && <span className="text-neutral-600"> — {l.company}</span>}
                      {l.phone && <a href={`tel:${l.phone}`} dir="ltr" className="ms-2 text-xs text-neutral-600 hover:underline">{l.phone}</a>}
                      <p className="text-xs text-neutral-500">
                        رشّحه <Link href={`/clients/directory/${l.referrer.id}`} prefetch={false} className="link">{l.referrer.name}</Link>
                        {" · "}{l.byClient ? "من البوابة" : "سُجّل يدوياً"} · {formatDate(l.createdAt)}{l.handledBy && ` · ${l.handledBy.name}`}
                      </p>
                      {l.note && <p className="mt-1 text-xs text-neutral-700">{l.note}</p>}
                    </div>
                    <Chip cls={LEAD_STATUS_STYLES[l.status]}>{LEAD_STATUS_LABELS[l.status]}</Chip>
                  </div>
                  {l.convertedClient && <p className="text-xs">العميل: <Link href={`/clients/directory/${l.convertedClient.id}`} prefetch={false} className="link font-semibold">{l.convertedClient.name}</Link></p>}
                  {edit && l.status !== "CONVERTED" && (
                    <div className="flex flex-wrap items-end gap-3">
                      <ActionForm action={convertLead} submitLabel="تحويل إلى عميل محتمل" tone="success" className="flex items-end" confirm="سيُنشأ عميل محتمل مربوط بالعميل المُحيل وتكون أنت مسؤوله. متابعة؟">
                        <input type="hidden" name="id" value={l.id} />
                      </ActionForm>
                      <ActionForm action={setLeadStatus} submitLabel="تحديث الحالة" className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={l.id} />
                        <select name="status" defaultValue={l.status === "NEW" ? "CONTACTED" : l.status} className="input !w-auto !py-1.5" aria-label="الحالة">
                          <option value="NEW">جديد</option>
                          <option value="CONTACTED">تم التواصل</option>
                          <option value="DECLINED">لم يتم</option>
                        </select>
                      </ActionForm>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card space-y-3 p-5">
          <h2 className="font-bold text-navy-900">أكثر العملاء إحالةً</h2>
          {topIds.length === 0 ? <p className="text-sm text-neutral-500">لم تُسجَّل إحالات بعد.</p> : (
            <ol className="space-y-2 text-sm">
              {topIds.map((t, i) => (
                <li key={t.referredById} className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-gold-50 text-xs font-bold text-navy-900 ring-1 ring-gold-300">{i + 1}</span>
                    <Link href={`/clients/directory/${t.referredById}`} prefetch={false} className="link truncate">{names.get(t.referredById!) ?? "—"}</Link>
                  </span>
                  <span className="nx-num shrink-0 font-semibold">{t._count}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="text-xs text-neutral-500">العميل المُحال يُربط بمُحيله من «أحاله إلينا» في بيانات العميل، أو تلقائياً عند تحويل الترشيح.</p>
        </section>
      </div>

      {edit && (
        <Collapsible label="تسجيل ترشيح وصل هاتفياً أو في زيارة">
          <ActionForm action={addReferralLead} submitLabel="إضافة الترشيح" className="space-y-3">
            <div className="grid gap-3 md:grid-cols-3">
              <label className="block text-sm"><span className="mb-1 block text-neutral-700">العميل المُحيل *</span>
                <select name="referrerId" required defaultValue="" className="input">
                  <option value="" disabled>اختر العميل</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label className="block text-sm"><span className="mb-1 block text-neutral-700">اسم المرشَّح *</span><input name="name" required minLength={3} maxLength={100} className="input" /></label>
              <label className="block text-sm"><span className="mb-1 block text-neutral-700">المنشأة</span><input name="company" maxLength={150} className="input" /></label>
              <label className="block text-sm"><span className="mb-1 block text-neutral-700">الجوال</span><input name="phone" inputMode="tel" dir="ltr" maxLength={20} className="input" /></label>
              <label className="block text-sm md:col-span-2"><span className="mb-1 block text-neutral-700">ملاحظة</span><input name="note" maxLength={500} className="input" /></label>
            </div>
          </ActionForm>
        </Collapsible>
      )}

      <section className="card overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-5 py-3">
          <h2 className="font-bold text-navy-900">المكافآت</h2>
          <p className="text-xs text-neutral-500">تُرصد يومياً تلقائياً عند بلوغ مدفوعات العميل المُحال الحد الأدنى — مكافأة واحدة لكل عميل مُحال</p>
        </header>
        {rewards.length === 0 ? <p className="p-6 text-center text-sm text-neutral-500">لا توجد مكافآت بعد.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 text-xs text-neutral-600">
                <tr>
                  <th className="px-4 py-2 text-start">المُحيل</th>
                  <th className="px-4 py-2 text-start">العميل المُحال</th>
                  {seeMoney && <th className="px-4 py-2 text-start">المكافأة</th>}
                  <th className="px-4 py-2 text-start">الحالة</th>
                  {decide && <th className="px-4 py-2 text-start">إجراء</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {rewards.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="px-4 py-2"><Link href={`/clients/directory/${r.referrer.id}`} prefetch={false} className="link font-semibold">{r.referrer.name}</Link></td>
                    <td className="px-4 py-2"><Link href={`/clients/directory/${r.referred.id}`} prefetch={false} className="link">{r.referred.name}</Link><p className="text-xs text-neutral-500">استُحقت {formatDate(r.createdAt)}</p></td>
                    {seeMoney && <td className="px-4 py-2"><b className="whitespace-nowrap">{formatSAR(r.amount)}</b><p className="text-xs text-neutral-500">{r.basis}</p></td>}
                    <td className="px-4 py-2">
                      <Chip cls={REWARD_STATUS_STYLES[r.status]}>{REWARD_STATUS_LABELS[r.status]}</Chip>
                      <p className="mt-1 text-xs text-neutral-500">
                        {r.status === "PAID" ? `صُرفت ${formatDate(r.paidAt)}` : r.decidedAt ? `${r.decidedBy?.name ?? ""} · ${formatDate(r.decidedAt)}` : null}
                      </p>
                      {r.note && <p className="text-xs text-neutral-700">{r.note}</p>}
                    </td>
                    {decide && (
                      <td className="px-4 py-2">
                        {(r.status === "PENDING" || r.status === "APPROVED") && (
                          <ActionForm action={decideReward} submitLabel="تنفيذ" className="flex flex-wrap items-end gap-2" confirm="تأكيد الإجراء على المكافأة؟">
                            <input type="hidden" name="id" value={r.id} />
                            <select name="op" defaultValue={r.status === "PENDING" ? "approve" : "pay"} className="input !w-auto !py-1.5" aria-label="الإجراء">
                              {r.status === "PENDING" ? <option value="approve">اعتماد</option> : <option value="pay">تسجيل الصرف</option>}
                              <option value="cancel">إلغاء</option>
                            </select>
                            <input name="note" maxLength={300} placeholder="ملاحظة (إلزامية للإلغاء)" className="input !w-44 !py-1.5" aria-label="ملاحظة" />
                          </ActionForm>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {manage && (
        <Collapsible label="سياسة الإحالة والمكافأة">
          <ActionForm action={saveReferralPolicyAction} submitLabel="حفظ السياسة" resetOnSuccess={false} className="space-y-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={policy.enabled} /> البرنامج مفعّل (يظهر تبويب «رشّح لنا» في بوابة العميل وتُرصد المكافآت)</label>
            <div className="grid gap-3 md:grid-cols-4">
              <label className="block text-sm"><span className="mb-1 block text-neutral-700">نوع المكافأة</span>
                <select name="kind" defaultValue={policy.kind} className="input"><option value="FIXED">مبلغ ثابت (ر.س)</option><option value="PERCENT">نسبة من مدفوعات المُحال %</option></select>
              </label>
              <label className="block text-sm"><span className="mb-1 block text-neutral-700">القيمة</span><input name="value" type="number" min={0} step="0.01" defaultValue={policy.value} className="input" dir="ltr" required /></label>
              <label className="block text-sm"><span className="mb-1 block text-neutral-700">سقف المكافأة للنسبة (0 = بلا سقف)</span><input name="maxReward" type="number" min={0} step="0.01" defaultValue={policy.maxReward} className="input" dir="ltr" /></label>
              <label className="block text-sm"><span className="mb-1 block text-neutral-700">تُستحق بعد مدفوعات (ر.س)</span><input name="minPaid" type="number" min={0} step="0.01" defaultValue={policy.minPaid} className="input" dir="ltr" /></label>
            </div>
            <label className="block text-sm"><span className="mb-1 block text-neutral-700">النص الظاهر للعميل في البوابة</span><textarea name="portalText" rows={2} maxLength={400} defaultValue={policy.portalText} className="input" /></label>
            <p className="text-xs text-neutral-500">المدفوعات المحتسبة: المسدّد من الفواتير الصادرة للعميل المُحال (دون المسودات والإشعارات الدائنة). تغيير السياسة لا يمس المكافآت المرصودة سابقاً.</p>
          </ActionForm>
        </Collapsible>
      )}
    </div>
  );
}
