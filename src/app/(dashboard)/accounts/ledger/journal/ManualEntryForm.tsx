"use client";

// نموذج القيد اليدوي: سطور ديناميكية مع مجموع المدين والدائن والفرق
import { useState } from "react";
import { Plus, X } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { createManualEntry } from "../../ledger-actions";

type Acc = { id: string; label: string };
const num = (s: string) => Number(s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[,\s]/g, "")) || 0;

export default function ManualEntryForm({ accounts, today }: { accounts: Acc[]; today: string }) {
  const [rows, setRows] = useState([{ k: 1, d: "", c: "" }, { k: 2, d: "", c: "" }]);
  const set = (k: number, f: "d" | "c", v: string) => setRows((r) => r.map((x) => (x.k === k ? { ...x, [f]: v } : x)));
  const d = rows.reduce((s, r) => s + Math.round(num(r.d) * 100), 0), c = rows.reduce((s, r) => s + Math.round(num(r.c) * 100), 0);
  return (
    <ActionForm action={createManualEntry} submitLabel="تسجيل القيد" onSuccess={() => setRows([{ k: Date.now(), d: "", c: "" }, { k: Date.now() + 1, d: "", c: "" }])}>
      <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
        <label className="block text-sm"><span className="mb-1 block text-neutral-600">التاريخ *</span><DateField name="date" defaultValue={today} required /></label>
        <label className="block text-sm"><span className="mb-1 block text-neutral-600">البيان *</span><input name="memo" required className="input" placeholder="قيد افتتاحي / إيداع رأس مال / رسوم بنكية / سداد التأمينات…" /></label>
      </div>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.k} className="grid grid-cols-[1fr_7rem_7rem_auto] gap-2 sm:grid-cols-[2fr_8rem_8rem_1fr_auto]">
            <select name="accountId" className="input" defaultValue="" aria-label="الحساب">
              <option value="">الحساب…</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select>
            <input name="debit" inputMode="decimal" dir="ltr" className="input" placeholder="مدين" value={r.d} onChange={(e) => set(r.k, "d", e.target.value)} />
            <input name="credit" inputMode="decimal" dir="ltr" className="input" placeholder="دائن" value={r.c} onChange={(e) => set(r.k, "c", e.target.value)} />
            <input name="note" className="input hidden sm:block" placeholder="ملاحظة (اختياري)" />
            <button type="button" onClick={() => setRows((x) => (x.length > 2 ? x.filter((y) => y.k !== r.k) : x))} className="text-neutral-400 hover:text-rose-600" aria-label="حذف السطر"><X size={16} /></button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <button type="button" onClick={() => setRows((x) => [...x, { k: Date.now(), d: "", c: "" }])} className="link inline-flex items-center gap-1"><Plus size={14} /> سطر</button>
        <span>المدين <b dir="ltr">{(d / 100).toFixed(2)}</b> · الدائن <b dir="ltr">{(c / 100).toFixed(2)}</b> · {d === c ? <span className="text-emerald-700">متوازن</span> : <span className="text-rose-700">الفرق {(Math.abs(d - c) / 100).toFixed(2)}</span>}</span>
      </div>
    </ActionForm>
  );
}
