// شارة «فترة مقفلة» مكان أزرار التعديل والحذف للمستندات المؤرخة داخل فترة محاسبية مقفلة
import Link from "next/link";
import { Lock } from "lucide-react";

export default function LockedChip({ label = "فترة مقفلة" }: { label?: string }) {
  return (
    <Link href="/accounts/period-lock" prefetch={false} title="مؤرخ داخل فترة محاسبية مقفلة — لا يُعدَّل ولا يُحذف" className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-600 ring-1 ring-neutral-200 hover:bg-neutral-200">
      <Lock size={11} aria-hidden="true" /> {label}
    </Link>
  );
}
