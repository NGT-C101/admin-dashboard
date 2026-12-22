"use client";

// فورم عام: بيبعت للسيرفر، ويعرض رسالة النجاح أو الخطأ، ويفضّي نفسه بعد النجاح
import { celebrate } from "@/lib/celebrate";
import { isDeleteLabel, scheduleUndoable } from "@/lib/undo";
import { clearDraft, useDraft } from "@/components/ease/drafts";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import type { FormState } from "@/lib/forms";

type Props = {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  children: React.ReactNode;
  submitLabel: string;
  resetOnSuccess?: boolean;
  className?: string;
  onSuccess?: () => void;
  confirm?: string; // رسالة تأكيد قبل الإجراءات الحساسة (إعادة، إلغاء، حذف…)
  tone?: "success" | "danger"; // لون الزر: أخضر للحفظ والقبول، أحمر للرفض والحذف (يُستنتج من النص إن لم يُحدَّد)
  pendingLabel?: string; // نص الزر أثناء الإرسال (للبوابة بالإنجليزية)
};

// الأزرار التي نصّها رفض أو حذف أو إلغاء… تظهر بالأحمر تلقائياً
const DANGER = /^(حذف|رفض|إلغاء|تأكيد الإلغاء|تأكيد انتهاء|تسجيل رفض|إنهاء|أرشفة|تسجيل لفت النظر|خصم المتبقي)/;

export default function ActionForm({ action, children, submitLabel, resetOnSuccess = true, className, onSuccess, confirm, tone, pendingLabel }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  // نماذج القرار (موافقة / رفض): الزر يصبح أحمر عند اختيار الرفض
  const [rejecting, setRejecting] = useState(false);
  const readDecision = () => {
    const v = ref.current ? new FormData(ref.current).get("decision") : null;
    setRejecting(typeof v === "string" && /^reject/i.test(v));
  };

  // عدّاد الإرسالات (لإعادة حركة الرسالة)
  const [round, setRound] = useState(0);
  // الزر يتحول لعلامة ✓ لحظات بعد النجاح
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 1800);
    return () => clearTimeout(t);
  }, [saved, round]);
  useEffect(() => {
    if (state) setRound((r) => r + 1);
    if (state?.success) {
      setSaved(true);
      // الصف أو العنصر الذي عُدّل يومض أخضر خفيفاً (بعد تحديث البيانات)
      const row = ref.current?.closest<HTMLElement>("tr, li, [data-flash-row]");
      if (row) setTimeout(() => { row.classList.remove("fx-flash"); void row.offsetWidth; row.classList.add("fx-flash"); }, 300);
      if (state.done) celebrate();
      clearDraft(ref.current, submitLabel);
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // المسودة: نص الحقول الطويلة يُحفظ في المتصفح ويُسترجع لو أُغلقت الصفحة قبل الإرسال
  const draft = useDraft(ref, submitLabel);

  return (
    <form
      ref={ref}
      className={className ?? "space-y-4"}
      onChange={readDecision}
      // بنبعت الفورم بنفسنا عشان React ميفضّيش الحقول لو فيه خطأ
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        // أزرار «حذف…»: تُنفَّذ بعد ٥ ثوانٍ مع زر «تراجع» بدل نافذة التأكيد
        if (isDeleteLabel(submitLabel) && !rejecting) {
          scheduleUndoable("تم الحذف", () => startTransition(() => formAction(data)));
          return;
        }
        if (confirm && !window.confirm(confirm)) return;
        startTransition(() => formAction(data));
      }}
    >
      {children}
      {draft}
      {/* المفتاح يتغير مع كل إرسال: تُعاد حركة الرسالة حتى لو تكرر النص */}
      <div aria-live="polite">
        {state?.error && <p key={`e${round}`} role="alert" className="msg-shake text-sm text-red-600 bg-red-50 rounded-lg p-2">{state.error}</p>}
        {state?.success && (
          <p key={`s${round}`} role="status" className="msg-in flex items-start gap-2 text-sm font-medium text-emerald-800 bg-emerald-50 ring-1 ring-emerald-200 rounded-lg p-2 whitespace-pre-line">
            <svg viewBox="0 0 24 24" className="msg-check mt-0.5 size-[18px] shrink-0" aria-hidden="true">
              <circle cx="12" cy="12" r="11" fill="#10b981" />
              <path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="min-w-0 flex-1">{state.success}</span>
            <span className="msg-timer" aria-hidden="true" />
          </p>
        )}
      </div>
      <button disabled={pending} className={`${(tone ?? (rejecting || DANGER.test(submitLabel) ? "danger" : "success")) === "danger" ? "btn-danger" : "btn-success"}${saved && !pending ? " btn-saved" : ""}`}>
        {pending ? (pendingLabel ?? "جارٍ الحفظ…") : saved ? (
          <span key={`d${round}`} className="btn-saved-in inline-flex items-center gap-1.5">
            <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden="true"><path className="btn-saved-tick" d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" pathLength={1} /></svg>
            <span className="sr-only">تم</span>{submitLabel}
          </span>
        ) : submitLabel}
      </button>
    </form>
  );
}
