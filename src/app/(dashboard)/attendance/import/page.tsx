import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { importPunches } from "../actions";

export const metadata = { title: "استيراد جهاز البصمة" };

export default async function AttendanceImportPage() {
  const user = await requireSection("attendance");
  const edit = can(user, "attendance", "EDIT");
  const [history, linked, total] = await Promise.all([
    db.attendanceImport.findMany({ orderBy: { createdAt: "desc" }, take: 20, include: { createdBy: { select: { name: true } } } }),
    db.employee.count({ where: { status: { not: "TERMINATED" }, attendanceCode: { not: null } } }),
    db.employee.count({ where: { status: { not: "TERMINATED" } } }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="استيراد جهاز البصمة" crumbs={[{ label: "الحضور والانصراف", href: "/attendance/today" }, { label: "استيراد البصمة" }]} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <section className="card p-5 space-y-4">
          <h2 className="font-semibold">رفع ملف البصمات</h2>
          {linked < total && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
              {linked} من {total} موظف مربوطون برقم البصمة. <Link href="/attendance/settings" className="underline">اربط الباقين من الإعدادات</Link> قبل الاستيراد.
            </p>
          )}
          {edit ? (
            <ActionForm action={importPunches} submitLabel="استيراد" resetOnSuccess={false}>
              <Field label="الملف (Excel أو CSV أو attlog.txt)">
                <input type="file" name="file" required accept=".xlsx,.csv,.txt,.dat" className="input !py-1.5 text-sm" />
              </Field>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="dryRun" defaultChecked className="mt-1 size-4 accent-brand-600" />
                <span>معاينة فقط دون حفظ <span className="block text-xs text-neutral-500">جرّب الملف أولاً لترى عدد الأيام والأرقام غير المربوطة، ثم أزل العلامة واستورد.</span></span>
              </label>
            </ActionForm>
          ) : <p className="text-sm text-neutral-500">الاستيراد لصاحب صلاحية التعديل على قسم الحضور.</p>}
        </section>

        <section className="card p-5 space-y-2 text-sm leading-7">
          <h2 className="font-semibold">كيف يعمل؟</h2>
          <ol className="list-decimal pr-5 space-y-1 text-neutral-700">
            <li>من برنامج الجهاز (مثل ZKTeco) صدّر «سجل الحضور» لملف Excel أو CSV، أو انسخ ملف <span dir="ltr">attlog</span> من الفلاشة.</li>
            <li>يجب أن يحتوي الملف على رقم الموظف في الجهاز (AC-No / User ID) والتاريخ والوقت.</li>
            <li>أول بصمة في اليوم = حضور، وآخر بصمة = انصراف.</li>
            <li>التعديل اليدوي وطلبات التصحيح المعتمدة لها الأولوية، ولا يغيّرها الاستيراد.</li>
            <li>إعادة رفع الملف نفسه آمنة؛ لا تتكرر البيانات.</li>
          </ol>
        </section>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">سجل الاستيراد</h2>
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>التاريخ</th><th>الملف</th><th>البصمات</th><th>أيام حُدِّثت</th><th>أرقام غير مربوطة</th><th>بواسطة</th></tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="whitespace-nowrap">{formatDateTime(h.createdAt)}</td><td dir="ltr" className="text-right">{h.fileName}</td>
                  <td>{h.punches}</td><td>{h.days}</td><td dir="ltr" className="text-right text-xs">{h.unmatched ?? "—"}</td><td>{h.createdBy.name}</td>
                </tr>
              ))}
              {history.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-neutral-500">لم يتم استيراد أي ملف بعد</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
