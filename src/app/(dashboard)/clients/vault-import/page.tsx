import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import VaultImportForm from "./VaultImportForm";

export const metadata = { title: "استيراد بطاقات العملاء" };

// استيراد «بطاقات العميل» من ملف Excel مجمّع — لمن له «إدارة» العملاء فقط
export default async function VaultImportPage() {
  await requireSection("clients", "MANAGE");
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title="استيراد بطاقات العملاء من Excel" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "استيراد البطاقات" }]} />
      <div className="card space-y-3 p-5 text-sm">
        <h2 className="font-semibold">طريقة الاستيراد</h2>
        <ol className="list-decimal space-y-1.5 pr-5 text-neutral-700">
          <li>الملف بصيغة Excel (xlsx). إن كان من Numbers: ملف ← تصدير إلى ← Excel.</li>
          <li>صف العناوين فيه: <b>الشركة</b>، <b>المنصة</b>، <b>اسم المستخدم</b>، <b>كلمة المرور</b>، ويمكن إضافة <b>الجوال</b> و<b>الإيميل</b> و<b>ملاحظات</b>. الصفوف الفارغة أو الفاصلة بين الشركات تُتخطى.</li>
          <li>اضغط <b>«افحص الملف»</b>: تظهر كل شركة والعميل الذي رُبطت به وعدد بطاقاتها — دون عرض أي كلمة مرور، ودون حفظ شيء.</li>
          <li>صحّح العميل لأي شركة لم تُربط أو رُبطت خطأً من القائمة، ثم اضغط <b>«استيراد»</b>.</li>
        </ol>
        <p className="text-neutral-500">البطاقة المكررة (نفس العميل والمنصة واسم المستخدم) لا تُضاف مرتين. الإيميل يُحفظ اسمَ مستخدم إن كانت خانته فارغة، وإلا يُضاف إلى الملاحظة. الملف لا يُحفظ على الخادم.</p>
      </div>
      <VaultImportForm />
    </div>
  );
}
