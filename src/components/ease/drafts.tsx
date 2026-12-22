"use client";

// حفظ المسودة تلقائياً: نص الحقول الطويلة (textarea) في النماذج يُحفظ في متصفح المستخدم أثناء الكتابة،
// ويُسترجع لو أُغلقت الصفحة أو حدث خطأ قبل الإرسال. يُمسح بعد الحفظ الناجح، وبعد ٧ أيام، وعند تسجيل الخروج.
// الحقول التي تحمل data-no-draft لا تُحفظ.
import { useEffect, useState, type RefObject } from "react";
import { History, X } from "lucide-react";
import { readJSON, uid, writeJSON } from "@/lib/local-store";

const TTL = 7 * 86400000;
type Draft = { at: number; v: Record<string, string> };

const fields = (f: HTMLFormElement) =>
  Array.from(f.querySelectorAll<HTMLTextAreaElement>("textarea[name]:not([data-no-draft]):not([readonly]):not([disabled])"));

function keyFor(f: HTMLFormElement | null, label: string) {
  const u = uid();
  if (!f || !u) return null;
  // النموذج يُعرَف بالصفحة + نص الزر + أسماء الحقول المخفية وقيمها (مثل رقم المعاملة)
  const hidden = Array.from(f.querySelectorAll<HTMLInputElement>("input[type=hidden][name]")).filter((i) => !/^\$ACTION/.test(i.name)).map((i) => `${i.name}=${i.value}`).join("&");
  return `ngt-draft:${u}:${location.pathname}:${label}:${hidden}`;
}

export function clearDraft(f: HTMLFormElement | null, label: string) {
  const k = keyFor(f, label);
  if (k) try { localStorage.removeItem(k); } catch { /* لا شيء */ }
}

export function useDraft(ref: RefObject<HTMLFormElement | null>, label: string) {
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    const f = ref.current;
    const k = keyFor(f, label);
    if (!f || !k || fields(f).length === 0) return;
    // استرجاع
    const d = readJSON<Draft | null>(k, null);
    if (d && Date.now() - d.at < TTL) {
      let any = false;
      for (const t of fields(f)) {
        const v = d.v[t.name];
        if (v && v.trim() && t.value === t.defaultValue && v !== t.value) { t.value = v; any = true; }
      }
      if (any) setRestored(true);
    } else if (d) { try { localStorage.removeItem(k); } catch { /* لا شيء */ } }
    // حفظ أثناء الكتابة
    let timer = 0;
    const save = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const v: Record<string, string> = {};
        for (const t of fields(f)) if (t.value.trim() && t.value !== t.defaultValue) v[t.name] = t.value;
        if (Object.keys(v).length) writeJSON(k, { at: Date.now(), v } satisfies Draft);
        else try { localStorage.removeItem(k); } catch { /* لا شيء */ }
      }, 400);
    };
    f.addEventListener("input", save);
    return () => { f.removeEventListener("input", save); clearTimeout(timer); };
  }, [ref, label]);

  if (!restored) return null;
  return (
    <p className="draft-note">
      <History size={14} aria-hidden="true" /> استرجعنا المسودة التي لم تُرسل
      <button type="button" onClick={() => {
        const f = ref.current;
        if (f) for (const t of fields(f)) t.value = t.defaultValue;
        clearDraft(f, label);
        setRestored(false);
      }}><X size={13} aria-hidden="true" /> مسح</button>
    </p>
  );
}
