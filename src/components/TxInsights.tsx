// بطاقات الذكاء في صفحة المعاملة: الموعد المتوقع ومؤشر الخطر، قائمة الفحص قبل الرفع، والمعاملات المشابهة
import Link from "next/link";
import { CheckSquare, History, ListChecks, ShieldAlert, Sparkles, Square } from "lucide-react";
import Badge from "@/components/ui/Badge";
import { toggleTxCheck } from "@/app/(dashboard)/requests/checklist-actions";
import { type CheckMark, type Checks, markOf } from "@/lib/service-checklist";
import { formatDate, formatDateTime, txNumber } from "@/lib/format";
import { RISK_LABELS, RISK_STYLES, type Risk, type expectedFinish } from "@/lib/tx-insights";
import { daysAr } from "@/lib/tx-workflow";
import { riyadhToday } from "@/lib/time";

export function InsightCard({ risk, exp, due, open }: { risk: Risk | null; exp: ReturnType<typeof expectedFinish>; due: Date | null; open: boolean }) {
  if (!open || (!exp && !risk?.reasons.length)) return null;
  return (
    <div className={`card p-4 ${risk?.level === "high" ? "ring-2 ring-rose-300" : ""}`}>
      <h2 className="flex items-center gap-2 font-semibold"><Sparkles size={16} /> التوقع والمخاطر</h2>
      {exp && (
        <div className="mt-2 text-sm">
          {exp.date >= riyadhToday()
            ? <p>الإنجاز المتوقع: <b>{formatDate(exp.date)}</b>{exp.latest > exp.date && <span className="text-xs text-neutral-500"> (وقد يمتد حتى {formatDate(exp.latest)})</span>}</p>
            : <p className="font-semibold text-amber-700">تجاوزت المدة المعتادة — كان المتوقع إنجازها في {formatDate(exp.date)}</p>}
          <p className="text-xs text-neutral-500">
            من {exp.n} {exp.n <= 10 ? "معاملات" : "معاملة"} مماثلة منجزة {exp.scope === "entity" ? "للخدمة والجهة نفسيهما" : "للخدمة نفسها"} — المدة الوسيطة {daysAr(Math.max(1, Math.round(exp.median)))}
            {due && exp.date > due && <span className="block font-semibold text-rose-700">المتوقع بعد الموعد المستهدف ({formatDate(due)}).</span>}
          </p>
        </div>
      )}
      {!exp && <p className="mt-1 text-xs text-neutral-500">لا توجد معاملات منجزة كافية لهذه الخدمة لتقدير الموعد (يلزم 3 على الأقل).</p>}
      {risk && (
        <div className="mt-3 border-t border-neutral-100 pt-2">
          <Badge className={RISK_STYLES[risk.level]}><ShieldAlert size={12} className="inline" /> {risk.overdue ? "متأخرة" : RISK_LABELS[risk.level]} · {risk.score}/100</Badge>
          {risk.reasons.length > 0 && <ul className="mt-1.5 list-disc space-y-0.5 ps-5 text-xs">{risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
        </div>
      )}
    </div>
  );
}

type Item = { reason: string; count: number; rejected: number; details: string | null };
// قائمة الفحص قبل التقديم: بنود الخدمة الثابتة + الملاحظات المتكررة من الجهة، وكل بند يُؤشَّر ويُحفظ باسم من راجعه
function CheckRow({ txId, item, mark, canMark, hint }: { txId: string; item: string; mark: CheckMark | null; canMark: boolean; hint?: React.ReactNode }) {
  const label = <span className={mark ? "text-neutral-500 line-through decoration-neutral-300" : ""}>{item}{hint}</span>;
  return (
    <li>
      {canMark ? (
        <form action={toggleTxCheck} className="flex items-start gap-2">
          <input type="hidden" name="id" value={txId} /><input type="hidden" name="item" value={item} />
          <button aria-pressed={!!mark} aria-label={mark ? `إلغاء تأشير: ${item}` : `تأشير: ${item}`} className="mt-0.5 shrink-0 text-neutral-400 hover:text-emerald-600">
            {mark ? <CheckSquare size={18} className="text-emerald-600" aria-hidden="true" /> : <Square size={18} aria-hidden="true" />}
          </button>
          <div className="min-w-0 flex-1 text-start">{label}{mark && <span className="block text-[11px] text-emerald-700">راجعه {mark.by} — {formatDateTime(new Date(mark.at))}</span>}</div>
        </form>
      ) : (
        <div className="flex items-start gap-2">
          {mark ? <CheckSquare size={18} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" /> : <Square size={18} className="mt-0.5 shrink-0 text-neutral-400" aria-hidden="true" />}
          <div className="min-w-0 flex-1">{label}</div>
        </div>
      )}
    </li>
  );
}

export function ChecklistCard({ curated, frequent, checks, txId, canMark, gated }: { curated: string[]; frequent: Item[]; checks: Checks; txId: string; canMark: boolean; gated: boolean }) {
  if (!curated.length && !frequent.length) return null;
  const done = curated.filter((i) => markOf(checks, i)).length;
  return (
    <div className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><ListChecks size={16} /> قبل التقديم: قائمة الفحص
        {curated.length > 0 && <span className={`ms-auto rounded-full px-2 py-0.5 text-xs font-semibold ${done === curated.length ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{done}/{curated.length}</span>}
      </h2>
      {curated.length > 0 && <>
        <p className="mt-0.5 text-xs text-neutral-500">بنود ثابتة لهذه الخدمة{gated ? " — لا تنتقل المعاملة لمرحلة التقديم قبل إكمالها" : ""}.</p>
        <ul className="mt-2 space-y-1.5 text-sm">{curated.map((i) => <CheckRow key={i} txId={txId} item={i} mark={markOf(checks, i)} canMark={canMark} />)}</ul>
      </>}
      {frequent.length > 0 && <>
        <p className={`text-xs text-neutral-500 ${curated.length ? "mt-3 border-t border-neutral-100 pt-2" : "mt-0.5"}`}>ملاحظات ورفض تكرر من الجهة سابقاً في هذه الخدمة — تفاديها يمنع الرفض.</p>
        <ul className="mt-2 space-y-1.5 text-sm">{frequent.map((i) => (
          <CheckRow key={i.reason} txId={txId} item={i.reason} mark={markOf(checks, i.reason)} canMark={canMark}
            hint={<span className="text-xs text-neutral-500"> ({i.count === 1 ? "مرة" : `${i.count} مرات`}{i.rejected ? `، منها ${i.rejected} رفض` : ""})</span>} />
        ))}</ul>
      </>}
    </div>
  );
}

type Similar = { id: string; number: number; title: string; company: string; days: number; assignee: string | null; outputs: number; govNotes: number };
export function SimilarCard({ list, service }: { list: Similar[]; service: string }) {
  if (!list.length) return null;
  return (
    <div className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><History size={16} /> معاملات مشابهة منجزة</h2>
      <p className="mt-0.5 text-xs text-neutral-500">آخر معاملات «{service}» المكتملة — ارجع لمخرجاتها وملاحظاتها.</p>
      <ul className="mt-2 divide-y divide-neutral-100 text-sm">
        {list.map((s) => (
          <li key={s.id} className="py-1.5">
            <Link href={`/requests/all/${s.id}`} className="hover:underline"><b dir="ltr" className="text-brand-700">{txNumber(s.number)}</b> {s.title}</Link>
            <p className="text-xs text-neutral-500">
              {s.company} · أُنجزت في {daysAr(Math.max(1, Math.round(s.days)))}{s.assignee && ` · ${s.assignee}`}{s.outputs > 0 && ` · ${s.outputs === 1 ? "مخرج واحد" : `${s.outputs} مخرجات`}`}{s.govNotes > 0 && ` · ${s.govNotes === 1 ? "ملاحظة جهة واحدة" : `${s.govNotes} ملاحظات جهة`}`}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
