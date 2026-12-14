// تبويب المستندات بهوية قسم العملاء: بطاقات المستندات الرئيسية، جدول، ومعاينة (مستندات العميل وشركاته)
import type { DocType } from "@prisma/client";
import { ExternalLink, Eye, FileBadge, FileCheck2, FileSignature, FileText, FolderOpen, MapPin, Search, Upload } from "lucide-react";
import { db } from "@/lib/db";
import { DOC_TYPE_LABELS } from "@/lib/documents";
import { expiryState } from "@/components/DocumentsSection";
import { formatDate } from "@/lib/format";
import { Chip, Glass, Ico, SectionHead } from "./ui";

const KEY_TYPES: DocType[] = ["CR", "CONTRACT", "BALADY_LICENSE", "NATIONAL_ADDRESS", "OTHER_LICENSE", "VAT_CERT", "ZAKAT_CERT"];
const TYPE_ICON: Partial<Record<DocType, typeof FileText>> = { CR: FileBadge, CONTRACT: FileSignature, BALADY_LICENSE: FileCheck2, OTHER_LICENSE: FileCheck2, NATIONAL_ADDRESS: MapPin };

function status(expiresAt: Date | null) {
  const s = expiryState(expiresAt);
  if (s === "expired") return { tone: "bad" as const, label: "منتهي" };
  if (s === "soon") return { tone: "warn" as const, label: "قريب الانتهاء" };
  if (s === "ok") return { tone: "ok" as const, label: "ساري" };
  return { tone: "ok" as const, label: "محدّث" };
}

export default async function DocumentsV2({ clientId, base, q = "", type = "" }: { clientId: string; base: string; q?: string; type?: string }) {
  const docs = await db.document.findMany({
    where: { OR: [{ clientId }, { company: { clientId } }] },
    orderBy: { createdAt: "desc" },
    take: 300,
    select: { id: true, type: true, title: true, fileName: true, mimeType: true, expiresAt: true, createdAt: true, company: { select: { name: true } } },
  });
  const name = (d: (typeof docs)[number]) => d.title || DOC_TYPE_LABELS[d.type];
  const needle = q.trim().toLowerCase();
  const shown = docs.filter((d) => (!type || d.type === type) && (!needle || `${name(d)} ${d.fileName} ${d.company?.name ?? ""}`.toLowerCase().includes(needle)));
  const key: typeof docs = [];
  for (const t of KEY_TYPES) {
    const d = shown.find((x) => x.type === t);
    if (d && key.length < 4) key.push(d);
  }
  for (const d of shown) if (key.length < 4 && !key.includes(d)) key.push(d);
  const preview = key[0];
  const types = [...new Set(docs.map((d) => d.type))];

  return (
    <div className="space-y-5">
      <SectionHead icon={FolderOpen} title="المستندات" sub="مستندات العميل وشركاته في مكان واحد"
        actions={
          <>
            <form action={base} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="tab" value="documents" />
              <label className="cl-field">
                <Search size={16} aria-hidden="true" />
                <input name="dq" defaultValue={q} placeholder="ابحث في المستندات" aria-label="ابحث في المستندات" />
              </label>
              <select name="dt" defaultValue={type} className="cl-field" aria-label="نوع المستند">
                <option value="">نوع المستند</option>
                {types.map((t) => <option key={t} value={t}>{DOC_TYPE_LABELS[t]}</option>)}
              </select>
              <button className="cl-pill">تطبيق</button>
            </form>
            <a href="#doc-upload" className="cl-btn-gold"><Upload size={16} aria-hidden="true" /> رفع مستند</a>
          </>
        } />

      {docs.length === 0 ? (
        <Glass className="p-8 text-center"><p className="cl-muted text-sm">لا توجد مستندات مرفوعة بعد.</p></Glass>
      ) : (
        <>
          {key.length > 0 && (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {key.map((d) => {
                const st = status(d.expiresAt);
                return (
                  <Glass as="li" key={d.id} className="flex min-w-0 flex-col gap-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <Ico icon={TYPE_ICON[d.type] ?? FileText} size={48} />
                      <Chip tone={st.tone}>{st.label}</Chip>
                    </div>
                    <div className="min-w-0">
                      <h3 className="cl-card-title truncate text-base" title={name(d)}>{name(d)}</h3>
                      <p className="cl-muted mt-0.5 text-xs">{d.expiresAt ? `ينتهي ${formatDate(d.expiresAt)}` : `رُفع ${formatDate(d.createdAt)}`}</p>
                      {d.company && <p className="cl-muted mt-0.5 truncate text-xs">{d.company.name}</p>}
                    </div>
                    <div className="mt-auto flex items-center gap-2">
                      <a href={`/api/files/${d.id}`} target="_blank" rel="noopener noreferrer" className="cl-pill flex-1 justify-center"><Eye size={15} aria-hidden="true" /> عرض المستند</a>
                      <a href={`/api/files/${d.id}?download`} className="cl-icon-btn" aria-label={`تنزيل ${name(d)}`}><ExternalLink size={16} /></a>
                    </div>
                  </Glass>
                );
              })}
            </ul>
          )}

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
            <Glass className="min-w-0 overflow-x-auto p-0">
              <table className="table cl-table">
                <thead><tr><th>اسم المستند</th><th>نوع المستند</th><th>تاريخ الرفع</th><th>تاريخ الانتهاء</th><th>الحالة</th><th>عرض</th></tr></thead>
                <tbody>
                  {shown.length === 0 && <tr><td colSpan={6} className="py-8 text-center">لا توجد نتائج مطابقة</td></tr>}
                  {shown.slice(0, 60).map((d) => {
                    const st = status(d.expiresAt);
                    return (
                      <tr key={d.id}>
                        <td className="max-w-64"><span className="block truncate font-medium" title={name(d)}>{name(d)}</span>{d.company && <span className="cl-muted block truncate text-xs">{d.company.name}</span>}</td>
                        <td className="whitespace-nowrap"><span className="cl-chip cl-chip-muted !font-semibold">{DOC_TYPE_LABELS[d.type]}</span></td>
                        <td className="whitespace-nowrap">{formatDate(d.createdAt)}</td>
                        <td className="whitespace-nowrap">{d.expiresAt ? formatDate(d.expiresAt) : "—"}</td>
                        <td><Chip tone={st.tone}>{st.label}</Chip></td>
                        <td><a href={`/api/files/${d.id}`} target="_blank" rel="noopener noreferrer" className="cl-pill" aria-label={`عرض ${name(d)}`}><Eye size={15} aria-hidden="true" /> عرض</a></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Glass>

            {preview && (
              <Glass className="flex flex-col gap-3 p-4">
                <h3 className="cl-card-title flex items-center gap-2 text-base"><Eye size={20} className="cl-gold-ic" aria-hidden="true" /> معاينة المستند</h3>
                <div className="flex aspect-[3/4] max-h-80 xl:max-h-none items-center justify-center overflow-hidden rounded-xl border border-white/70 bg-white/70">
                  {preview.mimeType?.startsWith("image/")
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={`/api/files/${preview.id}`} alt={name(preview)} className="h-full w-full object-contain" />
                    : <div className="flex flex-col items-center gap-2 p-4 text-center"><Ico icon={TYPE_ICON[preview.type] ?? FileText} size={72} /><span className="cl-muted break-all text-xs" dir="ltr">{preview.fileName}</span></div>}
                </div>
                <p className="cl-card-title truncate text-sm" title={name(preview)}>{name(preview)}</p>
                <a href={`/api/files/${preview.id}`} target="_blank" rel="noopener noreferrer" className="cl-btn-gold justify-center"><ExternalLink size={16} aria-hidden="true" /> عرض كامل</a>
              </Glass>
            )}
          </div>
        </>
      )}
    </div>
  );
}
