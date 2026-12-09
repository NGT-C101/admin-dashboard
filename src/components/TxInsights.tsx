// بطاقات الذكاء في صفحة المعاملة: الموعد المتوقع ومؤشر الخطر، قائمة الفحص قبل الرفع، والمعاملات المشابهة
import Link from "next/link";
import { History, ListChecks, ShieldAlert, Sparkles } from "lucide-react";
import Badge from "@/components/ui/Badge";
import { markChecklist } from "@/app/(dashboard)/requests/insights-actions";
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
export function ChecklistCard({ items, txId, canMark, last }: { items: Item[]; txId: string; canMark: boolean; last: { at: Date; by: string } | null }) {
  if (!items.length) return null;
  return (
    <div className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><ListChecks size={16} /> قبل الرفع: تأكّد من هذه البنود</h2>
      <p className="mt-0.5 text-xs text-neutral-500">ملاحظات ورفض الجهات التي تكررت سابقاً في هذه الخدمة — تفاديها يمنع الرفض.</p>
      <ul className="mt-2 space-y-1.5 text-sm">
        {items.map((i) => (
          <li key={i.reason}>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1 size-4 shrink-0 accent-brand-600" />
              <span>{i.reason} <span className="text-xs text-neutral-500">({i.count === 1 ? "مرة" : `${i.count} مرات`}{i.rejected ? `، منها ${i.rejected} رفض` : ""})</span>
                {i.details && <span className="block text-xs text-neutral-500">{i.details.slice(0, 160)}</span>}</span>
            </label>
          </li>
        ))}
      </ul>
      {last && <p className="mt-2 text-xs text-emerald-700">✓ راجعها {last.by} — {formatDateTime(last.at)}</p>}
      {canMark && (
        <form action={markChecklist} className="mt-2">
          <input type="hidden" name="id" value={txId} /><input type="hidden" name="n" value={items.length} />
          <button className="btn-secondary !py-1.5 !text-xs">راجعت القائمة قبل الرفع</button>
        </form>
      )}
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
