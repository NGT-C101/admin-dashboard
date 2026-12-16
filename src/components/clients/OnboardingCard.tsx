// بطاقة استلام العميل الجديد: الخطوات المنجزة والمتبقية
import Link from "next/link";
import { ArrowLeft, Check, Circle } from "lucide-react";
import type { ClientCheck } from "@/lib/client-quality";
import { toggleOnboarded } from "@/app/(dashboard)/clients/onboarding-actions";

export default function OnboardingCard({ c, edit, compact }: { c: ClientCheck; edit: boolean; compact?: boolean }) {
  const pct = Math.round((c.stepsDone / c.steps.length) * 100);
  const all = c.stepsDone === c.steps.length;
  const nextStep = c.steps.find((s) => !s.done);
  return (
    <div className={compact ? "space-y-2" : "card space-y-3 p-5"}>
      <div className="flex flex-wrap items-center gap-2">
        {compact ? <Link href={`/clients/directory/${c.id}`} className="link font-semibold">{c.name}</Link> : <h2 className="font-semibold">استلام العميل الجديد</h2>}
        <span className="text-xs text-neutral-500">{c.stepsDone} من {c.steps.length} خطوات{c.manager ? ` · ${c.manager}` : ""}</span>
        {edit && (
          <form action={toggleOnboarded} className="ms-auto">
            <input type="hidden" name="id" value={c.id} />
            <button className={all ? "btn-success !px-3 !py-1 !text-xs" : "text-xs text-neutral-500 hover:underline"}>{all ? "إنهاء الاستلام ✓" : "إنهاء دون استكمال"}</button>
          </form>
        )}
      </div>
      {!compact && nextStep && (
        <Link href={`/clients/directory/${c.id}?tab=${nextStep.tab}`} className="btn-primary !py-1.5 !text-sm w-fit">
          الخطوة التالية: {nextStep.label} <ArrowLeft size={15} aria-hidden />
        </Link>
      )}
      <div className="h-2 overflow-hidden rounded-full bg-neutral-100"><div className={`h-full ${all ? "bg-emerald-500" : "bg-gold-500"}`} style={{ width: `${pct}%` }} /></div>
      <ul className={`grid gap-1.5 text-sm ${compact ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-4"}`}>
        {c.steps.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            {s.done ? <Check size={15} className="shrink-0 text-emerald-600" /> : <Circle size={15} className="shrink-0 text-neutral-300" />}
            {s.done ? <span className="text-neutral-500">{s.label}</span> : <Link href={`/clients/directory/${c.id}?tab=${s.tab}`} className="hover:underline">{s.label}</Link>}
          </li>
        ))}
      </ul>
    </div>
  );
}
