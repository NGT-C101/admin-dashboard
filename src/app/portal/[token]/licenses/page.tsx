// بوابة العميل: محفظة تراخيص كل منشأة (السجل التجاري، البلدية، الزكاة، الضريبة…) وحالتها، ورفع وثيقة مجدّدة
import { CalendarClock, CheckCircle2, Clock, FileUp, Hash, TriangleAlert } from "lucide-react";
import GovLogo from "@/components/clients/GovLogo";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { portalUploadDoc } from "@/app/portal/actions";
import { portalClient } from "@/lib/client-portal";
import { ITEM_STATE_LABELS } from "@/lib/compliance";
import { db } from "@/lib/db";
import { DOC_TYPE_LABELS, docTypesFor } from "@/lib/documents";
import { formatDate } from "@/lib/format";
import { licenseWallet } from "@/lib/license-wallet";
import { riyadhToday } from "@/lib/time";

export const metadata = { title: "التراخيص والوثائق" };

const TONE = {
  ok: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  soon: "bg-amber-50 text-amber-800 ring-amber-200",
  expired: "bg-rose-50 text-rose-700 ring-rose-200",
  missing: "bg-neutral-100 text-neutral-600 ring-neutral-200",
  na: "bg-neutral-100 text-neutral-600 ring-neutral-200",
} as const;
const days = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "يوم" : n === 2 ? "يومان" : n <= 10 ? "أيام" : "يوماً"}`;

export default async function PortalLicenses({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const today = riyadhToday();
  const cos = await db.company.findMany({
    where: { id: { in: client.companies.map((c) => c.id) } }, orderBy: { name: "asc" },
    include: {
      compliance: true,
      documents: { where: { type: { in: ["CR", "BALADY_LICENSE", "ZAKAT_CERT", "VAT_CERT", "NATIONAL_ADDRESS", "OTHER_LICENSE", "CERTIFICATE"] } }, select: { id: true, type: true, title: true, fileName: true, mimeType: true, createdAt: true } },
    },
  });
  const wallets = cos.map((co) => ({ co, w: licenseWallet(co, co.compliance, co.documents, today) }));
  const types = docTypesFor("company").filter((t) => t !== "OTHER");

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <div>
        <h1 className="text-xl font-bold">التراخيص والوثائق</h1>
        <p className="mt-1 text-sm text-neutral-600">حالة السجلات والتراخيص والشهادات النظامية لمنشآتكم كما هي مسجلة لدينا. نتابع مواعيد تجديدها ونتواصل معكم قبل انتهائها.</p>
      </div>
      {wallets.length === 0 && <p className="rounded-xl bg-neutral-50 p-6 text-center text-sm text-neutral-500">لا توجد منشآت مسجلة بعد.</p>}

      {wallets.map(({ co, w }) => (
        <section key={co.id} className="space-y-3" aria-labelledby={`co-${co.id}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id={`co-${co.id}`} className="font-bold">{co.name}</h2>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700 ring-1 ring-emerald-200">سارية {w.valid}</span>
              {w.soon > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800 ring-1 ring-amber-200">تنتهي قريباً {w.soon}</span>}
              {w.expired > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700 ring-1 ring-rose-200">منتهية {w.expired}</span>}
            </div>
          </div>
          {w.cards.length === 0 ? <p className="rounded-xl bg-neutral-50 p-4 text-sm text-neutral-500">لم تُسجَّل بيانات تراخيص لهذه المنشأة بعد.</p> : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {w.cards.map((c) => (
                <li key={c.key} className="flex gap-3 rounded-2xl border border-neutral-200 p-4">
                  <GovLogo gov={c.gov} size={40} />
                  <div className="min-w-0 flex-1 space-y-1 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <b>{c.title}</b>
                      <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ring-1 ${TONE[c.state]}`}>
                        {c.state === "ok" ? <CheckCircle2 size={12} aria-hidden="true" /> : c.state === "soon" ? <Clock size={12} aria-hidden="true" /> : <TriangleAlert size={12} aria-hidden="true" />}
                        {ITEM_STATE_LABELS[c.state]}
                      </span>
                    </div>
                    {c.number && <div className="flex items-center gap-1 text-xs text-neutral-600"><Hash size={12} aria-hidden="true" /> <span dir="ltr">{c.number}</span></div>}
                    {c.expiryDate && (
                      <div className="flex items-center gap-1 text-xs text-neutral-600">
                        <CalendarClock size={12} aria-hidden="true" /> ينتهي {formatDate(c.expiryDate)}
                        {c.daysLeft != null && <b className={c.daysLeft < 0 ? "text-rose-700" : c.daysLeft <= 60 ? "text-amber-800" : ""}> — {c.daysLeft < 0 ? `منتهٍ منذ ${days(-c.daysLeft)}` : `متبقٍ ${days(c.daysLeft)}`}</b>}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {client.companies.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-[#0d1a3d]/20 p-4" aria-labelledby="up-h">
          <h2 id="up-h" className="flex items-center gap-2 font-bold"><FileUp size={18} aria-hidden="true" /> إرسال وثيقة مجدّدة</h2>
          <p className="text-sm text-neutral-600">جدّدتم ترخيصاً أو سجلاً بأنفسكم؟ أرسلوا الوثيقة الجديدة هنا، وسيراجعها فريقنا ويحدّث بيانات منشأتكم.</p>
          <ActionForm action={portalUploadDoc} submitLabel="إرسال الوثيقة" className="space-y-3">
            <input type="hidden" name="portal" value={token} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm"><span className="mb-1 block">المنشأة *</span>
                <select name="companyId" required defaultValue={client.companies.length === 1 ? client.companies[0].id : ""} className="input">
                  <option value="" disabled>اختر</option>
                  {client.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label className="block text-sm"><span className="mb-1 block">نوع الوثيقة *</span>
                <select name="docType" defaultValue="CR" className="input">
                  {types.map((t) => <option key={t} value={t}>{DOC_TYPE_LABELS[t]}</option>)}
                  <option value="OTHER">{DOC_TYPE_LABELS.OTHER}</option>
                </select>
              </label>
              <label className="block text-sm"><span className="mb-1 block">تاريخ الانتهاء الجديد</span><DateField name="expiresAt" /></label>
              <label className="block text-sm"><span className="mb-1 block">ملاحظة</span><input name="note" maxLength={200} className="input" /></label>
              <label className="block text-sm sm:col-span-2"><span className="mb-1 block">الملف (PDF أو صورة، حتى 10 ميجابايت) *</span><input type="file" name="file" required accept="application/pdf,image/jpeg,image/png,image/webp" className="input" /></label>
            </div>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
