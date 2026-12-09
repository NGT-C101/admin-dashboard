// أسئلة استبيان الرضا (حقول اختيار بدون جافاسكربت) — تُستخدم في الرابط العام وفي التسجيل الهاتفي
import { NPS_QUESTION, QUESTIONS, SCORE_TEXT } from "@/lib/survey-labels";

// ألوان الاختيارات: من الأحمر (غير راضٍ) إلى الأخضر (راضٍ جداً)
const SCORE_TONE = ["", "has-[:checked]:bg-red-600", "has-[:checked]:bg-orange-500", "has-[:checked]:bg-amber-500", "has-[:checked]:bg-sky-600", "has-[:checked]:bg-emerald-600"];
const npsTone = (n: number) => (n >= 9 ? "has-[:checked]:bg-emerald-600" : n >= 7 ? "has-[:checked]:bg-amber-500" : "has-[:checked]:bg-red-600");

export default function SurveyQuestions({ compact = false }: { compact?: boolean }) {
  return (
    <div className="space-y-5">
      {QUESTIONS.map((q, i) => (
        <fieldset key={q.key} className="space-y-2">
          <legend className={`font-semibold ${i === 0 ? "text-base" : "text-sm"}`}>
            {q.label}{i === 0 ? <span className="text-red-600"> *</span> : <span className="text-xs font-normal text-neutral-500"> (اختياري)</span>}
          </legend>
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border border-neutral-200 bg-white px-1 py-2 text-center text-neutral-700 transition-colors hover:border-neutral-400 has-[:checked]:border-transparent has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-sky-500 ${SCORE_TONE[n]}`}>
                <input type="radio" name={q.key} value={n} required={i === 0} className="sr-only" />
                <b className="text-lg leading-none tabular-nums">{n}</b>
                {!compact && <span className="text-[11px] leading-tight">{SCORE_TEXT[n]}</span>}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">{NPS_QUESTION} <span className="text-xs font-normal text-neutral-500">(0 = غير محتمل، 10 = محتمل جداً)</span></legend>
        <div className="grid grid-cols-11 gap-1" dir="ltr">
          {Array.from({ length: 11 }, (_, n) => (
            <label key={n} className={`flex cursor-pointer items-center justify-center rounded-lg border border-neutral-200 bg-white py-2 text-sm font-bold tabular-nums text-neutral-700 transition-colors hover:border-neutral-400 has-[:checked]:border-transparent has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-sky-500 ${npsTone(n)}`}>
              <input type="radio" name="nps" value={n} className="sr-only" />{n}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block space-y-1">
        <span className="text-sm font-semibold">ملاحظات أو مقترحات <span className="text-xs font-normal text-neutral-500">(اختياري)</span></span>
        <textarea name="comment" rows={3} maxLength={1500} className="input" placeholder="يسعدنا سماع رأيكم" />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="wantsContact" className="size-4 accent-[#1f4b49]" /> أرغب في أن يتواصل معي أحد المسؤولين
      </label>
    </div>
  );
}
