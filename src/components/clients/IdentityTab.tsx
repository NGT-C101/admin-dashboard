// تبويب «الهوية الرقمية»: بيانات المنشأة الرسمية، معلومات سريعة، المديرون، الشركاء وهيكل الملكية
import Link from "next/link";
import { Award, Building2, CalendarDays, CheckCircle2, Hash, Landmark, MapPin, Pencil, ShieldAlert, Store, Users, Wallet } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import CopyText from "@/components/clients/CopyText";
import OwnershipChart from "@/components/clients/OwnershipChart";
import { deleteOwner, saveOwner } from "@/app/(dashboard)/clients/owner-actions";
import { type CurrentUser, can } from "@/lib/auth";
import { COMPANY_STATUS_LABELS, CURRENCIES, OWNER_KIND_LABELS } from "@/lib/clients";
import { companyItems } from "@/lib/compliance";
import { companyCode } from "@/lib/crm";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { riyadhToday } from "@/lib/time";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const STATUS_TONE = { ACTIVE: "bg-emerald-500/15 text-emerald-300", SUSPENDED: "bg-amber-500/15 text-amber-200", STRUCK_OFF: "bg-rose-500/15 text-rose-300" } as const;

function OwnerFields({ companyId, o }: { companyId: string; o?: { id: string; name: string; kind: string; country: string | null; share: number; isParent: boolean; capital: number | null; currency: string; notes: string | null } }) {
  return (
    <FieldGrid>
      <input type="hidden" name="companyId" value={companyId} />
      {o && <input type="hidden" name="id" value={o.id} />}
      <Field label="اسم الشريك *"><input name="name" required defaultValue={o?.name} className="input" /></Field>
      <Field label="النوع">
        <select name="kind" defaultValue={o?.kind ?? "PERSON"} className="input">{Object.entries(OWNER_KIND_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </Field>
      <Field label="الجنسية أو دولة التأسيس"><input name="country" defaultValue={o?.country ?? ""} className="input" /></Field>
      <Field label="نسبة الملكية % *"><input name="share" required inputMode="decimal" dir="ltr" defaultValue={o ? String(o.share) : ""} className="input" /></Field>
      <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="isParent" defaultChecked={o?.isParent} className="size-4" /> هذه هي الشركة الأم</label>
      <Field label="رأس مال الشركة الأم (اختياري)"><input name="capital" inputMode="decimal" dir="ltr" defaultValue={o?.capital != null ? String(o.capital) : ""} className="input" /></Field>
      <Field label="عملة رأس مال الشركة الأم">
        <select name="currency" defaultValue={o?.currency ?? "SAR"} className="input">{Object.entries(CURRENCIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </Field>
      <Field label="ملاحظات"><input name="notes" defaultValue={o?.notes ?? ""} className="input" /></Field>
    </FieldGrid>
  );
}

export default async function IdentityTab({ companyId, clientId, user }: { companyId: string; clientId: string; user: CurrentUser }) {
  const [co, reps] = await Promise.all([
    db.company.findUnique({ where: { id: companyId }, include: { owners: { orderBy: [{ isParent: "desc" }, { order: "asc" }] }, compliance: true } }),
    db.clientRepresentative.findMany({ where: { clientId, OR: [{ companyId }, { companyId: null }] }, orderBy: [{ primary: "desc" }, { name: "asc" }], select: { id: true, name: true, role: true, canSign: true, primary: true } }),
  ]);
  if (!co) return null;
  const edit = can(user, "clients", "EDIT");
  const today = riyadhToday();
  const items = companyItems(co, co.compliance, today).filter((i) => i.state !== "na" && i.state !== "missing");
  const owners = co.owners.map((o) => ({ ...o, share: Number(o.share), capital: o.capital != null ? Number(o.capital) : null }));
  const capital = co.capital != null ? Number(co.capital) : null;
  const managers = reps.filter((r) => /مدير|رئيس|مالك|شريك/.test(r.role ?? "") || r.canSign);

  const facts: [string, React.ReactNode, React.ElementType][] = [
    ["رقم السجل التجاري", co.crNumber && <span dir="ltr" className="nx-num">{co.crNumber}</span>, Hash],
    ["الرقم الموحد للمنشأة", co.unifiedNumber && <span dir="ltr" className="nx-num">{co.unifiedNumber}</span>, Hash],
    ["الرقم الضريبي (VAT)", co.vatNumber && <span dir="ltr" className="nx-num">{co.vatNumber}</span>, Landmark],
    ["رقم المنشأة في التأمينات", co.gosiNumber && <span dir="ltr" className="nx-num">{co.gosiNumber}</span>, Landmark],
    ["رقم ملف مكتب العمل", co.molFileNumber && <span dir="ltr" className="nx-num">{co.molFileNumber}</span>, Hash],
    ["رأس المال", capital != null && <span><span className="nx-num">{fmt(capital)}</span> ريال سعودي</span>, Wallet],
    ["الكيان القانوني", co.legalForm, Building2],
    ["تاريخ التأسيس", co.foundedAt && formatDate(co.foundedAt), CalendarDays],
    ["المقر الرئيسي", [co.city, co.district].filter(Boolean).join(" — ") || null, MapPin],
    ["النشاط الرئيسي", co.activity, Store],
  ];
  const copy = [
    `${co.name}${co.legalForm ? ` (${co.legalForm})` : ""}`,
    ...facts.filter(([, v]) => v).map(([l]) => {
      const raw: Record<string, string | null> = {
        "رقم السجل التجاري": co.crNumber, "الرقم الموحد للمنشأة": co.unifiedNumber, "الرقم الضريبي (VAT)": co.vatNumber, "رقم المنشأة في التأمينات": co.gosiNumber,
        "رقم ملف مكتب العمل": co.molFileNumber, "رأس المال": capital != null ? `${fmt(capital)} ريال سعودي` : null, "الكيان القانوني": co.legalForm,
        "تاريخ التأسيس": co.foundedAt ? formatDate(co.foundedAt) : null, "المقر الرئيسي": [co.city, co.district].filter(Boolean).join(" — ") || null, "النشاط الرئيسي": co.activity,
      };
      return `${l}: ${raw[l]}`;
    }),
    co.nationalAddress ? `العنوان الوطني المختصر: ${co.nationalAddress}` : null,
  ].filter(Boolean).join("\n");

  return (
    <div className="nx space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] [&>*]:min-w-0">
        <section className="nx-card space-y-4 border-[var(--id-gold)]/25 bg-[#132232]">
          <div className="flex flex-wrap items-center gap-2">
            <Award size={20} className="text-[var(--id-gold-hi)]" aria-hidden="true" />
            <h2 className="nx-h">الهوية الرقمية للمنشأة</h2>
            <span className="ms-auto flex items-center gap-2">
              <CopyText text={copy} />
              {edit && <Link href={`/clients/companies/${co.id}`} className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-xs text-[#c8d3dc] hover:bg-white/5"><Pencil size={13} /> تعديل</Link>}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#0f1c2b] p-3">
            <span className="grid size-14 place-items-center rounded-xl border border-[var(--id-gold)]/60 bg-[#1d2b3c] text-[var(--id-gold-hi)]"><Building2 size={26} aria-hidden="true" /></span>
            <div className="min-w-0">
              <Link href={`/clients/companies/${co.id}`} className="text-lg font-bold text-white hover:underline">{co.name}</Link>
              <div className="text-xs text-[#c9b48a]">{co.legalForm ?? "الكيان القانوني غير مسجّل"} · <span dir="ltr">{companyCode(co.number)}</span></div>
            </div>
            <span className={`ms-auto rounded-full px-3 py-1 text-xs font-semibold ${STATUS_TONE[co.status]}`}>حالة المنشأة: {COMPANY_STATUS_LABELS[co.status]}</span>
          </div>
          <dl className="grid gap-2.5 sm:grid-cols-2">
            {facts.map(([l, v, Icon]) => (
              <div key={l} className="flex items-center gap-3 rounded-xl border border-white/5 bg-[#0f1c2b] px-3 py-2.5">
                <Icon size={18} className="shrink-0 text-[var(--id-gold)]" aria-hidden="true" />
                <div className="min-w-0"><dt className="text-[11px] text-[#9fb0bd]">{l}</dt><dd className="truncate text-sm font-semibold text-white">{v || <span className="font-normal text-[#7d8f9c]">غير مسجّل</span>}</dd></div>
              </div>
            ))}
          </dl>
        </section>

        <aside className="space-y-4">
          <section className="nx-card border-[var(--id-gold)]/25 bg-[#132232]">
            <h2 className="nx-title mb-3">معلومات سريعة</h2>
            <ul className="space-y-2.5 text-sm">
              <li className="flex items-center gap-2"><Award size={17} className="text-[var(--id-gold-hi)]" /> عدد التراخيص<b className="nx-num ms-auto text-white">{items.length}</b></li>
              <li className="flex items-center gap-2"><CheckCircle2 size={17} className="text-emerald-400" /> سارية<b className="nx-num ms-auto text-emerald-300">{items.filter((i) => i.state === "ok").length}</b></li>
              <li className="flex items-center gap-2"><ShieldAlert size={17} className="text-rose-400" /> تحتاج متابعة<b className="nx-num ms-auto text-rose-300">{items.filter((i) => i.state === "soon" || i.state === "expired").length}</b></li>
            </ul>
            <Link href={`/clients/directory/${clientId}?tab=licenses&co=${co.id}`} className="nx-link mt-3">محفظة التراخيص ←</Link>
          </section>
          <section className="nx-card border-[var(--id-gold)]/25 bg-[#132232]">
            <h2 className="nx-title mb-3 flex items-center gap-2"><Users size={17} className="text-[var(--id-gold-hi)]" /> المديرون</h2>
            {managers.length ? (
              <ul className="space-y-2 text-sm">
                {managers.map((m) => (
                  <li key={m.id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium text-white">{m.name}</span>
                    <span className="shrink-0 rounded-full bg-[var(--id-gold)]/15 px-2 py-0.5 text-[11px] text-[var(--id-gold-hi)]">{m.role ?? (m.canSign ? "مخوّل بالتوقيع" : "مفوّض")}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-xs text-[#9fb0bd]">لا يوجد مديرون مسجّلون. يُضافون من «المفوّضون» بصفة مدير.</p>}
            <Link href={`/clients/directory/${clientId}?tab=representatives`} className="nx-link mt-3">المفوّضون ←</Link>
          </section>
        </aside>
      </div>

      <section className="nx-card space-y-4 border-[var(--id-gold)]/25 bg-[#0f1c2b]">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="nx-h">الشركاء وهيكل الملكية</h2>
          <span className="text-xs text-[#9fb0bd]">قيمة الحصة = رأس المال × نسبة الملكية</span>
        </div>
        {owners.length || capital != null ? (
          <OwnershipChart company={{ name: co.name, legalForm: co.legalForm, crNumber: co.crNumber, capital, foundedAt: co.foundedAt }} owners={owners} />
        ) : <p className="text-sm text-[#9fb0bd]">لم يُسجَّل شركاء لهذه الشركة بعد.</p>}
        {owners.length > 0 && (
          <div className="overflow-x-auto">
            <table className="nx-table min-w-[560px]">
              <thead><tr><th>الشريك</th><th>النوع</th><th>الجنسية / الدولة</th><th>النسبة</th><th>قيمة الحصة</th>{edit && <th />}</tr></thead>
              <tbody>
                {owners.map((o) => (
                  <tr key={o.id}>
                    <td className="font-medium">{o.name}{o.isParent && <span className="ms-2 rounded-full bg-[var(--id-gold)]/15 px-2 py-0.5 text-[11px] text-[var(--id-gold-hi)]">الشركة الأم</span>}</td>
                    <td>{OWNER_KIND_LABELS[o.kind]}</td>
                    <td>{o.country ?? "—"}</td>
                    <td className="nx-num">{o.share}%</td>
                    <td className="nx-num">{capital != null ? `${fmt((capital * o.share) / 100)} ريال` : "—"}</td>
                    {edit && (
                      <td className="whitespace-normal">
                        <div className="flex gap-2">
                          <details className="relative">
                            <summary className="cursor-pointer list-none text-xs text-[var(--id-gold-hi)] hover:underline">تعديل</summary>
                            <div className="fixed inset-x-3 top-20 z-40 max-h-[80vh] overflow-y-auto rounded-xl bg-white p-4 sm:absolute sm:inset-x-auto sm:end-0 sm:top-auto sm:mt-2 sm:w-[40rem] sm:max-w-[90vw] text-neutral-900 shadow-2xl">
                              <ActionForm action={saveOwner} submitLabel="حفظ" resetOnSuccess={false}><OwnerFields companyId={co.id} o={o} /></ActionForm>
                            </div>
                          </details>
                          <ConfirmForm action={deleteOwner} confirm={`حذف الشريك «${o.name}»؟`} fields={{ id: o.id }} label="حذف" className="text-xs text-rose-300 hover:underline" />
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {edit && (
          <div className="rounded-xl bg-white p-1 text-neutral-900">
            <Collapsible label="إضافة شريك أو شركة أم">
              <ActionForm action={saveOwner} submitLabel="إضافة"><OwnerFields companyId={co.id} /></ActionForm>
            </Collapsible>
          </div>
        )}
      </section>
    </div>
  );
}
