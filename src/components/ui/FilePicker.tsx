"use client";

import { useRef, useState } from "react";
import { Paperclip } from "lucide-react";

// حقل ملفات بنص عربي (زر المتصفح الافتراضي يظهر بلغة الجهاز)
export default function FilePicker({ name, accept, multiple, label = "إرفاق ملفات" }: {
  name: string; accept?: string; multiple?: boolean; label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [names, setNames] = useState<string[]>([]);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <input ref={input} type="file" name={name} accept={accept} multiple={multiple} className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={(e) => setNames(Array.from(e.target.files ?? []).map((f) => f.name))} />
      <button type="button" onClick={() => input.current?.click()} className="btn-secondary shrink-0 !px-3 !py-2">
        <Paperclip size={15} /> {label}
      </button>
      <span className="truncate text-xs text-neutral-500" aria-live="polite">
        {names.length === 0 ? "لم يُختر ملف" : names.length === 1 ? names[0] : `${names.length} ملفات: ${names.join("، ")}`}
      </span>
      {names.length > 0 && (
        <button type="button" className="shrink-0 text-xs text-rose-600 hover:underline"
          onClick={() => { if (input.current) input.current.value = ""; setNames([]); }}>إزالة</button>
      )}
    </div>
  );
}
