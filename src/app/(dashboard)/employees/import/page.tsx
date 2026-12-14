import { Download } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { EMPLOYEE_IMPORT_COLUMNS, EMPLOYEE_IMPORT_GROUPS } from "@/lib/employee-import-columns";
import ImportForm from "./ImportForm";

export default async function EmployeeImportPage() {
  const user = await requireSection("employees", "EDIT");
  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title="استيراد الموظفين من Excel" crumbs={[{ label: "الموظفين", href: "/employees/profiles" }, { label: "استيراد" }]} />
      <div className="card p-5 space-y-3 text-sm">
        <h2 className="font-semibold">طريقة الاستيراد</h2>
        <ol className="list-decimal pr-5 space-y-1.5 text-neutral-700">
          <li>نزّل النموذج الجاهز واملأه (يمثل كل صف موظفاً واحداً). في النموذج قوائم اختيار ورسائل إرشاد لكل خانة.</li>
          <li>ارفع الملف واضغط <b>&quot;افحص الملف&quot;</b> — لن يتم حفظ أي بيانات في هذه الخطوة.</li>
          <li>راجع الملاحظات ثم اضغط <b>&quot;استيراد&quot;</b> — الخانات غير الصحيحة تُصلَح أو تُترك فارغة تلقائياً ولا تمنع الاستيراد.</li>
          <li>الموظف المسجّل مسبقاً برقم الهوية نفسه لا يتكرر. ولا تُنشأ حسابات دخول للمنصة؛ تُمنح لاحقاً من ملف الموظف.</li>
        </ol>
        <div className="space-y-1.5 text-neutral-500">
          {Object.entries(EMPLOYEE_IMPORT_GROUPS).map(([g, info]) => (
            <p key={g}><b className="text-neutral-700">{info.label}:</b> {EMPLOYEE_IMPORT_COLUMNS.filter((c) => c.group === g).map((c) => c.header).join(" · ")}</p>
          ))}
          <p>يكفي الاسم الكامل لكل صف؛ إن غاب المسمى الوظيفي سُجّل «غير محدد»، وإن غاب تاريخ الالتحاق سُجّل تاريخ اليوم. وبقية الخانات اختيارية.</p>
          {!can(user, "employees", "MANAGE") && <p className="text-amber-700">بيانات الراتب والبنك لا تُحفظ إلا لمن لديه صلاحية «إدارة» في قسم الموظفين.</p>}
        </div>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/api/export/employee-template" className="btn-primary w-fit"><Download size={16} /> تنزيل نموذج تسجيل الموظفين</a>
      </div>
      <ImportForm />
    </div>
  );
}
