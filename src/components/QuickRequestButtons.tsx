"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarPlus, Hourglass, X } from "lucide-react";
import RequestForm from "@/components/RequestForm";

// زرّا «إذن مؤقت» و«طلب إجازة» بجانب زر الحضور: يفتحان نافذة الطلب مباشرة
export default function QuickRequestButtons({ leaveTypes, today }: { leaveTypes: [string, string][]; today: string }) {
  const [kind, setKind] = useState<"LEAVE" | "PERMISSION" | null>(null);
  const [done, setDone] = useState(false);
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (kind) { setDone(false); dlg.current?.showModal(); } }, [kind]);
  const close = () => { dlg.current?.close(); setKind(null); };
  const btn = "inline-flex items-center justify-center gap-2 rounded-xl px-5 min-h-12 text-base font-semibold shadow-sm transition-colors";
  return (
    <>
      <button type="button" onClick={() => setKind("PERMISSION")} className={`${btn} bg-amber-500 text-navy-950 hover:bg-amber-400`}>
        <Hourglass size={18} /> إذن مؤقت
      </button>
      <button type="button" onClick={() => setKind("LEAVE")} className={`${btn} bg-sky-600 text-white hover:bg-sky-700`}>
        <CalendarPlus size={18} /> طلب إجازة
      </button>
      <dialog ref={dlg} onClose={() => setKind(null)} onClick={(e) => { if (e.target === dlg.current) close(); }}
        className="m-auto w-[min(40rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-navy-950/70">
        {kind && (
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-navy-900">{kind === "PERMISSION" ? "طلب إذن مؤقت (استئذان)" : "طلب إجازة"}</h2>
              <button type="button" onClick={close} className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100" aria-label="إغلاق"><X size={18} /></button>
            </div>
            {done ? (
              <div className="space-y-3 text-center py-6">
                <p className="text-emerald-700 font-semibold">تم إرسال الطلب، وسيصلك إشعار بالقرار.</p>
                <button type="button" onClick={close} className="btn-secondary">إغلاق</button>
              </div>
            ) : (
              <RequestForm leaveTypes={leaveTypes} today={today} initialKind={kind} onDone={() => setDone(true)} />
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
