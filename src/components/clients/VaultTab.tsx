// تبويب «بطاقات العميل»: بيانات دخول المنصات الحكومية مشفّرة — لمن له «إدارة» العملاء فقط، وكل إظهار مسجَّل
import { History, KeyRound, LockKeyhole, ShieldAlert } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import GovLogo from "@/components/clients/GovLogo";
import RevealSecret from "@/components/clients/RevealSecret";
import { deleteCredential, saveCredential } from "@/app/(dashboard)/clients/vault-actions";
import { db } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import { PLATFORMS, platformOf, vaultReady } from "@/lib/vault";

const FIELD_LABELS: Record<string, string> = { username: "اسم المستخدم", secret: "كلمة المرور", phone: "الجوال المرتبط" };

function CredFields({ clientId, companies, c }: { clientId: string; companies: { id: string; name: string }[]; c?: { id: string; platform: string; label: string | null; companyId: string | null; hint: string | null } }) {
  return (
    <FieldGrid>
      <input type="hidden" name="clientId" value={clientId} />
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field label="المنصة *">
        <select name="platform" defaultValue={c?.platform ?? "nafath"} className="input">{PLATFORMS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select>
      </Field>
      <Field label="اسم المنصة (إن كانت «أخرى»)"><input name="label" defaultValue={c?.label ?? ""} className="input" /></Field>
      <Field label="الشركة">
        <select name="companyId" defaultValue={c?.companyId ?? ""} className="input"><option value="">العميل نفسه</option>{companies.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </Field>
      <Field label={c ? "اسم المستخدم / رقم الهوية (اتركه فارغاً لإبقائه)" : "اسم المستخدم / رقم الهوية"}><input name="username" autoComplete="off" dir="ltr" className="input" /></Field>
      <Field label={c ? "كلمة المرور (اتركها فارغة لإبقائها)" : "كلمة المرور (لا تُحفظ لنفاذ)"}><input name="secret" type="password" autoComplete="new-password" dir="ltr" className="input" /></Field>
      <Field label={c ? "الجوال المرتبط (اتركه فارغاً لإبقائه)" : "الجوال المرتبط (نفاذ / أبشر)"}><input name="phone" inputMode="tel" autoComplete="off" dir="ltr" className="input" /></Field>
      <Field label="ملاحظة غير سرية"><input name="hint" defaultValue={c?.hint ?? ""} placeholder="مثال: الحساب باسم المدير العام" className="input" /></Field>
    </FieldGrid>
  );
}

export default async function VaultTab({ clientId }: { clientId: string }) {
  const ready = vaultReady();
  const [creds, companies, reveals] = await Promise.all([
    db.clientCredential.findMany({
      where: { clientId }, orderBy: { createdAt: "asc" },
      select: {
        id: true, platform: true, label: true, hint: true, companyId: true, updatedAt: true,
        usernameEnc: true, secretEnc: true, phoneEnc: true,
        company: { select: { name: true } }, createdBy: { select: { name: true } },
        _count: { select: { reveals: true } },
      },
    }),
    db.company.findMany({ where: { clientId }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
    db.credentialReveal.findMany({
      where: { credential: { clientId } }, orderBy: { createdAt: "desc" }, take: 15,
      select: { id: true, field: true, createdAt: true, user: { select: { name: true } }, credential: { select: { platform: true, label: true } } },
    }),
  ]);

  return (
    <div className="nx space-y-4 print:hidden">
      <section className="nx-card space-y-3 border-[#c9a45c]/25 bg-[#0f1c2b]">
        <div className="flex flex-wrap items-center gap-3">
          <KeyRound size={22} className="text-[#e7cf95]" aria-hidden="true" />
          <div>
            <h2 className="nx-h">بطاقات العميل</h2>
            <p className="text-xs text-[#9fb0bd]">بيانات دخول المنصات الحكومية للعميل، مشفّرة على الخادم</p>
          </div>
        </div>
        <ul className="grid gap-2 text-xs text-[#c8d3dc] sm:grid-cols-2">
          <li className="flex gap-2"><LockKeyhole size={14} className="mt-0.5 shrink-0 text-[#e7cf95]" aria-hidden="true" /> القيم مشفّرة بمفتاح على الخادم فقط، ولا تظهر إلا بزر «إظهار» وتختفي بعد 30 ثانية.</li>
          <li className="flex gap-2"><History size={14} className="mt-0.5 shrink-0 text-[#e7cf95]" aria-hidden="true" /> كل إظهار يُسجَّل باسم الموظف ووقته.</li>
          <li className="flex gap-2"><ShieldAlert size={14} className="mt-0.5 shrink-0 text-[#e7cf95]" aria-hidden="true" /> لا تُرسل لفوزي، ولا تدخل في التصدير أو الطباعة أو شاشة المكتب.</li>
          <li className="flex gap-2"><ShieldAlert size={14} className="mt-0.5 shrink-0 text-[#e7cf95]" aria-hidden="true" /> نفاذ: يُسجَّل الجوال المرتبط فقط، ولا تُحفظ كلمة مروره.</li>
        </ul>
        {!ready && (
          <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-sm text-amber-100">
            مفتاح التشفير لم يُضبط على الخادم بعد، فلا يمكن حفظ البطاقات أو إظهارها. يضيفه مدير النظام مرة واحدة في ملف الإعدادات على الخادم (VAULT_KEY).
          </p>
        )}
      </section>

      <section className="nx-card space-y-3 border-[#c9a45c]/25 bg-[#0f1c2b]">
        {creds.length ? (
          <ul className="grid gap-3 lg:grid-cols-2 [&>*]:min-w-0">
            {creds.map((c) => {
              const pf = platformOf(c.platform);
              return (
                <li key={c.id} className="space-y-2 rounded-2xl border border-white/10 bg-gradient-to-b from-[#16273a] to-[#101e2d] p-4">
                  <div className="flex items-start gap-3">
                    <GovLogo gov={pf.gov} size={40} />
                    <div className="min-w-0 flex-1">
                      <b className="text-sm text-white">{c.platform === "OTHER" ? c.label : pf.name}</b>
                      <div className="truncate text-[11px] text-[#9fb0bd]">{c.company?.name ?? "العميل نفسه"}{c.hint ? ` · ${c.hint}` : ""}</div>
                    </div>
                  </div>
                  <div className="space-y-1.5 rounded-xl bg-black/20 p-3">
                    {c.usernameEnc && <RevealSecret id={c.id} field="username" label={FIELD_LABELS.username} />}
                    {c.secretEnc && <RevealSecret id={c.id} field="secret" label={FIELD_LABELS.secret} />}
                    {c.phoneEnc && <RevealSecret id={c.id} field="phone" label={FIELD_LABELS.phone} />}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#9fb0bd]">
                    <span>آخر تحديث {formatDate(c.updatedAt)} · أضافها {c.createdBy.name} · أُظهرت {c._count.reveals} مرة</span>
                    {ready && (
                      <span className="ms-auto flex items-center gap-2">
                        <details className="relative">
                          <summary className="cursor-pointer list-none rounded-lg border border-[#c9a45c]/40 px-2.5 py-1 text-xs text-[#f3dfa6] hover:bg-[#c9a45c]/10">تعديل</summary>
                          <div className="fixed inset-x-3 top-20 z-40 max-h-[80vh] overflow-y-auto rounded-xl bg-white p-4 text-neutral-900 shadow-2xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-auto sm:mt-2 sm:w-[40rem] sm:max-w-[90vw]">
                            <ActionForm action={saveCredential} submitLabel="حفظ" resetOnSuccess={false}><CredFields clientId={clientId} companies={companies} c={{ id: c.id, platform: c.platform, label: c.label, companyId: c.companyId, hint: c.hint }} /></ActionForm>
                          </div>
                        </details>
                        <ConfirmForm action={deleteCredential} confirm={`حذف بطاقة «${c.platform === "OTHER" ? c.label : pf.name}»؟ لا يمكن استرجاعها.`} fields={{ id: c.id }} label="حذف" className="text-xs text-rose-300 hover:underline" />
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <p className="rounded-xl bg-white/5 p-6 text-center text-sm text-[#9fb0bd]">لم تُسجَّل بطاقات لهذا العميل.</p>}
        {ready && (
          <div className="rounded-xl bg-white p-1 text-neutral-900">
            <Collapsible label="إضافة بطاقة">
              <ActionForm action={saveCredential} submitLabel="إضافة"><CredFields clientId={clientId} companies={companies} /></ActionForm>
            </Collapsible>
          </div>
        )}
      </section>

      {reveals.length > 0 && (
        <section className="nx-card border-[#c9a45c]/25 bg-[#0f1c2b]">
          <h3 className="nx-h mb-2 flex items-center gap-2 text-base"><History size={18} className="text-[#e7cf95]" aria-hidden="true" /> سجل الإظهار</h3>
          <ul className="divide-y divide-white/5 text-xs text-[#c8d3dc]">
            {reveals.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-x-3 py-1.5">
                <span className="text-white">{r.user.name}</span>
                <span>{FIELD_LABELS[r.field] ?? r.field} — {r.credential.platform === "OTHER" ? r.credential.label : platformOf(r.credential.platform).name}</span>
                <span className="ms-auto text-[#9fb0bd]">{formatDateTime(r.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
