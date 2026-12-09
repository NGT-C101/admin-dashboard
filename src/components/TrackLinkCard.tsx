// بطاقة رابط «تابع معاملتك» في صفحة المعاملة
import { Link2, MessageCircle } from "lucide-react";
import CopyLink from "@/components/pr/CopyLink";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { disableTrackLink, enableTrackLink } from "@/app/(dashboard)/requests/track-actions";

export default function TrackLinkCard({ txId, url, whatsapp, canEdit }: { txId: string; url: string | null; whatsapp: string | null; canEdit: boolean }) {
  if (!url && !canEdit) return null;
  return (
    <section className="card space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-semibold"><Link2 size={18} /> رابط متابعة العميل</h2>
      {url ? (
        <>
          <p className="text-xs text-neutral-500">يعرض للعميل مرحلة المعاملة والتعليقات الخارجية والتسليمات فقط، دون أي بيانات داخلية.</p>
          <CopyLink url={url} />
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {whatsapp && <a href={whatsapp} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"><MessageCircle size={15} /> إرسال عبر واتساب</a>}
            <a href={url} target="_blank" rel="noopener" className="link text-xs">معاينة</a>
            {canEdit && <ConfirmForm action={disableTrackLink} fields={{ id: txId }} confirm="إيقاف الرابط؟ لن يعمل الرابط المرسل للعميل بعد الآن." label="إيقاف الرابط" className="ms-auto text-xs text-rose-600 hover:underline" />}
          </div>
        </>
      ) : (
        <form action={enableTrackLink}>
          <input type="hidden" name="id" value={txId} />
          <p className="mb-2 text-xs text-neutral-500">أنشئ رابطاً يتابع به العميل معاملته دون تسجيل دخول.</p>
          <button className="btn-secondary !py-1.5 text-sm"><Link2 size={15} /> إنشاء رابط المتابعة</button>
        </form>
      )}
    </section>
  );
}
