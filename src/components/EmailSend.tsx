"use client";

// زر «إرسال بالإيميل» صغير بجانب أزرار الصفحة، يعرض النتيجة تحته
import { useActionState } from "react";
import { Mail } from "lucide-react";
import type { FormState } from "@/lib/forms";

export default function EmailSend({ action, name, value, label = "إرسال بالإيميل", disabledReason }: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>; name: string; value: string; label?: string; disabledReason?: string | null;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  return (
    <form action={run} className="relative inline-flex flex-col items-start">
      <input type="hidden" name={name} value={value} />
      <button className="btn-secondary" disabled={pending || !!disabledReason} title={disabledReason ?? undefined} aria-describedby={state ? `es-${value}` : undefined}>
        <Mail size={16} aria-hidden="true" /> {pending ? "جارٍ الإرسال…" : label}
      </button>
      {state && (
        <span id={`es-${value}`} role="status" className={`absolute top-full z-10 mt-1 w-max max-w-64 rounded-lg px-2 py-1 text-xs font-semibold shadow ${state.error ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>
          {state.error ?? state.success}
        </span>
      )}
    </form>
  );
}
