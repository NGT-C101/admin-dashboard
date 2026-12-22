// الالتزامات النظامية للشركة: مؤشر الامتثال + قائمة البنود الثابتة والإضافية + تعديل مباشر + معاملة تجديد
import Link from "next/link";
import type { CompanyCompliance } from "@prisma/client";
import { RefreshCcw } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import { deleteCompliance, saveCompliance } from "@/app/(dashboard)/clients/compliance-actions";
import { daysText } from "@/lib/clients";
import { ITEM_STATE_LABELS, ITEM_STATE_STYLES, type ItemState, companyItems, complianceScore, scoreTone } from "@/lib/compliance";
import { formatDate } from "@/lib/format";
import { dayInput } from "@/lib/pr";

type R = CompanyCompliance & { openTx: { id: string; number: number }[] };
type Item = ReturnType<typeof companyItems<R>>[number];
const DAY = 86400000;

export function ScoreRing({ score, size = "md", dark }: { score: number | null; size?: "sm" | "md"; dark?: boolean }) {
  const s = size === "sm" ? "size-12" : "size-24";
  return (
    <div className={`relative ${s}`}>
      <svg viewBox="0 0 84 84" className={`${s} -rotate-90`} aria-hidden="true">
        <circle cx="42" cy="42" r="34" fill="none" stroke={dark ? "rgba(255,255,255,.12)" : "rgba(120,120,120,.18)"} strokeWidth="8" />
        <circle className="fx-ring" cx="42" cy="42" r="34" fill="none" stroke={scoreTone(score)} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${((score ?? 0) / 100) * 213.6} 213.6`} />
      </svg>
      <span className={`absolute inset-0 flex items-center justify-center stat-value ${size === "sm" ? "text-xs" : "text-2xl"} ${dark ? "text-white" : ""}`}>{score == null ? "—" : `${score}%`}</span>
    </div>
  );
}

export function complianceHref(companyId: string, it: Item, serviceId: string | null) {
  const v = it.view;
  const q = new URLSearchParams({
    companyId,
    title: `تجديد ${it.title}`,
    description: v?.expiryDate ? `${it.title}${v.number ? ` رقم ${v.number}` : ""}: ينتهي ${formatDate(v.expiryDate)}` : `استخراج/تحديث ${it.title}`,
    ...(it.record ? { complianceId: it.record.id } : {}),
    ...(serviceId ? { serviceId } : {}),
  });
  return `/requests/all/new?${q}`;
}

function ItemForm({ companyId, it }: { companyId: string; it?: Item }) {
  const isNew = !it;
  const isCR = it?.key === "CR";
  const v = it?.view;
  return (
    <ActionForm action={saveCompliance} submitLabel={isNew ? "إضافة البند" : "حفظ"} resetOnSuccess={isNew}>
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="key" value={it?.key ?? "NEW"} />
      <FieldGrid>
        {(isNew || it?.kind === "OTHER") && <Field label="اسم البند"><input name="title" required defaultValue={it?.title} className="input" list="compliance-titles" placeholder="مثال: ترخيص هيئة الغذاء والدواء" /><datalist id="compliance-titles"><option value="رخصة الاستثمار" /><option value="الترخيص الصناعي" /><option value="شهادة سلامة (الدفاع المدني)" /></datalist></Field>}
        <Field label={isCR ? "رقم السجل" : "الرقم"}><input name="number" dir="ltr" defaultValue={v?.number ?? ""} className="input" /></Field>
        {!isCR && <Field label="تاريخ الإصدار"><DateField name="issueDate" defaultValue={dayInput(v?.issueDate)} /></Field>}
        {(isNew || it!.expires) && <Field label="تاريخ الانتهاء"><DateField name="expiryDate" defaultValue={dayInput(v?.expiryDate)} /></Field>}
        {!isCR && <Field label="ملاحظات" wide><input name="notes" defaultValue={it?.record?.notes ?? ""} className="input" /></Field>}
        {!isCR && !isNew && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="notApplicable" defaultChecked={!!it?.record?.notApplicable} className="size-4" /> لا ينطبق على هذه الشركة (لا يُحسب في المؤشر)
          </label>
        )}
      </FieldGrid>
      {it?.hint && <p className="text-xs text-neutral-500">{it.hint}</p>}
    </ActionForm>
  );
}

function ExpiryText({ d, state, today }: { d: Date | null | undefined; state: ItemState; today: Date }) {
  if (!d) return <span className="text-neutral-400">—</span>;
  const left = Math.round((d.getTime() - today.getTime()) / DAY);
  return (
    <span className={`whitespace-nowrap ${state === "expired" ? "text-rose-600 font-semibold" : state === "soon" ? "text-amber-600 font-semibold" : ""}`}>
      {formatDate(d)}
      {(state === "expired" || state === "soon") && <span className="block text-[11px]">{left < 0 ? `منتهٍ منذ ${daysText(-left)}` : left === 0 ? "ينتهي اليوم" : `متبقٍ ${daysText(left)}`}</span>}
    </span>
  );
}

export default function ComplianceSection({ company, records, today, edit, manage, canTx, services, editKey, crOpenTx }: {
  company: { id: string; crExpiry: Date | null; crNumber: string | null };
  records: R[]; today: Date; edit: boolean; manage: boolean; canTx: boolean;
  services: Record<string, string | null>; editKey?: string; crOpenTx: { id: string; number: number } | null;
}) {
  const items = companyItems(company, records, today);
  const score = complianceScore(items.map((i) => i.state));
  const count = (s: ItemState) => items.filter((i) => i.state === s).length;
  const editing = editKey ? items.find((i) => i.key === editKey) : undefined;
  const base = `/clients/companies/${company.id}?tab=compliance`;

  return (
    <div className="space-y-4">
      <div className="card flex flex-col items-center gap-4 p-4 sm:flex-row">
        <ScoreRing score={score} />
        <div className="flex-1 space-y-1 text-center sm:text-start">
          <h2 className="font-semibold">مؤشر الامتثال النظامي</h2>
          <p className="text-xs text-neutral-500">البند الساري يُحسب كاملاً، وما ينتهي خلال 30 يوماً نصفاً، والمنتهي أو غير المسجّل صفراً. البنود غير المنطبقة لا تدخل في الحساب.</p>
          <div className="flex flex-wrap justify-center gap-2 pt-1 sm:justify-start">
            {(["ok", "soon", "expired", "missing", "na"] as const).map((s) => count(s) > 0 && <Badge key={s} className={ITEM_STATE_STYLES[s]}>{ITEM_STATE_LABELS[s]}: {count(s)}</Badge>)}
          </div>
        </div>
      </div>

      {editing && edit && (
        <section className="card p-4 space-y-3">
          <div className="flex items-center gap-2"><h3 className="font-semibold">تحديث: {editing.title}</h3><Link href={base} className="link ms-auto text-sm">إغلاق</Link></div>
          <ItemForm companyId={company.id} it={editing} />
        </section>
      )}
      {edit && !editing && <Collapsible label="إضافة بند آخر (ترخيص أو شهادة خاصة بالنشاط)"><ItemForm companyId={company.id} /></Collapsible>}

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-xs text-neutral-500">
            <tr><th className="p-3 text-start">البند</th><th className="p-3 text-start">الحالة</th><th className="p-3 text-start">الرقم</th><th className="p-3 text-start">الإصدار</th><th className="p-3 text-start">الانتهاء</th><th className="p-3" /></tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {items.map((it) => {
              const open = it.key === "CR" ? crOpenTx : it.record?.openTx[0] ?? null;
              const needs = it.state === "expired" || it.state === "soon";
              return (
                <tr key={it.key} className={it.state === "na" ? "opacity-60" : ""}>
                  <td className="p-3">
                    <div className="font-semibold">{it.title}</div>
                    {it.record?.notes && <div className="text-xs text-neutral-500">{it.record.notes}</div>}
                  </td>
                  <td className="p-3"><Badge className={ITEM_STATE_STYLES[it.state]}>{ITEM_STATE_LABELS[it.state]}</Badge></td>
                  <td className="p-3">{it.view?.number ? <span dir="ltr">{it.view.number}</span> : <span className="text-neutral-400">—</span>}</td>
                  <td className="p-3 whitespace-nowrap">{it.view?.issueDate ? formatDate(it.view.issueDate) : <span className="text-neutral-400">—</span>}</td>
                  <td className="p-3">{it.expires ? <ExpiryText d={it.view?.expiryDate} state={it.state} today={today} /> : <span className="text-xs text-neutral-400">لا ينتهي</span>}</td>
                  <td className="p-3">
                    <div className="flex items-center justify-end gap-3 whitespace-nowrap text-xs">
                      {open ? <Link href={`/requests/all/${open.id}`} className="link">معاملة جارية</Link>
                        : needs && canTx && (
                          <Link href={complianceHref(company.id, it, services[it.key] ?? null)} className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"><RefreshCcw size={13} /> معاملة تجديد</Link>
                        )}
                      {edit && <Link href={`${base}&edit=${it.key}`} className="link">{it.state === "missing" ? "تسجيل" : "تحديث"}</Link>}
                      {manage && it.record && it.kind === "OTHER" && <ConfirmForm action={deleteCompliance} fields={{ id: it.record.id }} confirm={`حذف بند «${it.title}»؟`} label="حذف" className="text-rose-600 hover:underline" />}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
