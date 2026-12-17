// أجزاء سجل المخاطر: حقول الخطر، شارة المستوى، مصفوفة الاحتمال × الأثر
import Link from "next/link";
import type { Risk } from "@prisma/client";
import { Field } from "@/components/ui/Field";
import { CELL_STYLES, IMPACT_LABELS, LEVEL_LABELS, LEVEL_STYLES, LIKELIHOOD_LABELS, RISK_CATEGORY_LABELS, RISK_RESPONSE_LABELS, riskLevel, riskScore } from "@/lib/risks";

const SCALE = [1, 2, 3, 4, 5];

export function LevelBadge({ l, i }: { l: number; i: number }) {
  const s = riskScore(l, i), lv = riskLevel(s);
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${LEVEL_STYLES[lv]}`}>{LEVEL_LABELS[lv]} · {s}</span>;
}

function ScaleSelect({ name, labels, value, optional }: { name: string; labels: string[]; value?: number | null; optional?: boolean }) {
  return (
    <select name={name} defaultValue={value ?? (optional ? "" : 3)} className="input">
      {optional && <option value="">—</option>}
      {SCALE.map((n) => <option key={n} value={n}>{n} — {labels[n]}</option>)}
    </select>
  );
}

export function RiskFields({ r, users, prefill }: { r?: Risk; users: { id: string; name: string }[]; prefill?: Partial<Risk> }) {
  const v = r ?? prefill;
  return (
    <div className="space-y-4">
      {r && <input type="hidden" name="id" value={r.id} />}
      {prefill?.signalKey && <input type="hidden" name="signalKey" value={prefill.signalKey} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="عنوان الخطر" wide><input name="title" required maxLength={150} defaultValue={v?.title} placeholder="تعطل النظام الرئيسي لأكثر من يوم" className="input" /></Field>
        <Field label="التصنيف"><select name="category" defaultValue={v?.category ?? "OPERATIONAL"} className="input">{Object.entries(RISK_CATEGORY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="الاحتمال الحالي"><ScaleSelect name="likelihood" labels={LIKELIHOOD_LABELS} value={v?.likelihood} /></Field>
        <Field label="الأثر الحالي"><ScaleSelect name="impact" labels={IMPACT_LABELS} value={v?.impact} /></Field>
        <Field label="الاحتمال المستهدف بعد المعالجة"><ScaleSelect name="targetLikelihood" labels={LIKELIHOOD_LABELS} value={v?.targetLikelihood} optional /></Field>
        <Field label="الأثر المستهدف بعد المعالجة"><ScaleSelect name="targetImpact" labels={IMPACT_LABELS} value={v?.targetImpact} optional /></Field>
        <Field label="أسلوب المعالجة"><select name="response" defaultValue={v?.response ?? "REDUCE"} className="input">{Object.entries(RISK_RESPONSE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="المسؤول عن الخطر">
          <select name="ownerId" defaultValue={v?.ownerId ?? ""} className="input"><option value="">—</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        </Field>
        <Field label="المراجعة كل (يوماً)"><input name="reviewEveryDays" type="number" min={7} max={365} defaultValue={v?.reviewEveryDays ?? 90} className="input" /></Field>
      </div>
      <Field label="السبب أو المصدر"><input name="cause" maxLength={500} defaultValue={v?.cause ?? ""} className="input" /></Field>
      <Field label="الوصف والأثر المتوقع"><textarea name="description" maxLength={2000} rows={3} defaultValue={v?.description ?? ""} className="input" /></Field>
    </div>
  );
}

/** المصفوفة: الصفوف الاحتمال (5 أعلى) والأعمدة الأثر — كل خلية رابط تصفية */
export function RiskMatrix({ m, href, active }: { m: number[][]; href: (l: number, i: number) => string; active?: { l: number; i: number } }) {
  return (
    <div className="overflow-x-auto">
      <table className="mx-auto border-separate border-spacing-1 text-center text-xs">
        <tbody>
          {[5, 4, 3, 2, 1].map((l) => (
            <tr key={l}>
              <th className="pe-2 text-start font-normal text-neutral-600">{l} {LIKELIHOOD_LABELS[l]}</th>
              {SCALE.map((i) => {
                const n = m[l][i], lv = riskLevel(riskScore(l, i));
                const on = active?.l === l && active?.i === i;
                return (
                  <td key={i} className={`h-12 w-16 rounded-md ${CELL_STYLES[lv]} ${on ? "ring-2 ring-navy-700" : ""}`}>
                    {n ? <Link href={href(l, i)} prefetch={false} className="block text-lg font-bold text-navy-900">{n}</Link> : <span className="text-neutral-300">·</span>}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr><th />{SCALE.map((i) => <th key={i} className="pt-1 font-normal text-neutral-600">{i} {IMPACT_LABELS[i]}</th>)}</tr>
        </tbody>
      </table>
      <p className="mt-2 text-center text-[11px] text-neutral-500">الصفوف: الاحتمال · الأعمدة: الأثر</p>
    </div>
  );
}
