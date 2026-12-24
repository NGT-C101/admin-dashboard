"use client";

// «اقرأ من صورة»: يقرأ رقم الإقامة/السجل وتاريخ الانتهاء من صورة على السيرفر، ويقترحهما للتعبئة بضغطة.
// لا يظهر إلا لو فعّل المدير قراءة المستندات. الموظف يراجع ويختار — لا شيء يُحفظ تلقائياً.
import { useEffect, useRef, useState } from "react";
import { Loader2, ScanText } from "lucide-react";
import { formatDate } from "@/lib/format";

type Res = { numbers: string[]; dates: { iso: string; hijri: boolean; raw: string }[]; expiry: string | null };
let enabledCache: Promise<boolean> | null = null;
const isEnabled = () => (enabledCache ??= fetch("/api/ocr").then((r) => r.json()).then((j) => !!j.enabled).catch(() => false));

export default function OcrFill({ kind, numberField, dateField }: { kind: "iqama" | "cr"; numberField: string; dateField: string }) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Res | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filled, setFilled] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { void isEnabled().then(setOn); }, []);
  if (!on) return null;

  const form = () => ref.current?.closest("form") ?? null;
  const fillNumber = (v: string) => {
    const el = form()?.querySelector<HTMLInputElement>(`input[name="${numberField}"]`);
    if (!el) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    setFilled((f) => [...f, `n:${v}`]);
  };
  const fillDate = (iso: string) => {
    window.dispatchEvent(new CustomEvent("ngt:fill", { detail: { form: form(), name: dateField, value: iso } }));
    setFilled((f) => [...f, `d:${iso}`]);
  };
  const pick = async (f: File) => {
    setBusy(true); setErr(null); setRes(null); setFilled([]);
    const fd = new FormData(); fd.set("file", f); fd.set("kind", kind);
    try {
      const r = await fetch("/api/ocr", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) setErr(j.error ?? "تعذّرت القراءة");
      else setRes(j);
    } catch { setErr("تعذّر الاتصال"); }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div ref={ref} className="ocr-box sm:col-span-2">
      <label className="ocr-btn">
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <ScanText size={16} aria-hidden="true" />}
        {busy ? "جارٍ القراءة… (قد تأخذ نصف دقيقة)" : kind === "cr" ? "اقرأ من صورة السجل" : "اقرأ من صورة الإقامة"}
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); }} />
      </label>
      {err && <p role="alert" className="text-xs font-semibold text-rose-700">{err}</p>}
      {res && (
        <div className="ocr-res" role="status">
          {res.numbers.length === 0 && res.dates.length === 0 ? (
            <p className="text-xs text-neutral-600">لم نتمكن من قراءة رقم أو تاريخ واضح — جرّب صورة أوضح ومستقيمة، أو اكتب البيانات يدوياً.</p>
          ) : (
            <>
              <p className="text-xs text-neutral-600">اضغط على القيمة الصحيحة لتعبئتها، وراجعها قبل الحفظ:</p>
              <div className="flex flex-wrap gap-1.5">
                {res.numbers.map((n) => (
                  <button key={n} type="button" className="ocr-chip" data-on={filled.includes(`n:${n}`) || undefined} onClick={() => fillNumber(n)}>
                    {kind === "cr" ? "رقم السجل" : "رقم الإقامة"}: <bdi dir="ltr">{n}</bdi>
                  </button>
                ))}
                {res.dates.map((d) => (
                  <button key={d.iso} type="button" className="ocr-chip is-date" data-best={d.iso === res.expiry || undefined} data-on={filled.includes(`d:${d.iso}`) || undefined} onClick={() => fillDate(d.iso)}>
                    {d.iso === res.expiry ? "الانتهاء المرجّح" : "تاريخ"}: {formatDate(new Date(d.iso))}{d.hijri ? ` (من ${d.raw} هـ)` : ""}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
