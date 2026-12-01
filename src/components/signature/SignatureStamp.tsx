// ختم التوقيع الإلكتروني على الصفحات والنماذج المطبوعة: صورة التوقيع + الاسم + الوقت + رقم السجل + QR للتحقق
import { formatDateTime } from "@/lib/format";
import { qrSvg } from "@/lib/letters";
import { sigNumber, signatureVerifyUrl } from "@/lib/signature";

type Sig = { id: string; number: number; signerName: string; createdAt: Date; token: string };

export default async function SignatureStamp({ sig, label = "توقيع الموظف", compact }: { sig: Sig; label?: string; compact?: boolean }) {
  const url = await signatureVerifyUrl(sig.token);
  const qr = compact ? null : await qrSvg(url);
  return (
    <div className="inline-flex max-w-full items-center gap-3 rounded-xl border border-emerald-200 bg-white p-2.5 text-ink print:border-neutral-300">
      <div className="min-w-0 space-y-0.5 text-right">
        <div className="text-[11px] text-neutral-500">{label}</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/signature/${sig.id}`} alt={`توقيع ${sig.signerName}`} className="h-12 w-36 object-contain" />
        <div className="text-xs font-semibold">{sig.signerName}</div>
        <div className="text-[11px] text-neutral-500">وُقّع إلكترونياً {formatDateTime(sig.createdAt)} · <span dir="ltr">{sigNumber(sig.number)}</span></div>
      </div>
      {qr && <span className="block size-16 shrink-0 [&>svg]:size-full" title="رمز التحقق من التوقيع" dangerouslySetInnerHTML={{ __html: qr }} />}
    </div>
  );
}
