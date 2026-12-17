"use client";

// شريط الإجراءات الجماعية لقائمة المعاملات: تغيير المرحلة، الإسناد، الأولوية، تصدير وطباعة المحدد
import { useEffect, useState } from "react";
import { FileDown, Printer } from "lucide-react";
import { bulkTransactions } from "@/app/(dashboard)/requests/workflow-actions";

type Opt = { id: string; name: string };
const FORM = "tx-bulk";
const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[name="ids"][form="${FORM}"]`)];

export default function TxBulkBar({ stages, users, canEdit, canManage, back, path }: { stages: Opt[]; users: Opt[]; canEdit: boolean; canManage: boolean; back: string; path?: string }) {
  const [ids, setIds] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [op, setOp] = useState("stage");

  useEffect(() => {
    const sync = () => {
      const all = boxes();
      setTotal(all.length);
      setIds(all.filter((b) => b.checked).map((b) => b.value));
    };
    sync();
    document.addEventListener("change", sync);
    return () => document.removeEventListener("change", sync);
  }, []);

  const toggleAll = (on: boolean) => {
    for (const b of boxes()) b.checked = on;
    setIds(on ? boxes().map((b) => b.value) : []);
  };
  const printSelected = () => {
    document.body.dataset.printSel = "1";
    window.print();
    delete document.body.dataset.printSel;
  };
  if (!total) return null;
  const n = ids.length;

  return (
    <form id={FORM} action={bulkTransactions} className="card flex flex-wrap items-center gap-2 p-3 text-sm print:hidden"
      onSubmit={(e) => { if (!n) e.preventDefault(); }}>
      <input type="hidden" name="back" value={back} />
      {path && <input type="hidden" name="path" value={path} />}
      <label className="flex items-center gap-1.5">
        <input type="checkbox" checked={n > 0 && n === total} onChange={(e) => toggleAll(e.target.checked)} className="size-4 accent-brand-600" aria-label="تحديد الكل" />
        {n ? <b>المحدد: {n}</b> : <span className="text-neutral-500">حدّد معاملات لإجراء جماعي</span>}
      </label>
      {n > 0 && (
        <>
          {canEdit && (
            <>
              <select name="op" value={op} onChange={(e) => setOp(e.target.value)} className="input w-auto" aria-label="الإجراء">
                <option value="stage">نقل إلى مرحلة</option>
                {canManage && <option value="assign">إسناد إلى موظف</option>}
                <option value="priority">تغيير الأولوية</option>
                <option value="note">إضافة ملاحظة للكل</option>
              </select>
              {op === "stage" && (
                <select name="stageId" required defaultValue="" className="input w-auto" aria-label="المرحلة">
                  <option value="" disabled>اختر المرحلة</option>
                  {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              )}
              {op === "assign" && (
                <select name="assigneeId" required defaultValue="" className="input w-auto max-w-56" aria-label="الموظف">
                  <option value="" disabled>اختر الموظف</option>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              )}
              {op === "priority" && (
                <select name="priority" defaultValue="HIGH" className="input w-auto" aria-label="الأولوية">
                  <option value="NORMAL">عادية</option><option value="HIGH">مهمة</option><option value="URGENT">عاجلة</option>
                </select>
              )}
              {op === "note" && (
                <input name="note" required minLength={2} maxLength={1000} placeholder="مثال: تم رفع الطلبات على المنصة" className="input w-auto min-w-56 flex-1" aria-label="الملاحظة" />
              )}
              <button className="btn-primary !py-1.5">تطبيق على {n}</button>
            </>
          )}
          <a href={`/api/export/transactions?ids=${ids.join(",")}`} className="btn-secondary !py-1.5"><FileDown size={15} /> تصدير المحدد</a>
          <button type="button" onClick={printSelected} className="btn-secondary !py-1.5"><Printer size={15} /> طباعة المحدد</button>
          <button type="button" onClick={() => toggleAll(false)} className="text-xs text-neutral-500 hover:underline">إلغاء التحديد</button>
        </>
      )}
    </form>
  );
}
