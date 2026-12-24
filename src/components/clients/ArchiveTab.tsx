// تبويب «الأرشيف»: كل مستندات العميل (العميل، شركاته، عقوده، مخرجات معاملاته) مصنّفة ببحث وتصفية
import Link from "next/link";
import { Archive, CalendarClock, Download, Eye, FileImage, FileText, Search, Upload } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { type CurrentUser, can } from "@/lib/auth";
import { ARCHIVE_CATS, type ArchiveCat, type ArchiveDoc, catOf, fileSize, matches } from "@/lib/client-archive";
import { db } from "@/lib/db";
import { DOC_TYPE_LABELS } from "@/lib/documents";
import { formatDate, txNumber } from "@/lib/format";
import { riyadhToday } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";

const LIMIT = 600;
const SHOWN = 40;
const DAY = 86400000;

function Donut({ parts, total }: { parts: { label: string; color: string; n: number }[]; total: number }) {
  const C = 2 * Math.PI * 52;
  let off = 0;
  return (
    <svg viewBox="0 0 140 140" className="size-40 shrink-0 -rotate-90" role="img" aria-label={`توزيع ${total} مستنداً: ${parts.filter((p) => p.n).map((p) => `${p.label} ${p.n}`).join("، ")}`}>
      <circle cx="70" cy="70" r="52" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="18" />
      {total > 0 && parts.filter((p) => p.n).map((p) => {
        const len = (p.n / total) * C;
        const el = <circle key={p.label} className="fx-ring" cx="70" cy="70" r="52" fill="none" stroke={p.color} strokeWidth="18" strokeDasharray={`${Math.max(0, len - 2)} ${C}`} strokeDashoffset={-off} />;
        off += len;
        return el;
      })}
      <g className="rotate-90" style={{ transformOrigin: "70px 70px" }}>
        <text x="70" y="68" textAnchor="middle" fontSize="26" fontWeight="800" fill="#fff" className="nx-num">{total}</text>
        <text x="70" y="88" textAnchor="middle" fontSize="11" fill="#9fb0bd">مستنداً</text>
      </g>
    </svg>
  );
}

export default async function ArchiveTab({ clientId, base, q, cat, user }: { clientId: string; base: string; q: string; cat: string; user: CurrentUser }) {
  const seeTx = can(user, "requests");
  const or: Prisma.DocumentWhereInput[] = [{ clientId }, { company: { clientId } }, { contract: { clientId } }];
  if (seeTx) or.push({ transaction: { AND: [{ company: { clientId } }, visibleTxWhere(user)] } });
  const rows = await db.document.findMany({
    where: { OR: or },
    orderBy: { createdAt: "desc" },
    take: LIMIT,
    select: {
      id: true, type: true, title: true, fileName: true, mimeType: true, size: true, expiresAt: true, createdAt: true,
      company: { select: { name: true } }, contract: { select: { number: true } }, transaction: { select: { number: true, company: { select: { name: true } } } },
    },
  });
  const docs: ArchiveDoc[] = rows.map((d) => ({
    ...d,
    source: d.transaction ? `معاملة ${txNumber(d.transaction.number)}` : d.contract ? `عقد رقم ${d.contract.number}` : d.company ? d.company.name : "العميل",
  }));
  const today = riyadhToday();
  const counts = ARCHIVE_CATS.map((c) => ({ ...c, n: docs.filter((d) => catOf(d.type) === c.key).length }));
  const validCat = ARCHIVE_CATS.some((c) => c.key === cat) ? (cat as ArchiveCat) : null;
  const filtered = docs.filter((d) => (!validCat || catOf(d.type) === validCat) && matches(d, q));
  const expiring = docs.filter((d) => d.expiresAt && d.expiresAt.getTime() - today.getTime() < 60 * DAY).sort((a, b) => a.expiresAt!.getTime() - b.expiresAt!.getTime());
  const thisMonth = docs.filter((d) => d.createdAt >= new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))).length;
  const link = (c: ArchiveCat | null) => `${base}?tab=archive${c ? `&ac=${c}` : ""}${q ? `&aq=${encodeURIComponent(q)}` : ""}`;

  return (
    <div className="nx space-y-4">
      <section className="nx-card space-y-4 border-[var(--id-gold)]/25 bg-[#0f1c2b]">
        <div className="flex flex-wrap items-center gap-3">
          <Archive size={22} className="text-[var(--id-gold-hi)]" aria-hidden="true" />
          <div>
            <h2 className="nx-h">الأرشيف</h2>
            <p className="text-xs text-[#9fb0bd]">مستندات العميل وشركاته وعقوده{seeTx ? " ومخرجات معاملاته" : ""} في مكان واحد</p>
          </div>
          {can(user, "clients", "EDIT") && <Link href={`${base}?tab=documents`} className="nx-pill-gold ms-auto !py-1.5 !text-xs"><Upload size={14} /> رفع مستند</Link>}
        </div>

        <div className="grid gap-4 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,16rem)]">
          <div className="flex justify-center"><Donut parts={counts} total={docs.length} /></div>
          <ul className="grid content-center gap-1.5 sm:grid-cols-2">
            {counts.map((c) => (
              <li key={c.key}>
                <Link href={link(validCat === c.key ? null : c.key)} scroll={false} aria-current={validCat === c.key ? "true" : undefined}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${validCat === c.key ? "border-[var(--id-gold)] bg-[var(--id-gold)]/10" : "border-white/10 hover:bg-white/5"}`}>
                  <span className="size-3 rounded-full" style={{ background: c.color }} aria-hidden="true" />
                  <span className="text-[#dbe4ea]">{c.label}</span>
                  <b className="nx-num ms-auto text-white">{c.n}</b>
                </Link>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3"><div className="text-xs text-[#9fb0bd]">أُضيف هذا الشهر</div><b className="nx-num text-xl text-white">{thisMonth}</b></div>
            <div className={`rounded-xl border p-3 ${expiring.length ? "border-amber-400/40 bg-amber-500/10" : "border-white/10 bg-white/[0.03]"}`}><div className="text-xs text-[#9fb0bd]">منتهية أو تنتهي خلال 60 يوماً</div><b className={`nx-num text-xl ${expiring.length ? "text-amber-200" : "text-white"}`}>{expiring.length}</b></div>
          </div>
        </div>
      </section>

      {expiring.length > 0 && (
        <section className="nx-card border-amber-400/30 bg-[#0f1c2b]">
          <h3 className="nx-h mb-2 flex items-center gap-2 text-base"><CalendarClock size={18} className="text-amber-200" aria-hidden="true" /> مستندات تحتاج تحديثاً</h3>
          <ul className="flex flex-wrap gap-2">
            {expiring.slice(0, 12).map((d) => {
              const left = Math.round((d.expiresAt!.getTime() - today.getTime()) / DAY);
              return (
                <li key={d.id}>
                  <a href={`/api/files/${d.id}`} target="_blank" rel="noreferrer" className={`inline-flex max-w-full items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${left < 0 ? "border-rose-400/40 text-rose-300" : "border-amber-400/40 text-amber-200"} hover:bg-white/5`}>
                    {d.title ?? DOC_TYPE_LABELS[d.type]} · {d.source} · {left < 0 ? `انتهى منذ ${-left} يوماً` : `ينتهي خلال ${left} يوماً`}
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="nx-card space-y-3 border-[var(--id-gold)]/25 bg-[#0f1c2b]">
        <form className="flex flex-wrap items-center gap-2" role="search">
          <input type="hidden" name="tab" value="archive" />
          {validCat && <input type="hidden" name="ac" value={validCat} />}
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">بحث في الأرشيف</span>
            <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[#9fb0bd]" aria-hidden="true" />
            <input name="aq" defaultValue={q} placeholder="ابحث باسم الملف أو الوصف أو النوع أو الشركة أو رقم المعاملة" className="w-full rounded-xl border border-white/15 bg-white/5 py-2 ps-9 pe-3 text-sm text-white placeholder:text-[#7d8f9c] focus:border-[var(--id-gold)] focus:outline-none" />
          </label>
          <button className="rounded-xl border border-[var(--id-gold)]/60 px-4 py-2 text-sm text-[var(--id-gold-hi)] hover:bg-[var(--id-gold)]/10">بحث</button>
          {(q || validCat) && <Link href={`${base}?tab=archive`} className="text-xs text-[#9fb0bd] hover:underline">مسح</Link>}
        </form>
        <h3 className="nx-h text-base">{q || validCat ? `النتائج (${filtered.length})` : "أحدث المستندات"}</h3>
        {filtered.length ? (
          <ul className="grid gap-2 md:grid-cols-2 [&>*]:min-w-0">
            {filtered.slice(0, SHOWN).map((d) => {
              const c = ARCHIVE_CATS.find((x) => x.key === catOf(d.type))!;
              const Icon = d.mimeType.startsWith("image/") ? FileImage : FileText;
              return (
                <li key={d.id} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg" style={{ background: `${c.color}22`, color: c.color }}><Icon size={20} aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-white">{d.title ?? DOC_TYPE_LABELS[d.type]}</div>
                    <div className="truncate text-[11px] text-[#9fb0bd]">{DOC_TYPE_LABELS[d.type]} · {d.source} · {formatDate(d.createdAt)} · <span dir="ltr">{fileSize(d.size)}</span></div>
                  </div>
                  <a href={`/api/files/${d.id}`} target="_blank" rel="noreferrer" className="rounded-lg border border-white/15 p-1.5 text-[#dbe4ea] hover:bg-white/5" aria-label={`عرض ${d.fileName}`}><Eye size={15} /></a>
                  <a href={`/api/files/${d.id}?download`} className="rounded-lg border border-white/15 p-1.5 text-[#dbe4ea] hover:bg-white/5" aria-label={`تحميل ${d.fileName}`}><Download size={15} /></a>
                </li>
              );
            })}
          </ul>
        ) : <p className="rounded-xl bg-white/5 p-6 text-center text-sm text-[#9fb0bd]">{docs.length ? "لا توجد مستندات مطابقة." : "لا توجد مستندات لهذا العميل بعد."}</p>}
        {filtered.length > SHOWN && <p className="text-center text-xs text-[#9fb0bd]">يظهر أحدث {SHOWN} من {filtered.length}. ضيّق البحث لرؤية غيرها.</p>}
      </section>
    </div>
  );
}
