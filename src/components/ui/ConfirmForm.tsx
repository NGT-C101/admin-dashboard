"use client";

import { startTransition } from "react";
import { isDeleteLabel, scheduleUndoable } from "@/lib/undo";

// فورم بزر واحد يطلب تأكيداً قبل الإرسال (للإجراءات النهائية)،
// وأزرار «حذف…» تُنفَّذ بعد ٥ ثوانٍ مع زر «تراجع» بدل نافذة التأكيد
export default function ConfirmForm({ action, confirm, fields, label, className = "btn-danger !py-1.5" }: {
  action: (fd: FormData) => void | Promise<void>; confirm: string; fields: Record<string, string>; label: string; className?: string;
}) {
  const undoable = isDeleteLabel(label);
  return (
    <form action={action} onSubmit={(e) => {
      if (undoable) {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        scheduleUndoable("تم الحذف", () => startTransition(() => { void action(fd); }));
        return;
      }
      if (!window.confirm(confirm)) e.preventDefault();
    }}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button className={className}>{label}</button>
    </form>
  );
}
