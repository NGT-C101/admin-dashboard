import Link from "next/link";
import AccessSummary from "@/components/AccessSummary";
import PermissionMatrix from "@/components/PermissionMatrix";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PERMISSION_SECTIONS } from "@/lib/permissions";
import { POLICY_LABELS, getTwoFactorPolicy } from "@/lib/security";
import { createAccount, saveTwoFactorPolicy } from "./actions";

export default async function UsersPage() {
  const me = await requireAdmin();
  const policy = await getTwoFactorPolicy();
  const users = await db.user.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    include: { permissions: true, employee: { select: { id: true, jobTitle: true } } },
  });
  const now = new Date();

  return (
    <div className="space-y-6">
      <PageHeader title="المستخدمون والصلاحيات" crumbs={[{ label: "الإعدادات" }, { label: "المستخدمون والصلاحيات" }]} />
      <p className="text-sm text-neutral-600">
        يُنشأ حساب الدخول للموظفين عادةً من <Link href="/employees/profiles/new" className="link">إضافة موظف</Link>.
        استخدم هذه الصفحة لمراجعة صلاحيات الجميع، أو لإنشاء حساب مستقل لا يرتبط بملف موظف.
      </p>

      <section className="card space-y-3 p-5" aria-labelledby="pol-h">
        <h2 id="pol-h" className="font-semibold">التحقق بخطوتين</h2>
        <p className="text-sm text-neutral-600">
          فعّله {users.filter((u) => u.active && u.totpEnabledAt).length} من {users.filter((u) => u.active).length} مستخدمين نشطين.
          عند الإلزام يُطلب من كل من لم يفعّله إعداده من «حسابي» قبل متابعة العمل.
        </p>
        {!me.twoFactor && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">فعّل التحقق بخطوتين لحسابك أولاً من <Link href="/account#two-factor" className="link">حسابي</Link>.</p>}
        <ActionForm action={saveTwoFactorPolicy} submitLabel="حفظ السياسة" resetOnSuccess={false} className="flex flex-wrap items-end gap-3">
          <Field label="السياسة">
            <select name="policy" defaultValue={policy} className="input">
              {Object.entries(POLICY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </ActionForm>
      </section>

      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>المستخدم</th><th>البريد الإلكتروني</th><th>الصلاحيات</th><th>الحالة</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={u.active ? "" : "opacity-50"}>
                <td>
                  <Link href={`/settings/users/${u.id}`} className="link">{u.name}</Link>
                  <div className="text-xs text-neutral-500">
                    {u.employee ? <Link href={`/employees/profiles/${u.employee.id}`} className="hover:underline">{u.employee.jobTitle}</Link> : "حساب مستقل"}
                  </div>
                </td>
                <td dir="ltr" className="text-right">{u.email}</td>
                <td><AccessSummary isAdmin={u.role === "ADMIN"} perms={u.permissions} /></td>
                <td>
                  {u.active ? <span className="text-xs text-emerald-700">نشط</span> : <span className="text-xs text-neutral-500">موقوف</span>}
                  {u.autoAssign && <div className="text-xs text-sky-700">مدرج في التوزيع</div>}
                  {u.lockedUntil && u.lockedUntil > now && <div className="text-xs font-medium text-red-700">مقفل مؤقتاً</div>}
                  {u.totpEnabledAt ? <div className="text-xs text-emerald-700">التحقق بخطوتين مفعّل</div> : u.active && <div className="text-xs text-neutral-500">بدون تحقق بخطوتين</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Collapsible label="إنشاء حساب مستقل">
        <ActionForm action={createAccount} submitLabel="إنشاء الحساب">
          <FieldGrid>
            <Field label="الاسم"><input name="name" required className="input" /></Field>
            <Field label="البريد الإلكتروني"><input name="email" type="email" required dir="ltr" className="input" /></Field>
            <Field label="كلمة مرور مؤقتة (10 أحرف على الأقل)"><input name="password" type="text" required minLength={10} dir="ltr" autoComplete="off" className="input" /></Field>
          </FieldGrid>
          <PermissionMatrix sections={PERMISSION_SECTIONS} canGrantAdmin />
        </ActionForm>
      </Collapsible>
    </div>
  );
}
