// تبويب «محفظة التراخيص»: بطاقة لكل ترخيص/شهادة بشعار الجهة، الأرقام، التواريخ، المتبقي على التجديد، والوثيقة
import Link from "next/link";
import { CalendarClock, CalendarDays, CheckCircle2, Clock, Download, Eye, FileText, Hash, Layers, Plus, RefreshCw, Workflow } from "lucide-react";
import GovLogo from "@/components/clients/GovLogo";
import { type CurrentUser, can } from "@/lib/auth";
import { ITEM_STATE_LABELS } from "@/lib/compliance";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { GOV } from "@/lib/gov-logos";
import { licenseWallet } from "@/lib/license-wallet";
import { riyadhToday } from "@/lib/time";

const TONE = {
  ok: { badge: "border-emerald-400/50 bg-emerald-500/15 text-emerald-300", box: "border-emerald-400/30 bg-emerald-500/10 text-emerald-300", bar: "bg-emerald-400" },
  soon: { badge: "border-amber-400/60 bg-amber-500/15 text-amber-200", box: "border-amber-400/40 bg-amber-500/10 text-amber-200", bar: "bg-amber-400" },
  expired: { badge: "border-rose-400/60 bg-rose-500/15 text-rose-300", box: "border-rose-400/40 bg-rose-500/10 text-rose-300", bar: "bg-rose-400" },
  missing: { badge: "", box: "", bar: "" }, na: { badge: "", box: "", bar: "" },
} as const;
const FILTERS = [["all", "الكل"], ["ok", "سارية"], ["soon", "تنتهي قريباً"], ["expired", "منتهية"]] as const;

export default async function LicensesTab({ companyId, base, filter, user }: { companyId: string; base: string; filter: string; user: CurrentUser }) {
  const co = await db.company.findUnique({
    where: { id: companyId },
    include: {
      compliance: true,
      documents: { where: { type: { in: ["CR", "BALADY_LICENSE", "ZAKAT_CERT", "VAT_CERT", "NATIONAL_ADDRESS", "OTHER_LICENSE", "CERTIFICATE"] } }, select: { id: true, type: true, title: true, fileName: true, mimeType: true, createdAt: true } },
    },
  });
  if (!co) return null;
  const today = riyadhToday();
  const w = licenseWallet(co, co.compliance, co.documents, today);
  const shown = filter === "all" ? w.cards : w.cards.filter((c) => c.state === filter);
  const edit = can(user, "clients", "EDIT");
  const editHref = (key: string) => `/clients/companies/${co.id}?tab=compliance&edit=${key}`;
  const count: Record<string, number> = { all: w.cards.length, ok: w.valid, soon: w.soon, expired: w.expired };
  // معاملات التجديد الجارية لكل ترخيص (بالالتزام المرتبط، أو بالعنوان للسجل التجاري)
  const canTx = can(user, "requests", "EDIT");
  const openTx = await db.transaction.findMany({
    where: { companyId: co.id, stage: { kind: "OPEN" }, OR: [{ complianceId: { in: w.cards.map((c) => c.recordId).filter((x): x is string => !!x) } }, { title: { contains: "السجل التجاري" } }] },
    select: { id: true, number: true, complianceId: true, title: true },
  });
  const txOf = (c: (typeof w.cards)[number]) => openTx.find((t) => (c.recordId ? t.complianceId === c.recordId : c.key === "CR" && t.title.includes("السجل التجاري")));
  const renewHref = (c: (typeof w.cards)[number]) => `/requests/all/new?${new URLSearchParams({
    companyId: co.id, clientId: co.clientId, title: `تجديد ${c.title}`,
    description: `${c.title}${c.number ? ` رقم ${c.number}` : ""}${c.expiryDate ? `: ينتهي ${formatDate(c.expiryDate)}` : ""}`,
    ...(c.recordId ? { complianceId: c.recordId } : {}),
  })}`;

  return (
    <div className="nx space-y-4">
      <section className="nx-card space-y-4 border-[var(--id-gold)]/25 bg-[#0f1c2b]">
        <div className="flex flex-wrap items-center gap-3">
          <Layers size={22} className="text-[var(--id-gold-hi)]" aria-hidden="true" />
          <div>
            <h2 className="nx-h">محفظة التراخيص <span className="text-sm font-normal text-[#9fb0bd]">({w.cards.length} {w.cards.length === 1 ? "ترخيص" : "تراخيص"})</span></h2>
            <p className="text-xs text-[#9fb0bd]">تراخيص {co.name} ومواعيد تجديدها</p>
          </div>
          <div className="ms-auto flex flex-wrap gap-2 text-sm">
            <span className="flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-emerald-300"><CheckCircle2 size={16} /> <b className="nx-num">{w.valid}</b> سارية</span>
            <span className="flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-amber-200"><Clock size={16} /> <b className="nx-num">{w.soon}</b> تنتهي قريباً</span>
            {w.expired > 0 && <span className="flex items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-1.5 text-rose-300"><Clock size={16} /> <b className="nx-num">{w.expired}</b> منتهية</span>}
            {w.avgDays != null && <span className="flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-[#dbe4ea]"><CalendarClock size={16} className="text-[var(--id-gold-hi)]" /> متوسط المتبقي <b className="nx-num text-[var(--id-gold-hi)]">{w.avgDays}</b> يوماً</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map(([k, l]) => (
            <Link key={k} href={`${base}?tab=licenses&co=${co.id}${k === "all" ? "" : `&lf=${k}`}`} scroll={false}
              className={`rounded-full border px-3 py-1 text-xs ${filter === k ? "border-[var(--id-gold)] bg-[var(--id-gold)]/15 font-semibold text-[var(--id-gold-hi)]" : "border-white/15 text-[#c8d3dc] hover:bg-white/5"}`}>{l} ({count[k]})</Link>
          ))}
          {edit && <Link href={`${editHref("NEW")}`} className="nx-pill-gold ms-auto !py-1.5 !text-xs"><Plus size={14} /> إضافة ترخيص</Link>}
        </div>

        {shown.length ? (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 [&>*]:min-w-0">
            {shown.map((c) => {
              const t = TONE[c.state];
              const img = c.doc && c.doc.mimeType.startsWith("image/");
              return (
                <li key={c.key} className="flex flex-col rounded-2xl border border-[var(--id-gold)]/35 bg-gradient-to-b from-[#16273a] to-[#101e2d] p-4 shadow-[0_8px_24px_rgba(0,0,0,0.25)]">
                  <div className="flex items-start gap-3">
                    <GovLogo gov={c.gov} size={48} />
                    <div className="min-w-0">
                      <h3 className="font-bold leading-snug text-white">{c.title}</h3>
                      <p className="truncate text-xs text-[#9fb0bd]">{c.gov ? GOV[c.gov].name : "جهة أخرى"}</p>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3">
                    <a href={c.doc ? `/api/files/${c.doc.id}` : undefined} target="_blank" rel="noreferrer"
                      className={`grid aspect-[3/4] place-items-center overflow-hidden rounded-lg border ${c.doc ? "border-white/30 bg-white" : "border-dashed border-white/15 bg-white/5"}`}
                      aria-label={c.doc ? `عرض وثيقة ${c.title}` : "لا توجد وثيقة"}>
                      {img
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={`/api/files/${c.doc!.id}`} alt="" className="size-full object-cover" />
                        : <span className="flex flex-col items-center gap-1 text-[10px] text-neutral-500"><FileText size={22} className={c.doc ? "text-rose-600" : "text-white/30"} />{c.doc ? "PDF" : <span className="text-white/40">لا توجد وثيقة</span>}</span>}
                    </a>
                    <dl className="space-y-1.5 text-xs">
                      <div className="flex items-center gap-1.5"><Hash size={13} className="text-[var(--id-gold)]" /><dt className="text-[#9fb0bd]">الرقم:</dt><dd dir="ltr" className="nx-num truncate text-white">{c.number ?? "—"}</dd></div>
                      <div className="flex items-center gap-1.5"><CalendarDays size={13} className="text-[var(--id-gold)]" /><dt className="text-[#9fb0bd]">الإصدار:</dt><dd className="whitespace-nowrap text-white">{c.issueDate ? formatDate(c.issueDate) : "—"}</dd></div>
                      <div className="flex items-center gap-1.5"><CalendarDays size={13} className="text-[var(--id-gold)]" /><dt className="text-[#9fb0bd]">الانتهاء:</dt><dd className="whitespace-nowrap text-white">{c.expiryDate ? formatDate(c.expiryDate) : "—"}</dd></div>
                      <dd><span className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${t.badge}`}>{ITEM_STATE_LABELS[c.state]}</span></dd>
                    </dl>
                  </div>
                  <div className={`mt-3 rounded-xl border px-3 py-2 ${t.box}`}>
                    <div className="flex items-center justify-between text-xs"><span>{c.daysLeft == null ? "بلا تاريخ انتهاء" : c.daysLeft < 0 ? "منتهٍ منذ" : "متبقٍ على التجديد"}</span>
                      {c.daysLeft != null && <b className="nx-num text-base">{Math.abs(c.daysLeft).toLocaleString("en-US")} {Math.abs(c.daysLeft) === 1 ? "يوم" : Math.abs(c.daysLeft) <= 10 ? "أيام" : "يوماً"}</b>}</div>
                    {c.daysLeft != null && c.daysLeft >= 0 && <div className="mt-1.5 h-1.5 rounded-full bg-white/10"><div className={`h-1.5 rounded-full ${t.bar}`} style={{ width: `${Math.max(4, Math.min(100, (c.daysLeft / 365) * 100))}%` }} /></div>}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {c.doc ? (
                      <>
                        <a href={`/api/files/${c.doc.id}`} target="_blank" rel="noreferrer" className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--id-gold)]/60 px-3 py-1.5 text-xs font-semibold text-[var(--id-gold-hi)] hover:bg-[var(--id-gold)]/10"><Eye size={14} /> عرض الوثيقة</a>
                        <a href={`/api/files/${c.doc.id}?download`} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-xs text-[#dbe4ea] hover:bg-white/5"><Download size={14} /> تحميل</a>
                      </>
                    ) : edit && <Link href={`/clients/companies/${co.id}?tab=documents`} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/20 px-3 py-1.5 text-xs text-[#c8d3dc] hover:bg-white/5"><Plus size={14} /> رفع الوثيقة</Link>}
                    {edit && <Link href={editHref(c.key)} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-xs text-[#dbe4ea] hover:bg-white/5" title="تحديث البيانات أو التجديد"><RefreshCw size={14} /> تحديث</Link>}
                  </div>
                  {(c.state === "soon" || c.state === "expired") && (() => {
                    const t = txOf(c);
                    if (t) return <Link href={`/requests/all/${t.id}`} className="mt-2 flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300 hover:bg-emerald-500/15"><Workflow size={14} /> معاملة التجديد جارية: <span className="nx-num">{txNumber(t.number)}</span></Link>;
                    return canTx ? <Link href={renewHref(c)} className="mt-2 flex items-center justify-center gap-1.5 rounded-xl border border-[var(--id-gold)]/60 bg-[var(--id-gold)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--id-gold-hi)] hover:bg-[var(--id-gold)]/20"><Workflow size={14} /> فتح معاملة تجديد</Link> : null;
                  })()}
                </li>
              );
            })}
          </ul>
        ) : <p className="rounded-xl bg-white/5 p-6 text-center text-sm text-[#9fb0bd]">{w.cards.length ? "لا توجد تراخيص بهذه الحالة." : "لم تُسجَّل تراخيص لهذه الشركة بعد."}</p>}

        {w.missing.length > 0 && filter === "all" && (
          <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-[#c8d3dc]">
            <b className="text-white">بنود غير مسجّلة:</b>{" "}
            {w.missing.map((m, i) => <span key={m.key}>{i > 0 && "، "}{edit ? <Link href={editHref(m.key)} className="text-[var(--id-gold-hi)] hover:underline">{m.title}</Link> : m.title}</span>)}
          </div>
        )}
      </section>
    </div>
  );
}
