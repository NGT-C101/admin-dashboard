// «شركات العميل»: بطاقة لكل شركة مسجّلة باسم العميل، ومنها الوصول لكل ما يخص الشركة
import Link from "next/link";
import {
  ArrowLeftRight, BadgeCheck, Building2, ExternalLink, FileSignature, FolderOpen, GitBranch, HeartPulse, IdCard,
  MessageSquareText, Plus, Route, Search, ShieldCheck, Users,
} from "lucide-react";
import { db } from "@/lib/db";
import { companyCode, logoUrl } from "@/lib/crm";
import { companyItems, complianceScore } from "@/lib/compliance";
import { effectiveStage, journeySummary } from "@/lib/journey";
import { daysUntil } from "@/lib/clients";
import { TRACKED_STATUSES } from "@/lib/workers";
import { riyadhToday } from "@/lib/time";
import { formatDate } from "@/lib/format";
import { Chip, Glass, SectionHead, mask } from "./ui";

export default async function CompaniesV2({ clientId, base, q = "", canAdd }: { clientId: string; base: string; q?: string; canAdd: boolean }) {
  const [companies, openTx] = await Promise.all([
    db.company.findMany({
      where: { clientId },
      orderBy: { createdAt: "asc" },
      include: {
        compliance: true,
        journey: { select: { status: true, doneAt: true, transaction: { select: { stage: { select: { kind: true } }, stageChangedAt: true } } } },
        _count: { select: { documents: true, contracts: true, interactions: true, transactions: true, branches: true, workers: { where: { status: { in: TRACKED_STATUSES } } } } },
      },
    }),
    db.transaction.groupBy({ by: ["companyId"], where: { company: { clientId }, stage: { kind: "OPEN" } }, _count: true }),
  ]);
  const open = new Map(openTx.map((r) => [r.companyId, r._count]));
  const today = riyadhToday();
  const needle = q.trim().toLowerCase();
  const shown = companies.filter((c) => !needle || `${c.name} ${c.crNumber ?? ""} ${c.city ?? ""} ${c.activity ?? ""}`.toLowerCase().includes(needle));

  return (
    <div className="space-y-5">
      <SectionHead icon={Building2} title="شركات العميل" sub="الشركات المسجّلة باسم العميل، والوصول لكل ما يخص كل شركة"
        actions={
          <>
            <form action={base} className="flex items-center gap-2">
              <input type="hidden" name="tab" value="companies" />
              <label className="cl-field">
                <Search size={16} aria-hidden="true" />
                <input name="cq" defaultValue={q} placeholder="ابحث بالاسم أو السجل أو المدينة" aria-label="ابحث في شركات العميل" />
              </label>
            </form>
            {canAdd && <a href="#company-add" className="cl-btn-gold"><Plus size={16} aria-hidden="true" /> إضافة شركة</a>}
          </>
        } />

      {/* شريط ملخص */}
      {companies.length > 0 && (
        <Glass className="grid grid-cols-2 gap-px overflow-hidden p-0 sm:grid-cols-4">
          {[
            ["الشركات", companies.length],
            ["معاملات جارية", [...open.values()].reduce((a, b) => a + b, 0)],
            ["العمالة المتابَعة", companies.reduce((a, c) => a + c._count.workers, 0)],
            ["الفروع", companies.reduce((a, c) => a + c._count.branches, 0)],
          ].map(([l, v]) => (
            <div key={l as string} className="p-4">
              <p className="cl-muted text-xs">{l}</p>
              <p className="font-display text-2xl font-extrabold">{v}</p>
            </div>
          ))}
        </Glass>
      )}

      {companies.length === 0 ? (
        <Glass className="p-8 text-center"><p className="cl-muted text-sm">لا توجد شركات مسجّلة باسم هذا العميل بعد.</p></Glass>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {shown.length === 0 && <Glass as="li" className="p-6 text-center lg:col-span-2"><p className="cl-muted text-sm">لا توجد نتائج مطابقة</p></Glass>}
          {shown.map((c) => {
            const page = `/clients/companies/${c.id}`;
            const logo = logoUrl("company", c);
            const items = companyItems(c, c.compliance, today);
            const score = complianceScore(items.map((i) => i.state));
            const issues = items.filter((i) => i.state === "expired" || i.state === "soon").length;
            const crLeft = c.crExpiry ? daysUntil(c.crExpiry) : null;
            const j = journeySummary(c.journey.map((s) => effectiveStage(s).status));
            const crChip = crLeft === null ? null : crLeft < 0 ? <Chip tone="bad">السجل منتهٍ</Chip> : crLeft <= 60 ? <Chip tone="warn">السجل قريب الانتهاء</Chip> : <Chip tone="ok">السجل ساري</Chip>;
            const links: [string, string, typeof Users, number?][] = [
              ["البيانات", page, IdCard],
              ["الالتزامات", `${page}?tab=compliance`, ShieldCheck, issues || undefined],
              ["العمالة", `${page}?tab=workers`, Users, c._count.workers],
              ["الفروع", `${page}?tab=branches`, GitBranch, c._count.branches],
              ["المستندات", `${page}?tab=documents`, FolderOpen, c._count.documents],
              ["العقود", `${page}?tab=contracts`, FileSignature, c._count.contracts],
              ["التواصل", `${page}?tab=communications`, MessageSquareText, c._count.interactions],
              ["المعاملات", `${page}?tab=transactions`, ArrowLeftRight, c._count.transactions],
              ["الهوية الرقمية", `${base}?tab=identity&co=${c.id}`, BadgeCheck],
              ["صحة المنشأة", `${base}?tab=health&co=${c.id}`, HeartPulse],
              ["التراخيص", `${base}?tab=licenses&co=${c.id}`, ShieldCheck],
              ["رحلة المستثمر", `${base}?tab=journey&co=${c.id}`, Route],
            ];
            return (
              <Glass as="li" key={c.id} className="flex min-w-0 flex-col gap-4 p-5">
                <div className="flex items-start gap-3">
                  <span className="cl-ico size-16 shrink-0 overflow-hidden">
                    {logo
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={logo} alt="" className="size-full bg-white object-contain p-1.5" />
                      : <Building2 size={30} strokeWidth={1.6} aria-hidden="true" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="cl-card-title line-clamp-2 text-lg"><Link href={page} className="hover:underline">{c.name}</Link></h3>
                    <p className="cl-muted mt-0.5 text-xs"><span dir="ltr">{companyCode(c.number)}</span>{[c.legalForm, c.city].filter(Boolean).map((x) => ` · ${x}`)}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {crChip}
                      {open.get(c.id) ? <Chip tone="info">{open.get(c.id)} معاملة جارية</Chip> : null}
                      {issues > 0 && <Chip tone="warn">{issues} التزام بحاجة لتجديد</Chip>}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="cl-tile p-2.5"><p className="cl-muted text-[11px]">السجل التجاري</p><p dir="ltr" className="truncate text-sm font-bold sm:text-base">{mask(c.crNumber)}</p></div>
                  <div className="cl-tile p-2.5"><p className="cl-muted text-[11px]">الامتثال</p><p className="font-bold">{score == null ? "—" : `${score}%`}</p></div>
                  <div className="cl-tile p-2.5"><p className="cl-muted text-[11px]">انتهاء السجل</p><p className="text-sm font-bold">{c.crExpiry ? formatDate(c.crExpiry) : "—"}</p></div>
                </div>

                {j.total > 0 && (
                  <div>
                    <div className="mb-1.5 flex justify-between text-xs font-bold"><span className="cl-muted">رحلة المستثمر</span><span>{j.done} من {j.total} · {j.pct}%</span></div>
                    <div className="cl-bar" role="progressbar" aria-valuenow={j.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`رحلة ${c.name}`}><i style={{ width: `${j.pct}%` }} /></div>
                  </div>
                )}

                <nav aria-label={`أقسام ${c.name}`} className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {links.map(([label, href, Icon, n]) => (
                    <Link key={label} href={href} className="flex min-w-0 items-center gap-1.5 rounded-xl border border-[var(--cl-line)] bg-white/70 px-2 py-2 text-[12.5px] font-semibold text-[var(--cl-ink)] transition hover:border-[var(--id-gold)] hover:text-[var(--id-gold-ink)]">
                      <Icon size={15} className="shrink-0 text-[var(--cl-gold)]" aria-hidden="true" />
                      <span className="truncate">{label}</span>
                      {n ? <span className="ms-auto rounded-full bg-[#f3e3b8] px-1.5 text-[10.5px] text-[var(--id-gold-ink)]">{n}</span> : null}
                    </Link>
                  ))}
                </nav>

                <Link href={page} className="cl-btn-gold mt-auto"><ExternalLink size={16} aria-hidden="true" /> فتح ملف الشركة</Link>
              </Glass>
            );
          })}
        </ul>
      )}
    </div>
  );
}
