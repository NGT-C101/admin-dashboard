import { Download } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import Link from "next/link";
import { can, requireSection } from "@/lib/auth";
import { IMPORT_GROUPS, TEMPLATE_COLUMNS } from "@/lib/import-columns";
import ImportForm from "./ImportForm";

export default async function ImportPage() {
  const user = await requireSection("clients", "EDIT");
  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title="استيراد العملاء من Excel" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "استيراد" }]} />
      <div className="card p-5 space-y-3 text-sm">
        <h2 className="font-semibold">طريقة الاستيراد</h2>
        <ol className="list-decimal pr-5 space-y-1.5 text-neutral-700">
          <li>نزّل النموذج الجاهز واملأه (يمثل كل صف عميلاً وشركة واحدة). في النموذج قوائم اختيار ورسائل إرشاد لكل خانة.</li>
          <li>إذا كان للعميل أكثر من شركة: كرّر اسمه ورقم هويته في صف مستقل لكل شركة.</li>
          <li>ارفع الملف واضغط <b>&quot;افحص الملف&quot;</b> — لن يتم حفظ أي بيانات في هذه الخطوة.</li>
          <li>راجع الملاحظات ثم اضغط <b>&quot;استيراد&quot;</b> — الخانات غير الصحيحة تُصلَح أو تُترك فارغة تلقائياً ولا تمنع الاستيراد.</li>
        </ol>
        <div className="space-y-1.5 text-neutral-500">
          {Object.entries(IMPORT_GROUPS).map(([g, info]) => (
            <p key={g}><b className="text-neutral-700">{info.label}:</b> {TEMPLATE_COLUMNS.filter((c) => c.group === g).map((c) => c.header).join(" · ")}</p>
          ))}
          <p>اسم العميل إلزامي، وبقية الخانات اختيارية. ويقبل الاستيراد أيضاً أعمدة: الرقم الموحد، الحالة، التصنيفات، ملاحظات.</p>
        </div>
        {/* تحميل ملف: لازم رابط عادي مش تنقّل بين الصفحات */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/api/export/template" className="btn-primary w-fit"><Download size={16} /> تنزيل نموذج تسجيل العملاء</a>
        {can(user, "clients", "MANAGE") && <p>لاستيراد بيانات دخول المنصات (بطاقات العميل) من ملف مجمّع: <Link href="/clients/vault-import" className="link">استيراد بطاقات العملاء</Link></p>}
      </div>
      <ImportForm />
    </div>
  );
}
