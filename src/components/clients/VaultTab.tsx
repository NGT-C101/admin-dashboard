// تبويب «بطاقات العميل»: بيانات دخول المنصات الحكومية — لمن له «إدارة» العملاء فقط، وكل إظهار مسجَّل
import Link from "next/link";
import { CalendarDays, CheckCircle2, ExternalLink, Filter, History, KeyRound, Layers, LockKeyhole, MoreHorizontal, Pencil, Plus, Search, ShieldAlert, ShieldCheck, FileSpreadsheet } from "lucide-react";
import { SectionHead } from "@/components/clients/v2/ui";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import GovLogo from "@/components/clients/GovLogo";
import RevealSecret from "@/components/clients/RevealSecret";
import { deleteCredential, saveCredential } from "@/app/(dashboard)/clients/vault-actions";
import { db } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import { PLATFORMS, lookOf, platformOf } from "@/lib/vault";

const FIELD_LABELS: Record<string, string> = { username: "اسم المستخدم", secret: "كلمة المرور", phone: "الجوال المرتبط" };

function CredFields({ clientId, companies, c, defaultCompanyId }: { clientId: string; companies: { id: string; name: string }[]; defaultCompanyId?: string; c?: { id: string; platform: string; label: string | null; companyId: string | null; hint: string | null } }) {
  return (
    <FieldGrid>
      <input type="hidden" name="clientId" value={clientId} />
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field label="المنصة *">
        <select name="platform" defaultValue={c?.platform ?? "nafath"} className="input">{PLATFORMS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select>
      </Field>
      <Field label="اسم المنصة (إن كانت «أخرى»)"><input name="label" defaultValue={c?.label ?? ""} className="input" /></Field>
      <Field label="الشركة">
        <select name="companyId" defaultValue={c ? c.companyId ?? "" : defaultCompanyId ?? ""} className="input"><option value="">العميل نفسه</option>{companies.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </Field>
      <Field label={c ? "اسم المستخدم / رقم الهوية (اتركه فارغاً لإبقائه)" : "اسم المستخدم / رقم الهوية"}><input name="username" autoComplete="off" dir="ltr" className="input" /></Field>
      <Field label={c ? "كلمة المرور (اتركها فارغة لإبقائها)" : "كلمة المرور"}><input name="secret" type="password" autoComplete="new-password" dir="ltr" className="input" /></Field>
      <Field label={c ? "الجوال المرتبط (اتركه فارغاً لإبقائه)" : "الجوال المرتبط (نفاذ / أبشر)"}><input name="phone" inputMode="tel" autoComplete="off" dir="ltr" className="input" /></Field>
      <Field label="ملاحظة غير سرية"><input name="hint" defaultValue={c?.hint ?? ""} placeholder="مثال: الحساب باسم المدير العام" className="input" /></Field>
    </FieldGrid>
  );
}

/** companyId: عرض بطاقات شركة واحدة فقط (من صفحة الشركة) */
export default async function VaultTab({ clientId, base, q = "", co = "", companyId }: { clientId: string; base?: string; q?: string; co?: string; companyId?: string }) {
  const scope = companyId ? { clientId, companyId } : { clientId };
  const ready = true;
  const [all, companies, reveals] = await Promise.all([
    db.clientCredential.findMany({
      where: scope, orderBy: { createdAt: "asc" },
      select: {
        id: true, platform: true, label: true, hint: true, companyId: true, updatedAt: true,
        usernameEnc: true, secretEnc: true, phoneEnc: true,
        company: { select: { name: true } }, createdBy: { select: { name: true } },
        _count: { select: { reveals: true } },
      },
    }),
    db.company.findMany({ where: { clientId }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
    db.credentialReveal.findMany({
      where: { credential: scope }, orderBy: { createdAt: "desc" }, take: 15,
      select: { id: true, field: true, createdAt: true, user: { select: { name: true } }, credential: { select: { platform: true, label: true } } },
    }),
  ]);
  const nameOf = (c: { platform: string; label: string | null }) => (c.platform === "OTHER" ? c.label ?? "منصة أخرى" : platformOf(c.platform).name);
  const norm = (x: string) => x.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").toLowerCase();
  const creds = all.filter((c) => (companyId || !co || (co === "self" ? !c.companyId : c.companyId === co))
    && (!q || norm(`${nameOf(c)} ${lookOf(c.platform, c.label).desc ?? ""} ${c.hint ?? ""} ${c.company?.name ?? ""}`).includes(norm(q))));
  const active = all.filter((c) => c.usernameEnc || c.secretEnc || c.phoneEnc).length;
  const last = all.reduce<Date | null>((m, c) => (!m || c.updatedAt > m ? c.updatedAt : m), null);

  return (
    <div className="space-y-5 print:hidden">
      <SectionHead icon={Layers} title={companyId ? "بطاقات الشركة" : "بطاقات العميل"} sub={companyId ? "بيانات الدخول للمنصات الحكومية والخدمية الخاصة بهذه الشركة" : "إدارة بيانات الدخول للمنصات الحكومية والخدمية الخاصة بالعميل"}
        actions={<>
          <form action={base} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="tab" value="vault" />
            {!companyId && <label className="cl-field w-52"><Filter size={18} aria-hidden="true" />
              <select name="vc" defaultValue={co} aria-label="التصنيف">
                <option value="">كل التصنيفات</option><option value="self">العميل نفسه</option>
                {companies.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>}
            <label className="cl-field w-52"><Search size={18} aria-hidden="true" /><input name="vq" defaultValue={q} placeholder="بحث في البطاقات..." aria-label="بحث في البطاقات" /></label>
            <button className="sr-only">بحث</button>
          </form>
          {companyId && <Link href={`/clients/directory/${clientId}?tab=vault`} className="cl-pill"><Layers size={16} aria-hidden="true" /> كل بطاقات العميل</Link>}
          <Link href="/clients/vault-import" className="cl-pill"><FileSpreadsheet size={16} aria-hidden="true" /> استيراد من Excel</Link>
          {ready && <a href="#vault-add" className="cl-btn-gold"><Plus size={18} aria-hidden="true" /> إضافة بطاقة جديدة</a>}
        </>} />

      {creds.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {creds.map((c) => {
            const pf = lookOf(c.platform, c.label);
            const has = !!(c.usernameEnc || c.secretEnc || c.phoneEnc);
            return (
              <li key={c.id} className="cl-glass flex min-w-0 flex-col [isolation:auto]">
                <div className="flex flex-1 items-start gap-3 p-4 pb-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className={`cl-chip ${has ? "cl-chip-ok" : "cl-chip-muted"}`}>{has ? "مفعّل" : "غير مكتمل"}</span>
                      <GovLogo gov={pf.gov} size={56} />
                    </div>
                    <b className="block font-display text-[17px] font-extrabold leading-snug">{nameOf(c)}</b>
                    <p className="cl-muted text-[13px]">{pf.desc}</p>
                    <p className="cl-muted truncate text-[11px]">{c.company?.name ?? "العميل نفسه"}{c.hint ? ` · ${c.hint}` : ""}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 border-t border-[#c9a14d]/25 px-3 py-2.5">
                  {pf.url && <a href={pf.url} target="_blank" rel="noopener noreferrer" className="cl-pill shrink-0" aria-label={`فتح منصة ${nameOf(c)} في تبويب جديد`} title={pf.url}><ExternalLink size={14} aria-hidden="true" /> فتح المنصة</a>}
                  <details className="group flex-1">
                    <summary className="cl-pill w-full cursor-pointer list-none justify-center"><KeyRound size={14} aria-hidden="true" /> عرض بيانات الدخول</summary>
                    <div className="absolute inset-x-2 bottom-14 z-20 space-y-1.5 rounded-xl border border-[var(--id-gold)]/40 bg-[var(--id-navy-900)] p-3 shadow-2xl">
                      {c.usernameEnc && <RevealSecret id={c.id} field="username" label={FIELD_LABELS.username} />}
                      {c.secretEnc && <RevealSecret id={c.id} field="secret" label={FIELD_LABELS.secret} />}
                      {c.phoneEnc && <RevealSecret id={c.id} field="phone" label={FIELD_LABELS.phone} />}
                      {!has && <p className="text-xs text-[#9fb0bd]">لا توجد بيانات محفوظة لهذه البطاقة.</p>}
                    </div>
                  </details>
                  {ready && (
                    <details>
                      <summary className="cl-icon-btn cursor-pointer list-none" aria-label="تعديل" title="تعديل"><Pencil size={16} /></summary>
                      <div className="fixed inset-x-3 top-20 z-40 max-h-[80vh] overflow-y-auto rounded-xl bg-white p-4 text-neutral-900 shadow-2xl sm:inset-x-auto sm:start-1/2 sm:w-[40rem] sm:max-w-[90vw] sm:-translate-x-1/2">
                        <ActionForm action={saveCredential} submitLabel="حفظ" resetOnSuccess={false}><CredFields clientId={clientId} companies={companies} c={{ id: c.id, platform: c.platform, label: c.label, companyId: c.companyId, hint: c.hint }} /></ActionForm>
                      </div>
                    </details>
                  )}
                  <details className="relative">
                    <summary className="cl-icon-btn cursor-pointer list-none" aria-label="المزيد" title="المزيد"><MoreHorizontal size={18} /></summary>
                    <div className="absolute bottom-11 end-0 z-20 w-56 space-y-2 rounded-xl border border-[var(--id-gold)]/40 bg-[var(--id-navy-900)] p-3 text-[11px] text-[#c8d3dc] shadow-2xl">
                      <p>آخر تحديث {formatDate(c.updatedAt)}</p><p>أضافها {c.createdBy.name}</p><p>أُظهرت {c._count.reveals} مرة</p>
                      {ready && <ConfirmForm action={deleteCredential} confirm={`حذف بطاقة «${nameOf(c)}»؟ لا يمكن استرجاعها.`} fields={{ id: c.id }} label="حذف البطاقة" className="text-xs font-bold text-rose-300 hover:underline" />}
                    </div>
                  </details>
                </div>
              </li>
            );
          })}
        </ul>
      ) : <p className="cl-glass p-8 text-center text-sm cl-muted">{all.length ? "لا توجد بطاقات مطابقة للبحث." : "لم تُسجَّل بطاقات لهذا العميل."}</p>}

      <div className="cl-sumbar grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-x-reverse lg:divide-white/15">
        {([
          [CheckCircle2, "المنصات المفعّلة", `${active} من ${all.length}`, "bg-[#16a34a] text-white"],
          [Layers, "إجمالي البطاقات", `${all.length} ${all.length === 1 ? "بطاقة" : "بطاقات"}`, ""],
          [CalendarDays, "آخر تحديث", last ? formatDate(last) : "—", ""],
          [ShieldCheck, "الوصول", "إدارة العملاء فقط", ""],
        ] as const).map(([I, l, v, tone]) => (
          <div key={l} className="flex items-center gap-3 px-2">
            <span className={`grid size-12 shrink-0 place-items-center rounded-full ${tone || "cl-ico"}`} aria-hidden="true"><I size={24} /></span>
            <div><p className="font-display text-[15px] font-extrabold">{l}</p><p className="cl-muted text-[13px] font-bold">{v}</p></div>
          </div>
        ))}
      </div>

      <section className="nx-card space-y-2 border-[var(--id-gold)]/25 bg-[var(--id-navy-900)] text-[#c8d3dc]">
        <ul className="grid gap-2 text-xs sm:grid-cols-2">
          <li className="flex gap-2"><LockKeyhole size={14} className="mt-0.5 shrink-0 text-[var(--id-gold-hi)]" aria-hidden="true" /> القيم لا تظهر إلا بزر «إظهار» وتختفي بعد 30 ثانية.</li>
          <li className="flex gap-2"><History size={14} className="mt-0.5 shrink-0 text-[var(--id-gold-hi)]" aria-hidden="true" /> كل إظهار يُسجَّل باسم الموظف ووقته.</li>
          <li className="flex gap-2"><ShieldAlert size={14} className="mt-0.5 shrink-0 text-[var(--id-gold-hi)]" aria-hidden="true" /> لا تُرسل لفوزي، ولا تدخل في التصدير أو الطباعة أو شاشة المكتب.</li>
        </ul>
      </section>

      {ready && (
        <div id="vault-add" className="scroll-mt-24 rounded-xl bg-white p-1 text-neutral-900">
          <Collapsible label="إضافة بطاقة">
            <ActionForm action={saveCredential} submitLabel="إضافة"><CredFields clientId={clientId} companies={companies} defaultCompanyId={companyId} /></ActionForm>
          </Collapsible>
        </div>
      )}

      {reveals.length > 0 && (
        <section className="nx-card border-[var(--id-gold)]/25 bg-[var(--id-navy-900)] text-[#c8d3dc]">
          <h3 className="mb-2 flex items-center gap-2 font-display text-base font-bold text-[#f6e2b0]"><History size={18} className="text-[var(--id-gold-hi)]" aria-hidden="true" /> سجل الإظهار</h3>
          <ul className="divide-y divide-white/5 text-xs">
            {reveals.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-x-3 py-1.5">
                <span className="text-white">{r.user.name}</span>
                <span>{FIELD_LABELS[r.field] ?? r.field} — {nameOf(r.credential)}</span>
                <span className="ms-auto text-[#9fb0bd]">{formatDateTime(r.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
