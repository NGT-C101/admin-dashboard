"use client";

// فورم عام: بيبعت للسيرفر، ويعرض رسالة النجاح أو الخطأ، ويفضّي نفسه بعد النجاح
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

  useEffect(() => {
    if (state?.success) {
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form
      ref={ref}
      className={className ?? "space-y-4"}
      onChange={readDecision}
      // بنبعت الفورم بنفسنا عشان React ميفضّيش الحقول لو فيه خطأ
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      {children}
      <div aria-live="polite">
        {state?.error && <p role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg p-2">{state.error}</p>}
        {state?.success && <p role="status" className="text-sm font-medium text-emerald-800 bg-emerald-50 ring-1 ring-emerald-200 rounded-lg p-2 whitespace-pre-line">{state.success}</p>}
      </div>
      <button disabled={pending} className={(tone ?? (rejecting || DANGER.test(submitLabel) ? "danger" : "success")) === "danger" ? "btn-danger" : "btn-success"}>
        {pending ? (pendingLabel ?? "جارٍ الحفظ…") : submitLabel}
      </button>
    </form>
  );
}
