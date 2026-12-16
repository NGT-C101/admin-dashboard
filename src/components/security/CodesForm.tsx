"use client";

// نموذج يُرجع رموزاً احتياطية تُعرض مرة واحدة: نسخ وطباعة، ثم «حفظتها» يحدّث الصفحة
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useState } from "react";
import { Copy, Printer } from "lucide-react";

type State = { error?: string; success?: string; codes?: string[] } | undefined;

export default function CodesForm({ action, submitLabel, children }: {
  action: (p: State, fd: FormData) => Promise<State>;
  submitLabel: string;
  children: React.ReactNode;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const [copied, setCopied] = useState(false);
  const router = useRouter();

  if (state?.codes) {
    const text = state.codes.join("\n");
    const print = () => {
      const w = window.open("", "_blank", "width=480,height=600");
      if (!w) return;
      w.document.write(`<html dir="rtl"><head><title>رموز احتياطية — منصة NGT</title></head><body style="font-family:sans-serif;padding:24px">
        <h2>الرموز الاحتياطية للتحقق بخطوتين</h2><p>كل رمز يُستخدم مرة واحدة. احفظها في مكان آمن.</p>
        <pre style="font-size:20px;letter-spacing:2px;direction:ltr;text-align:left">${text}</pre></body></html>`);
      w.document.close(); w.print();
    };
    return (
      <div className="space-y-3">
        <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">{state.success}</p>
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">احفظ هذه الرموز الآن — لن تظهر مرة أخرى</p>
          <p className="mt-1 text-xs text-amber-900">إذا فقدت جوالك تدخل بأحدها بدلاً من رمز التطبيق، وكل رمز يُستخدم مرة واحدة.</p>
          <ul dir="ltr" className="mt-3 grid grid-cols-2 gap-2 font-mono text-base tracking-wider">
            {state.codes.map((c) => <li key={c} className="rounded-lg bg-white px-3 py-1.5 text-center ring-1 ring-amber-200">{c}</li>)}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={() => { navigator.clipboard?.writeText(text); setCopied(true); }}>
              <Copy size={16} aria-hidden="true" /> {copied ? "تم النسخ" : "نسخ"}
            </button>
            <button type="button" className="btn-secondary" onClick={print}><Printer size={16} aria-hidden="true" /> طباعة</button>
          </div>
        </div>
        <button type="button" className="btn-success" onClick={() => router.refresh()}>حفظت الرموز، متابعة</button>
      </div>
    );
  }

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); startTransition(() => run(d)); }}>
      {children}
      {state?.error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-600">{state.error}</p>}
      <button disabled={pending} className="btn-success">{pending ? "جارٍ التحقق…" : submitLabel}</button>
    </form>
  );
}
