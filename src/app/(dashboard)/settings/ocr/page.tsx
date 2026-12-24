// قراءة المستندات (OCR): تفعيل بموافقة صريحة من مدير النظام — القراءة على السيرفر نفسه فقط
import { ScanText, ShieldCheck } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import { requireAdmin } from "@/lib/auth";
import { baseDb } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { ocrSettings } from "@/lib/ocr";
import { saveOcr } from "./actions";

export const metadata = { title: "قراءة المستندات" };
export const dynamic = "force-dynamic";

export default async function OcrPage() {
  await requireAdmin();
  const [s, uses] = await Promise.all([
    ocrSettings(),
    baseDb.auditLog.count({ where: { action: "OCR", createdAt: { gte: new Date(Date.now() - 30 * 86400_000) } } }),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title="قراءة المستندات" crumbs={[{ label: "الإعدادات", href: "/settings" }, { label: "قراءة المستندات" }]}
        subtitle="زر «اقرأ من صورة» بجانب رقم الإقامة ورقم السجل: الموظف يرفع صورة، والمنصة تقترح الرقم وتاريخ الانتهاء ليختار الصحيح." />

      <section className="card p-5 space-y-4">
        <h2 className="flex items-center gap-2 font-semibold"><ScanText size={18} className="text-navy-700" aria-hidden="true" /> الحالة: {s.enabled ? <span className="text-emerald-700">مفعّلة</span> : <span className="text-neutral-600">مقفولة</span>}</h2>
        {s.enabled && s.approvedAt && <p className="text-sm text-neutral-600">فعّلها {s.approvedBy} في {formatDateTime(new Date(s.approvedAt))} — استُخدمت {uses} مرة آخر 30 يوماً.</p>}
        <ul className="space-y-2 text-sm text-neutral-700">
          <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 flex-none text-emerald-700" aria-hidden="true" /> القراءة تتم على سيرفر المنصة نفسه — الصورة لا تُرسل لأي جهة خارجية ولا لأي ذكاء اصطناعي.</li>
          <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 flex-none text-emerald-700" aria-hidden="true" /> الصورة لا تُحفظ — تُقرأ في الذاكرة ثم تُحذف. يُسجَّل فقط من استخدم الزر ومتى.</li>
          <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 flex-none text-emerald-700" aria-hidden="true" /> لا شيء يُحفظ تلقائياً: الموظف يرى الاقتراحات ويضغط على الصحيح، ثم يحفظ بنفسه.</li>
          <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 flex-none text-amber-700" aria-hidden="true" /> الدقة تعتمد على وضوح الصورة؛ التواريخ الهجرية تُحوَّل للميلادي تلقائياً. كل قراءة تستهلك ذاكرة لثوانٍ، وتتم واحدة تلو الأخرى.</li>
        </ul>
        <ActionForm action={saveOcr} submitLabel="حفظ" resetOnSuccess={false}>
          <label className="msg-opt"><input type="checkbox" name="enabled" defaultChecked={s.enabled} /> <span><b>تفعيل «اقرأ من صورة»</b> لكل الموظفين في نماذج العمالة والشركات</span></label>
          {!s.enabled && (
            <label className="msg-opt"><input type="checkbox" name="approve" /> <span>أوافق على هذا الاستثناء من قاعدة «عدم قراءة المستندات المرفوعة»، بشرط أن تبقى القراءة على سيرفر المنصة فقط.</span></label>
          )}
        </ActionForm>
      </section>
    </div>
  );
}
