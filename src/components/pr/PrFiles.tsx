// قائمة مرفقات العلاقات العامة (عرض / تنزيل / حذف)
import { FileText, ImageIcon } from "lucide-react";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { deletePrFile } from "@/app/(dashboard)/pr/partner-actions";

type F = { id: string; fileName: string; mimeType: string; size: number };
const size = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} ميجا` : `${Math.ceil(n / 1024)} ك.ب`);

export default function PrFiles({ files, canDelete, back }: { files: F[]; canDelete: boolean; back: string }) {
  if (!files.length) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map((f) => (
        <li key={f.id} className="flex items-center gap-2 rounded-xl bg-neutral-50 px-3 py-1.5 text-xs ring-1 ring-neutral-200">
          {f.mimeType.startsWith("image/") ? <ImageIcon size={14} /> : <FileText size={14} />}
          <a href={`/api/pr/files/${f.id}`} target="_blank" rel="noopener" className="max-w-52 truncate hover:underline">{f.fileName}</a>
          <span className="text-neutral-500">{size(f.size)}</span>
          <a href={`/api/pr/files/${f.id}?download`} className="text-neutral-500 hover:underline">تنزيل</a>
          {canDelete && <ConfirmForm action={deletePrFile} fields={{ id: f.id, back }} confirm={`حذف المرفق «${f.fileName}»؟`} label="حذف" className="text-rose-600 hover:underline" />}
        </li>
      ))}
    </ul>
  );
}
