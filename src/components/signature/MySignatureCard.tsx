// بطاقة «توقيعي» في خدماتي وحسابي: التوقيع الحالي + لوحة رسم جديد + آخر ما وقّعت
import { PenLine } from "lucide-react";
import SignaturePad from "@/components/signature/SignaturePad";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { SIGNATURE_KIND_LABELS, sigNumber } from "@/lib/signature";

export default async function MySignatureCard({ userId }: { userId: string }) {
  const [u, recent] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { signatureKey: true, signatureUpdatedAt: true } }),
    db.signature.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, number: true, kind: true, title: true, createdAt: true } }),
  ]);
  const has = !!u?.signatureKey;
  return (
    <section id="signature" className="card scroll-mt-24 space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><PenLine size={20} className="text-cyan-700" /> توقيعي الإلكتروني</h2>
        {has && <span className="text-xs text-neutral-500">آخر تحديث {formatDateTime(u!.signatureUpdatedAt!)}</span>}
      </div>
      <p className="text-sm text-neutral-600">ارسم توقيعك مرة واحدة، وبعدها تعتمد أي إقرار في المنصة (استلام عهدة أو معاملة، إفادة، تقييم، أهداف، إعلان) بكلمة المرور فقط.</p>
      {has && (
        <div className="flex flex-wrap items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/signature/me?v=${u!.signatureUpdatedAt?.getTime() ?? 0}`} alt="توقيعي الحالي" className="h-20 w-56 rounded-xl border border-neutral-200 bg-white object-contain" />
          <span className="text-xs text-neutral-500">التوقيعات السابقة تبقى بصورتها القديمة إذا رسمت توقيعاً جديداً.</span>
        </div>
      )}
      <SignaturePad hasSignature={has} />
      {recent.length > 0 && (
        <div className="border-t border-neutral-100 pt-3">
          <h3 className="mb-2 text-sm font-semibold text-neutral-700">آخر ما وقّعت</h3>
          <ul className="space-y-1.5 text-sm">
            {recent.map((s) => (
              <li key={s.id} className="flex flex-wrap justify-between gap-2"><span>{SIGNATURE_KIND_LABELS[s.kind]} — {s.title}</span><span className="text-xs text-neutral-500"><span dir="ltr">{sigNumber(s.number)}</span> · {formatDateTime(s.createdAt)}</span></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
