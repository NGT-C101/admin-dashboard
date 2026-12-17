// سجل قرار العميل (يظهر في البوابة وصفحات الموظفين): الاسم والصفة والوقت والتوقيع ورمز التحقق
import { CheckCircle2, ShieldAlert, XCircle } from "lucide-react";
import { shortHash } from "@/lib/portal-sign";

type Sig = { decision: "SIGNED" | "DECLINED"; signerName: string; signerTitle: string | null; note: string | null; image: string | null; docHash: string; createdAt: Date; ip?: string | null };

export default function SignatureRecord({ s, l, when, staff, changed }: {
  s: Sig; when: string; staff?: boolean; changed?: boolean;
  l: { signedBy: (n: string, d: string) => string; declinedBy: (n: string, d: string) => string; ref: string };
}) {
  const ok = s.decision === "SIGNED";
  return (
    <div className={`space-y-2 rounded-2xl border p-4 text-sm ${ok ? "border-emerald-200 bg-emerald-50/60" : "border-rose-200 bg-rose-50/60"}`}>
      <p className={`flex items-center gap-1.5 font-bold ${ok ? "text-emerald-800" : "text-rose-800"}`}>
        {ok ? <CheckCircle2 size={17} aria-hidden="true" /> : <XCircle size={17} aria-hidden="true" />}
        {(ok ? l.signedBy : l.declinedBy)(`${s.signerName}${s.signerTitle ? ` (${s.signerTitle})` : ""}`, when)}
      </p>
      {s.note && <p className="whitespace-pre-line text-neutral-700">{s.note}</p>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {s.image && <img src={s.image} alt={`توقيع ${s.signerName}`} className="h-20 w-auto rounded-lg bg-white p-1 ring-1 ring-neutral-200" />}
      <p className="text-[11px] text-neutral-500">{l.ref}: <span dir="ltr" className="font-mono">{shortHash(s.docHash)}</span>{staff && s.ip && <> · IP <span dir="ltr" className="font-mono">{s.ip}</span></>}</p>
      {changed && (
        <p className="flex items-center gap-1.5 rounded-lg bg-amber-100 p-2 text-xs font-semibold text-amber-900">
          <ShieldAlert size={14} aria-hidden="true" /> عُدّل نص المستند بعد قرار العميل — النسخة الحالية تختلف عما وقّع عليه.
        </p>
      )}
    </div>
  );
}
