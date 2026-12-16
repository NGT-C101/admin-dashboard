// بوابة العميل: طلب خدمة جديدة مع المستندات، ومتابعة حالة الطلبات السابقة
import Link from "next/link";
import { Send } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { submitIntake } from "@/app/request/actions";
import { portalClient, portalHref, portalTxWhere } from "@/lib/client-portal";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { INTAKE_MAX_FILES, INTAKE_STATUS, intakeNumber } from "@/lib/intake";

export const metadata = { title: "اطلب خدمة" };

const input = "w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-sm";

export default async function PortalRequest({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const companies = client.companies;
  const [services, intakes] = await Promise.all([
    db.serviceType.findMany({ where: { active: true }, orderBy: [{ govEntity: { order: "asc" } }, { name: "asc" }], select: { id: true, name: true, govEntity: { select: { name: true } } } }),
    db.txIntake.findMany({ where: { clientId: client.id }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, number: true, serviceName: true, status: true, note: true, createdAt: true, transactionId: true } }),
  ]);
  const ids = intakes.map((i) => i.transactionId).filter((x): x is string => !!x);
  // المعاملات السرية لا تظهر في البوابة
  const visible = new Set((await db.transaction.findMany({ where: { id: { in: ids }, ...portalTxWhere(client.id) }, select: { id: true } })).map((t) => t.id));
  const groups = Object.entries(Object.groupBy(services, (s) => s.govEntity?.name ?? "خدمات عامة"));

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <div>
        <h1 className="text-xl font-bold">اطلب خدمة</h1>
        <p className="mt-1 text-sm text-neutral-600">اطلبوا أي خدمة جديدة وأرفقوا ما لديكم من مستندات، وسيراجع فريقنا الطلب ويبدأ العمل عليه، وتظهر المعاملة في تبويب «المعاملات».</p>
      </div>
      <ActionForm action={submitIntake} submitLabel="إرسال الطلب" className="space-y-3">
        <input type="hidden" name="portal" value={token} />
        {companies.length > 0 && (
          <label className="block space-y-1 text-sm"><span>المنشأة</span>
            <select name="companyId" defaultValue={companies.length === 1 ? companies[0].id : ""} className={input}>
              <option value="">— غير محددة —</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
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
          <input type="file" name="files" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="block w-full text-sm file:me-3 file:rounded-lg file:border-0 file:bg-[#0d1a3d] file:px-3 file:py-2 file:text-white" />
        </label>
        <p className="flex items-center gap-1 text-[11px] text-neutral-500"><Send size={12} /> PDF أو صور، بإجمالي 10 ميجابايت.</p>
      </ActionForm>

      {intakes.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">طلباتكم السابقة</h2>
          <ul className="space-y-2">
            {intakes.map((i) => {
              const t = i.transactionId && visible.has(i.transactionId) ? i.transactionId : null;
              return (
                <li key={i.id} className="rounded-xl border border-neutral-200 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <b>{i.serviceName}</b>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] ring-1 ${INTAKE_STATUS[i.status].cls}`}>{INTAKE_STATUS[i.status].label}</span>
                  </div>
                  <p className="text-[11px] text-neutral-500"><bdi dir="ltr">{intakeNumber(i.number)}</bdi> · {formatDateTime(i.createdAt)}</p>
                  {i.status === "REJECTED" && i.note && <p className="mt-1 text-xs text-rose-700">{i.note}</p>}
                  {t && <Link href={portalHref(token, `/tx/${t}`)} className="mt-1 inline-block text-xs font-semibold text-[#0d1a3d] underline">تابع المعاملة ←</Link>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
