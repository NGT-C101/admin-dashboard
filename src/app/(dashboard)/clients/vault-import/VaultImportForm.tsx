"use client";

import { startTransition, useActionState, useRef } from "react";
import Link from "next/link";
import { CheckCircle2, FileSpreadsheet, TriangleAlert, Upload } from "lucide-react";
import { importCredentials } from "./actions";

// عدد البطاقات بصيغة عربية سليمة
const cardsAr = (n: number) => (n === 1 ? "بطاقة واحدة" : n === 2 ? "بطاقتين" : n >= 3 && n <= 10 ? `${n} بطاقات` : `${n} بطاقة`);

const HOW = { company: "تطابق اسم الشركة", client: "تطابق اسم العميل", partial: "تطابق جزئي — راجعه", manual: "اختيار يدوي" } as const;

export default function VaultImportForm() {
  const [state, action, pending] = useActionState(importCredentials, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const r = state?.report;
  const ready = r ? r.groups.filter((g) => g.clientId).reduce((n, g) => n + g.cards, 0) : 0;
  const unmatched = r ? r.groups.filter((g) => !g.clientId) : [];

  function submit(mode: "check" | "commit") {
    const fd = new FormData(formRef.current!);
    fd.set("mode", mode);
    startTransition(() => action(fd));
  }

  return (
    <form ref={formRef} onSubmit={(e) => { e.preventDefault(); submit("check"); }} className="space-y-4">
      <div className="card space-y-4 p-5">
        <label className="block space-y-1">
          <span className="text-sm text-neutral-600">ملف Excel (xlsx)</span>
          <input name="file" type="file" required accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="block w-full text-sm file:me-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:py-2 file:text-brand-800 hover:file:bg-brand-100" />
        </label>
        {r && r.sheets.length > 1 && (
          <label className="block max-w-sm space-y-1">
            <span className="text-sm text-neutral-600">الورقة</span>
            <select name="sheet" defaultValue={r.sheet} key={r.sheet} className="input">
              {r.sheets.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
        )}
        {state?.error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{state.error}</p>}
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className="btn-secondary"><FileSpreadsheet size={16} aria-hidden="true" /> {pending ? "جاري الفحص..." : "1. افحص الملف"}</button>
          {r?.mode === "check" && ready > 0 && (
            <button type="button" disabled={pending} onClick={() => submit("commit")} className="btn-primary">
              <Upload size={16} aria-hidden="true" /> 2. استيراد {cardsAr(ready)}
            </button>
          )}
        </div>
      </div>

      {r && (
        <div className="card space-y-4 p-5" aria-live="polite">
          {r.mode === "commit" ? (
            <p className="flex items-center gap-2 font-semibold text-emerald-700"><CheckCircle2 size={20} aria-hidden="true" /> تم استيراد {cardsAr(r.created)} وتوزيعها على ملفات العملاء.</p>
          ) : (
            <p className="flex items-center gap-2 font-semibold text-neutral-800"><FileSpreadsheet size={20} aria-hidden="true" /> معاينة ورقة «{r.sheet}» — لم يُحفظ شيء بعد.</p>
          )}
          <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
            {([["صفوف بطاقات", r.rows], ["شركات في الملف", r.groups.length], ["بطاقات جاهزة", ready], ["مكررة تُتخطى", r.dupTotal]] as const).map(([l, v]) => (
              <div key={l} className="rounded-lg bg-neutral-50 p-3"><div className="text-xl font-bold tabular-nums">{v}</div><div className="text-xs text-neutral-500">{l}</div></div>
            ))}
          </div>
          {r.mode === "check" && unmatched.length > 0 && (
            <p className="flex items-center gap-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900"><TriangleAlert size={16} aria-hidden="true" /> {unmatched.length} شركة لم تُربط بعميل — اختر العميل من القائمة ثم أعد الفحص، أو اتركها لتُتخطى.</p>
          )}
          <div className="overflow-x-auto">
            <table className="table min-w-[44rem]">
              <thead><tr><th>الشركة في الملف</th><th>العميل في المنصة</th><th>البطاقات</th><th>المنصات</th></tr></thead>
              <tbody>
                {r.groups.map((g) => (
                  <tr key={g.key}>
                    <td className="font-semibold">{g.fileName}</td>
                    <td>
                      {r.mode === "check" ? (
                        <>
                          <select name={`map:${g.key}`} defaultValue={g.clientId ?? ""} key={`${g.key}:${g.clientId}`} aria-label={`العميل لـ ${g.fileName}`} className="input min-w-52">
                            <option value="">{g.clientId ? "—" : "— لم يُربط (اختر العميل) —"}</option>
                            <option value="skip">تخطَّ هذه الشركة</option>
                            {r.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                          <span className={`mt-1 block text-xs ${g.how === "partial" ? "text-amber-700" : g.clientId ? "text-emerald-700" : "text-rose-700"}`}>{g.how ? HOW[g.how] : "لن تُستورد"}</span>
                        </>
                      ) : g.clientId ? <Link href={`/clients/directory/${g.clientId}?tab=vault`} className="link">{g.clientName}</Link> : <span className="text-neutral-500">تُخطيت</span>}
                    </td>
                    <td className="tabular-nums">{g.clientId ? g.cards : g.rows.length}{g.dup ? <span className="block text-xs text-neutral-500">+{g.dup} مكررة</span> : null}</td>
                    <td className="text-xs">{g.platforms.join("، ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {r.notes.length > 0 && (
            <details>
              <summary className="cursor-pointer font-semibold text-amber-700">صفوف تُركت ({r.notes.length})</summary>
              <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto text-sm">
                {r.notes.map((n, i) => <li key={i} className="rounded bg-amber-50 px-3 py-1.5 text-amber-950">صف {n.row}: {n.msg}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}
    </form>
  );
}
