// المفوّضون والممثلون عن العميل
import Link from "next/link";
import type { ClientRepresentative } from "@prisma/client";
import { MessageCircle, PenLine, Star } from "lucide-react";
import { ExpiryCell } from "@/components/clients/WorkersSection";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import { deleteRep, saveRep } from "@/app/(dashboard)/clients/rep-actions";
import { whatsappLink } from "@/lib/clients";
import { dayInput } from "@/lib/pr";

type R = ClientRepresentative & { company: { id: string; name: string } | null };
export const REP_ROLES = ["مفوّض", "المالك", "المدير العام", "مدير الموارد البشرية", "المحاسب", "مسؤول المشتريات", "وكيل شرعي"];

function RepForm({ clientId, companies, r }: { clientId: string; companies: { id: string; name: string }[]; r?: R }) {
  return (
    <ActionForm action={saveRep} submitLabel={r ? "حفظ" : "إضافة المفوّض"} resetOnSuccess={!r}>
      <input type="hidden" name="clientId" value={clientId} />
      {r && <input type="hidden" name="id" value={r.id} />}
      <FieldGrid>
        <Field label="الاسم"><input name="name" required defaultValue={r?.name} className="input" /></Field>
        <Field label="الصفة">
          <input name="role" list="rep-roles" defaultValue={r?.role ?? ""} className="input" />
          <datalist id="rep-roles">{REP_ROLES.map((x) => <option key={x} value={x} />)}</datalist>
        </Field>
        <Field label="الشركة">
          <select name="companyId" defaultValue={r?.companyId ?? ""} className="input">
            <option value="">كل شركات العميل</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="الجوال"><input name="phone" dir="ltr" defaultValue={r?.phone ?? ""} className="input" /></Field>
        <Field label="البريد"><input name="email" type="email" dir="ltr" defaultValue={r?.email ?? ""} className="input" /></Field>
        <Field label="رقم الهوية"><input name="nationalId" dir="ltr" defaultValue={r?.nationalId ?? ""} className="input" /></Field>
        <Field label="انتهاء التفويض / الوكالة"><DateField name="authExpiry" defaultValue={dayInput(r?.authExpiry)} /></Field>
        <Field label="حدود التفويض" wide><input name="scope" defaultValue={r?.scope ?? ""} className="input" placeholder="مثال: متابعة معاملات قوى ومدد فقط" /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="canSign" defaultChecked={r?.canSign} className="size-4" /> مخوّل بالتوقيع واعتماد العروض والعقود</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="primary" defaultChecked={r?.primary} className="size-4" /> جهة الاتصال الرئيسية</label>
        <Field label="ملاحظات" wide><input name="notes" defaultValue={r?.notes ?? ""} className="input" /></Field>
      </FieldGrid>
    </ActionForm>
  );
}

export default function RepsSection({ clientId, reps, companies, today, edit, editId, base }: {
  clientId: string; reps: R[]; companies: { id: string; name: string }[]; today: Date; edit: boolean; editId?: string; base: string;
}) {
  const editing = editId ? reps.find((r) => r.id === editId) : undefined;
  return (
    <div className="space-y-4">
      {editing && edit && (
        <section className="card space-y-3 p-4">
          <div className="flex items-center gap-2"><h3 className="font-semibold">تعديل: {editing.name}</h3><Link href={base} className="link ms-auto text-sm">إغلاق</Link></div>
          <RepForm clientId={clientId} companies={companies} r={editing} />
        </section>
      )}
      {edit && !editing && <Collapsible label="إضافة مفوّض أو ممثل" defaultOpen={reps.length === 0}><RepForm clientId={clientId} companies={companies} /></Collapsible>}
      {reps.length === 0 ? <p className="card p-8 text-center text-neutral-500">لم يُسجّل مفوّضون لهذا العميل بعد.</p> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {reps.map((r) => {
            const wa = whatsappLink(r.phone);
            return (
              <li key={r.id} className="card space-y-2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{r.name}</h3>
                  {r.primary && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200"><Star size={11} /> رئيسي</span>}
                  {r.canSign && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200"><PenLine size={11} /> مخوّل بالتوقيع</span>}
                </div>
                <p className="text-xs text-neutral-500">{[r.role, r.company ? r.company.name : "كل الشركات"].filter(Boolean).join(" · ")}</p>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  {r.phone && <span dir="ltr">{r.phone}</span>}
                  {wa && <a href={wa} target="_blank" rel="noopener" className="text-emerald-600" title="واتساب"><MessageCircle size={16} /></a>}
                  {r.email && <a href={`mailto:${r.email}`} className="link text-xs" dir="ltr">{r.email}</a>}
                </div>
                {r.scope && <p className="text-xs text-neutral-600">حدود التفويض: {r.scope}</p>}
                {r.authExpiry && <div className="text-xs">انتهاء التفويض: <ExpiryCell date={r.authExpiry} today={today} /></div>}
                {r.notes && <p className="text-xs text-neutral-500">{r.notes}</p>}
                {edit && (
                  <div className="flex gap-3 border-t border-neutral-100 pt-2 text-xs">
                    <Link href={`${base}&edit=${r.id}`} className="link">تعديل</Link>
                    <ConfirmForm action={deleteRep} fields={{ id: r.id }} confirm={`حذف ${r.name}؟`} label="حذف" className="text-rose-600 hover:underline" />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
