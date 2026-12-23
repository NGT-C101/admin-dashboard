"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { FileText, ImageIcon, Paperclip, UploadCloud, X } from "lucide-react";

// منطقة إرفاق ملفات: سحب وإفلات، معاينة مصغّرة للصور، الحجم، حذف ملف واحد، وشريط أثناء الرفع
const size = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} ك.ب` : `${(b / 1048576).toFixed(1)} م.ب`);

function Uploading({ count }: { count: number }) {
  const { pending } = useFormStatus();
  if (!pending || !count) return null;
  return <div className="dz-prog" role="status" aria-label="جارٍ رفع الملفات"><i /><span>جارٍ رفع {count === 1 ? "الملف" : `${count} ملفات`}…</span></div>;
}

export default function FilePicker({ name, accept, multiple, label = "إرفاق ملفات" }: {
  name: string; accept?: string; multiple?: boolean; label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  // معاينات الصور (تُحرَّر عند التغيير)
  useEffect(() => {
    const m: Record<string, string> = {};
    files.forEach((f, i) => { if (f.type.startsWith("image/")) m[`${i}-${f.name}`] = URL.createObjectURL(f); });
    setThumbs(m);
    return () => Object.values(m).forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  // النموذج تمّت إعادة ضبطه بعد الحفظ: نفرّغ القائمة
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const onReset = () => setFiles([]);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);

  const setInput = (list: File[]) => {
    if (!input.current) return;
    const dt = new DataTransfer();
    list.forEach((f) => dt.items.add(f));
    input.current.files = dt.files;
    setFiles(list);
  };
  const okType = (f: File) => {
    if (!accept) return true;
    return accept.split(",").map((a) => a.trim()).some((a) => a.endsWith("/*") ? f.type.startsWith(a.slice(0, -1)) : a.startsWith(".") ? f.name.toLowerCase().endsWith(a) : f.type === a);
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); setOver(false);
    const dropped = Array.from(e.dataTransfer.files).filter(okType);
    if (!dropped.length) return;
    setInput(multiple ? [...files, ...dropped] : dropped.slice(0, 1));
  };

  return (
    <div className="min-w-0 flex-1">
      <input ref={input} type="file" name={name} accept={accept} multiple={multiple} className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
      <div className={`dz ${over ? "is-over" : ""} ${files.length ? "has-files" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}>
        <button type="button" onClick={() => input.current?.click()} className="dz-btn">
          {over ? <UploadCloud size={16} /> : <Paperclip size={15} />} {label}
        </button>
        <span className="dz-hint">{over ? "أفلت الملفات هنا" : "أو اسحب الملفات وأفلتها هنا"}</span>
      </div>
      {files.length > 0 && (
        <ul className="dz-list" aria-live="polite">
          {files.map((f, i) => {
            const k = `${i}-${f.name}`;
            return (
              <li key={k} className="dz-item">
                {thumbs[k]
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={thumbs[k]} alt="" className="dz-thumb" />
                  : <span className="dz-thumb dz-ic" aria-hidden="true">{f.type.startsWith("image/") ? <ImageIcon size={16} /> : <FileText size={16} />}</span>}
                <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold">{f.name}</span><span className="text-[11px] text-neutral-500">{size(f.size)}</span></span>
                <button type="button" onClick={() => setInput(files.filter((_, j) => j !== i))} className="dz-x" aria-label={`إزالة ${f.name}`}><X size={14} /></button>
              </li>
            );
          })}
        </ul>
      )}
      <Uploading count={files.length} />
    </div>
  );
}
