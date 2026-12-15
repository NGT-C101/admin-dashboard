"use client";

// نموذج الاستبيان في الرابط العام: يرسل الإجابة ثم يعرض رسالة الشكر
import { CheckCircle2 } from "lucide-react";
import { startTransition, useActionState } from "react";
import { submitSurvey } from "@/app/survey/actions";
import SurveyQuestions from "./SurveyQuestions";

export default function PublicSurveyForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(submitSurvey, undefined);
  if (state?.done) {
    return (
      <div className="space-y-3 py-6 text-center" role="status">
        <CheckCircle2 size={48} className="mx-auto text-emerald-600" aria-hidden="true" />
        <p className="text-lg font-bold text-emerald-700">شكراً لكم، تم استلام تقييمكم</p>
        <p className="text-sm text-neutral-600">رأيكم يساعدنا على تحسين خدماتنا باستمرار.</p>
      </div>
    );
  }
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <input type="hidden" name="token" value={token} />
      <SurveyQuestions />
      <div aria-live="polite">{state?.error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{state.error}</p>}</div>
      <button disabled={pending} className="w-full rounded-xl bg-[#0d1a3d] py-3 font-bold text-white transition-colors hover:bg-[#163a38] disabled:opacity-60">
        {pending ? "جارٍ الإرسال…" : "إرسال التقييم"}
      </button>
    </form>
  );
}
