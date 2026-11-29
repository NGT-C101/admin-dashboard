"use client";

import { useActionState, useState } from "react";
import { CalendarPlus, Hourglass, LogIn, LogOut, Undo2 } from "lucide-react";
import { checkIn, checkOut, endPermission, quickLeave, startPermission } from "@/app/(dashboard)/attendance/actions";
import type { FormState } from "@/lib/forms";

const BTN = "inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 min-h-12 text-base font-semibold shadow-sm transition-colors disabled:opacity-60";

// أزرار الضغطة الواحدة: حضور (أخضر)، انصراف (أحمر)، إذن مؤقت (خروج ثم عودة)، طلب إجازة ليوم واحد
export default function AttendanceButtons({ checkedIn, checkedOut, permissionSince, leaveDayLabel, leaveRequested }: {
  checkedIn: boolean; checkedOut: boolean;
  permissionSince: string | null; // وقت بدء الإذن المفتوح
  leaveDayLabel: string | null; // اليوم الذي سيُطلب له الإجازة
  leaveRequested: boolean; // يوجد طلب إجازة لذلك اليوم
}) {
  const [last, setLast] = useState<"p" | "l" | null>(null);
  const [pState, pAction, pPending] = useActionState<FormState, FormData>((s) => { setLast("p"); return permissionSince ? endPermission(s) : startPermission(s); }, undefined);
  const [lState, lAction, lPending] = useActionState<FormState, FormData>((s) => { setLast("l"); return quickLeave(s); }, undefined);
  const msg = last === "l" ? lState : last === "p" ? pState : undefined;
  return (
    <div className="w-full sm:w-auto space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {!checkedIn ? (
          <form action={checkIn} className="col-span-2 flex"><button className={`${BTN} bg-emerald-600 text-white hover:bg-emerald-700`}><LogIn size={18} /> تسجيل الحضور</button></form>
        ) : !checkedOut ? (
          <form action={checkOut} className="col-span-2 flex"><button disabled={!!permissionSince} className={`${BTN} bg-brand-600 text-white hover:bg-brand-700`}><LogOut size={18} /> تسجيل الانصراف</button></form>
        ) : null}
        {checkedIn && !checkedOut && (
          <form action={pAction} className="flex">
            <button disabled={pPending} className={`${BTN} ${permissionSince ? "bg-navy-800 text-white hover:bg-navy-700" : "bg-amber-500 text-navy-950 hover:bg-amber-400"}`}>
              {permissionSince ? <><Undo2 size={18} /> عودة من الإذن</> : <><Hourglass size={18} /> إذن مؤقت</>}
            </button>
          </form>
        )}
        {leaveDayLabel && (
          <form action={lAction} className={`flex ${checkedIn && !checkedOut ? "" : "col-span-2"}`}
            onSubmit={(e) => { if (!window.confirm(`سيُرسل طلب إجازة سنوية ليوم ${leaveDayLabel} إلى مديرك للاعتماد. متابعة؟`)) e.preventDefault(); }}>
            <button disabled={lPending || leaveRequested} className={`${BTN} bg-sky-600 text-white hover:bg-sky-700`}>
              <CalendarPlus size={18} /> {leaveRequested ? "طُلبت الإجازة" : "طلب إجازة"}
            </button>
          </form>
        )}
      </div>
      {permissionSince && <p className="text-xs font-semibold text-amber-700">في إذن منذ الساعة <span dir="ltr">{permissionSince}</span></p>}
      {leaveDayLabel && !leaveRequested && <p className="text-xs text-neutral-500">«طلب إجازة» يرسل إجازة سنوية ليوم {leaveDayLabel}.</p>}
      <div aria-live="polite">
        {msg?.error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-600">{msg.error}</p>}
        {msg?.success && <p className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">{msg.success}</p>}
      </div>
    </div>
  );
}
