// صفحة عامة: «اطلب خدمة» — يقدّم منها العميل طلب خدمة جديدة مع المستندات ويتابع حالة طلباته السابقة (بدون تسجيل دخول)
import Image from "next/image";
import Link from "next/link";
import { Send, XCircle } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { BRAND } from "@/lib/brand";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { INTAKE_MAX_FILES, INTAKE_STATUS, intakeNumber, validRequestToken } from "@/lib/intake";
import { submitIntake } from "../actions";

export const metadata = { title: "اطلب خدمة", robots: { index: false } };
export const dynamic = "force-dynamic";

const input = "w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-sm";

export default async function RequestPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = validRequestToken(token) ? await db.client.findUnique({
    where: { requestToken: token },
    select: {
      id: true, name: true, archivedAt: true,
      companies: { orderBy: { name: "asc" }, select: { id: true, name: true } },
      intakes: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, number: true, serviceName: true, status: true, note: true, createdAt: true, transactionId: true } },
    },
  }) : null;
  const ok = client && !client.archivedAt;
  const [services, txs] = ok ? await Promise.all([
    db.serviceType.findMany({ where: { active: true }, orderBy: [{ govEntity: { order: "asc" } }, { name: "asc" }], select: { id: true, name: true, govEntity: { select: { name: true } } } }),
    db.transaction.findMany({ where: { id: { in: client.intakes.map((i) => i.transactionId).filter((x): x is string => !!x) } }, select: { id: true, trackToken: true } }),
  ]) : [[], []];
  const track = new Map(txs.map((t) => [t.id, t.trackToken]));
  const groups = Object.entries(Object.groupBy(services, (s) => s.govEntity?.name ?? "خدمات عامة"));

  return (
    <main className="min-h-screen bg-[#e8ecf4] px-3 py-6 text-ink sm:py-10">
      <div className="mx-auto w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 bg-[var(--id-navy-800)] px-5 py-4 text-[var(--id-gold-hi)]">
          <div><b className="font-display text-lg">اطلب خدمة</b><p className="text-xs text-white/80">{BRAND.company}</p></div>
          <Image src={BRAND.logoOnDark} alt={BRAND.short} width={80} height={44} className="h-9 w-auto" />
        </div>
        {!ok ? (
          <p className="flex items-center gap-2 p-6 font-bold text-red-700"><XCircle size={22} /> الرابط غير صالح أو أُوقف. يسعدنا تواصلكم معنا مباشرة.</p>
        ) : (
          <div className="space-y-6 p-5 sm:p-6">
            <div>
              <p className="text-xs text-neutral-500">مرحباً بكم</p>
              <h1 className="text-xl font-bold">{client.name}</h1>
              <p className="mt-1 text-sm text-neutral-600">اطلبوا أي خدمة جديدة وأرفقوا ما لديكم من مستندات، وسيراجع فريقنا الطلب ويبدأ العمل عليه ويرسل لكم رابط متابعته.</p>
            </div>
            <ActionForm action={submitIntake} submitLabel="إرسال الطلب" className="space-y-3">
              <input type="hidden" name="token" value={token} />
              {client.companies.length > 0 && (
                <label className="block space-y-1 text-sm"><span>المنشأة</span>
                  <select name="companyId" defaultValue={client.companies.length === 1 ? client.companies[0].id : ""} className={input}>
                    <option value="">— غير محددة —</option>
                    {client.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
              )}
              <label className="block space-y-1 text-sm"><span>الخدمة المطلوبة *</span>
                <select name="serviceTypeId" defaultValue="" className={input}>
                  <option value="">أخرى (اكتبها أدناه)</option>
                  {groups.map(([g, list]) => <optgroup key={g} label={g}>{list!.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}
                </select>
              </label>
              <input name="serviceOther" maxLength={150} placeholder="الخدمة إن لم تجدوها في القائمة" className={input} aria-label="خدمة أخرى" />
              <label className="block space-y-1 text-sm"><span>تفاصيل الطلب *</span>
                <textarea name="details" required minLength={10} maxLength={2000} rows={4} placeholder="ما المطلوب تحديداً؟ وهل هناك موعد يهمكم؟" className={input} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-sm"><span>اسم مقدّم الطلب *</span><input name="contactName" required maxLength={100} className={input} /></label>
                <label className="block space-y-1 text-sm"><span>رقم الجوال للتواصل</span><input name="contactPhone" inputMode="tel" dir="ltr" maxLength={20} placeholder="05xxxxxxxx" className={input} /></label>
              </div>
              <label className="block space-y-1 text-sm"><span>المستندات (حتى {INTAKE_MAX_FILES} ملفات)</span>
                <input type="file" name="files" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="block w-full text-sm file:me-3 file:rounded-lg file:border-0 file:bg-[var(--id-navy-800)] file:px-3 file:py-2 file:text-white" />
              </label>
              <p className="flex items-center gap-1 text-[11px] text-neutral-500"><Send size={12} /> PDF أو صور، بإجمالي 10 ميجابايت.</p>
            </ActionForm>

            {client.intakes.length > 0 && (
              <section className="space-y-2">
                <h2 className="font-semibold">طلباتكم السابقة</h2>
                <ul className="space-y-2">
                  {client.intakes.map((i) => {
                    const t = i.transactionId ? track.get(i.transactionId) : null;
                    return (
                      <li key={i.id} className="rounded-xl border border-neutral-200 p-3 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <b>{i.serviceName}</b>
                          <span className={`rounded-full px-2 py-0.5 text-[11px] ring-1 ${INTAKE_STATUS[i.status].cls}`}>{INTAKE_STATUS[i.status].label}</span>
                        </div>
                        <p className="text-[11px] text-neutral-500"><bdi dir="ltr">{intakeNumber(i.number)}</bdi> · {formatDateTime(i.createdAt)}</p>
                        {i.status === "REJECTED" && i.note && <p className="mt-1 text-xs text-rose-700">{i.note}</p>}
                        {t && <Link href={`/track/${t}`} className="mt-1 inline-block text-xs font-semibold text-[var(--id-navy-800)] underline">تابع المعاملة ←</Link>}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
        )}
        <p className="border-t border-neutral-100 px-5 py-3 text-center text-[11px] text-neutral-500">{BRAND.slogan} · هذه الصفحة خاصة بكم، يرجى عدم مشاركة رابطها</p>
      </div>
    </main>
  );
}
