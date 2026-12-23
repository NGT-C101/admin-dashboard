import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Copy, FileDown, FileUp, Handshake, HeartPulse, LayoutGrid, List, MessageCircle, Sparkles, Wallet } from "lucide-react";
import OrgSquare from "@/components/clients/OrgSquare";
import OrgTile from "@/components/clients/OrgTile";
import Kpi from "@/components/ui/Kpi";
import { HEALTH_COLORS, HEALTH_LABELS, clientCode, logoUrl } from "@/lib/crm";
import { clientStats } from "@/lib/crm-data";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import FormStepper from "@/components/vis/FormStepper";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { can, requireSection } from "@/lib/auth";
import { CLIENT_STATUS_LABELS, CLIENT_STATUS_STYLES, whatsappLink } from "@/lib/clients";
import { arIn, arLookup } from "@/lib/ar-search";
import { db } from "@/lib/db";
import { formatDate, formatSAR } from "@/lib/format";
import { createClient } from "../actions";
import { ClientFields } from "../fields";
import { clientFormOptions, clientTags } from "@/lib/client-ops";

type SP = { q?: string; status?: string; manager?: string; vip?: string; archived?: string; view?: string; health?: string; tag?: string };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("clients");
  const sp = await searchParams;
  const ar = await arLookup(sp.q, ["Client", "Company"]);

  const and: Prisma.ClientWhereInput[] = [];
  if (sp.q) and.push({ OR: [
    { name: { contains: sp.q, mode: "insensitive" } },
    { nationalId: { contains: sp.q } },
    { phone: { contains: sp.q } },
    { phone2: { contains: sp.q } },
    { city: { contains: sp.q, mode: "insensitive" } },
    { tags: { has: sp.q.trim() } },
    { representatives: { some: { OR: [{ name: { contains: sp.q, mode: "insensitive" } }, { phone: { contains: sp.q.replace(/\s/g, "") } }] } } },
    ...arIn(ar, "Client"), ...arIn(ar, "Company").map((some) => ({ companies: { some } })),
    ...(/^\s*(cl)?[\s-]*\d+\s*$/i.test(sp.q) ? [{ number: Number(sp.q.replace(/\D/g, "")) }] : []),
    { companies: { some: { OR: [
      { name: { contains: sp.q, mode: "insensitive" } }, { crNumber: { contains: sp.q } },
      { unifiedNumber: { contains: sp.q } }, { vatNumber: { contains: sp.q } },
    ] } } },
  ] });
  if (sp.status) and.push({ status: sp.status as never });
  if (sp.manager === "me") and.push({ accountManagerId: user.id });
  else if (sp.manager === "none") and.push({ accountManagerId: null });
  else if (sp.manager) and.push({ accountManagerId: sp.manager });
  if (sp.vip) and.push({ vip: true });
  if (sp.tag) and.push({ tags: { has: sp.tag } });
  and.push({ archivedAt: sp.archived ? { not: null } : null });

  const [clients, users, counts, tags, hiddenArchived, formOpts] = await Promise.all([
    db.client.findMany({
      where: { AND: and },
      orderBy: [{ vip: "desc" }, { createdAt: "desc" }],
      take: 300,
      include: {
        accountManager: { select: { name: true } },
        companies: { select: { id: true, name: true, crNumber: true }, orderBy: { createdAt: "asc" } },
        interactions: { select: { occurredAt: true }, orderBy: { occurredAt: "desc" }, take: 1 },
        _count: { select: { documents: true } },
      },
    }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.client.groupBy({ by: ["status"], where: { archivedAt: null }, _count: true }),
    clientTags(),
    // عملاء مؤرشفون يطابقون البحث نفسه (مخفيون من القائمة): نُنبّه إليهم حتى لا يُظن أنهم غير موجودين
    sp.archived ? Promise.resolve(0) : db.client.count({ where: { AND: [...and.slice(0, -1), { archivedAt: { not: null } }] } }),
    can(user, "clients", "EDIT") ? clientFormOptions() : Promise.resolve(undefined),
  ]);
  const countOf = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const stats = await clientStats(clients);
  const shown = sp.health ? clients.filter((c) => {
    const h = stats.get(c.id)?.health;
    return sp.health === "risk" ? h && h.level !== "good" : true;
  }) : clients;
  const needs = clients.filter((c) => { const h = stats.get(c.id)?.health; return h && h.level !== "good"; }).length;
  const totalFees = [...stats.values()].reduce((a, x) => a + x.fees, 0);
  const tableView = sp.view === "table";
  const qs = (o: Partial<SP>) => `?${new URLSearchParams(Object.entries({ ...sp, ...o }).filter(([, v]) => v) as [string, string][])}`;

  return (
    <div className="space-y-6">
      <PageHeader title="العملاء" crumbs={[{ label: "العملاء" }]} actions={
        <>
          {/* تحميل ملف: لازم رابط عادي مش تنقّل بين الصفحات */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/api/export/clients" className="btn-secondary"><FileDown size={16} /> تصدير Excel</a>
          {can(user, "clients", "EDIT") && <Link href="/clients/import" className="btn-secondary"><FileUp size={16} /> استيراد</Link>}
          {can(user, "clients", "MANAGE") && <Link href="/clients/duplicates" className="btn-secondary"><Copy size={16} /> المكررون</Link>}
          {can(user, "clients", "MANAGE") && <Link href="/clients/weekly" className="btn-secondary">التقرير الأسبوعي</Link>}
          {can(user, "clients", "MANAGE") && <Link href="/clients/transfer" className="btn-secondary">نقل العملاء</Link>}
        </>
      } />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label="عملاء نشطون" value={countOf("ACTIVE")} tone="text-emerald-300" icon={Handshake} />
        <Kpi label="عملاء محتملون" value={countOf("LEAD")} tone="text-sky-300" icon={Sparkles} />
        <Kpi label="يحتاجون متابعة" value={needs} tone={needs ? "text-amber-300" : "text-white"} icon={HeartPulse} hint="مؤشر صحة العلاقة أقل من 75" />
        <Kpi label="إجمالي الأتعاب (المعروضين)" value={formatSAR(totalFees)} tone="text-gold-300" icon={Wallet} />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {[["", "الكل", counts.reduce((a, c) => a + c._count, 0)], ["ACTIVE", "نشط", countOf("ACTIVE")], ["LEAD", "محتمل", countOf("LEAD")], ["INACTIVE", "متوقف", countOf("INACTIVE")]].map(([v, l, n]) => (
          <Link key={v as string} href={qs({ status: v as string })}
            className={`rounded-full px-3 py-1.5 border ${(sp.status ?? "") === v ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>
            {l} <span className="opacity-70">({n})</span>
          </Link>
        ))}
        <Link href={qs({ health: sp.health ? "" : "risk" })} className={`rounded-full px-3 py-1.5 border ${sp.health ? "bg-amber-400 border-amber-400 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>
          يحتاجون متابعة ({needs})
        </Link>
        <span className="mr-auto inline-flex overflow-hidden rounded-full border border-white/20">
          <Link href={qs({ view: "" })} className={`px-3 py-1.5 ${!tableView ? "bg-white/15 text-white" : "text-navy-100"}`} aria-label="عرض البطاقات"><LayoutGrid size={15} /></Link>
          <Link href={qs({ view: "table" })} className={`px-3 py-1.5 ${tableView ? "bg-white/15 text-white" : "text-navy-100"}`} aria-label="عرض الجدول"><List size={15} /></Link>
        </span>
      </div>

      {tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-navy-100">التصنيفات:</span>
          {tags.map((t) => (
            <Link key={t.tag} href={qs({ tag: sp.tag === t.tag ? "" : t.tag })}
              className={`rounded-full px-2.5 py-1 border ${sp.tag === t.tag ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>
              # {t.tag} <span className="opacity-70">({t.count})</span>
            </Link>
          ))}
        </div>
      )}

      {can(user, "clients", "EDIT") && (
        <Collapsible label="إضافة عميل جديد" id="new-client">
          <FormStepper steps={[
            { label: "بيانات العميل", fields: ["name", "phone", "email", "nationality"], required: true },
            { label: "الشركة", fields: ["companyName", "companyCr", "unifiedNumber"] },
            { label: "المسؤول والتصنيف", fields: ["accountManagerId", "status", "tier", "source", "tags"] },
            { label: "ملاحظات", fields: ["notes"] },
          ]} />
          <ActionForm action={createClient} submitLabel="حفظ العميل">
            <ClientFields users={users} clients={formOpts?.clients} tagOptions={formOpts?.tagOptions} />
          </ActionForm>
        </Collapsible>
      )}

      <SearchBox placeholder="الاسم، الهوية، الجوال، المدينة، الشركة، السجل، الرقم الموحد أو الضريبي" defaultValue={sp.q}>
        {sp.status && <input type="hidden" name="status" value={sp.status} />}
        {sp.tag && <input type="hidden" name="tag" value={sp.tag} />}
        <select name="manager" defaultValue={sp.manager ?? ""} className="input w-auto" aria-label="مدير الحساب">
          <option value="">كل المسؤولين</option>
          <option value="me">عملائي</option>
          <option value="none">بدون مسؤول</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-sm px-2">
          <input type="checkbox" name="vip" value="1" defaultChecked={!!sp.vip} className="size-4 accent-brand-600" /> المميزون فقط
        </label>
        <label className="flex items-center gap-1.5 text-sm px-2">
          <input type="checkbox" name="archived" value="1" defaultChecked={!!sp.archived} className="size-4 accent-brand-600" />المؤرشفون
        </label>
      </SearchBox>

      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-navy-100">
        <span>{shown.length} عميل</span>
        {hiddenArchived > 0 && (
          <Link href={`/clients/directory?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => typeof v === "string")), archived: "1" })}`} className="link">
            + {hiddenArchived} {hiddenArchived === 1 ? "عميل مؤرشف لا يظهر" : "عملاء مؤرشفون لا يظهرون"} هنا — اعرضهم
          </Link>
        )}
      </p>
      {!tableView && (
        shown.length === 0 ? <p className="card p-10 text-center text-neutral-500">{sp.q || sp.status || sp.manager || sp.vip ? "لا توجد نتائج" : "لا يوجد عملاء بعد — ابدأ بإضافة أول عميل"}</p> : (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
            {shown.map((c) => {
              const st = stats.get(c.id)!;
              const h = st.health;
              return (
                <OrgSquare key={c.id} href={`/clients/directory/${c.id}`} name={c.name} code={clientCode(c.number)} logo={logoUrl("client", c)} muted={!!c.archivedAt} vip={c.vip}
                  badge={<>
                    {c.vip && <span className="rounded-full bg-gradient-to-br from-gold-300 to-gold-600 px-2 py-0.5 text-[11px] font-bold text-navy-950">مميز</span>}
                    {st.overdueTx > 0 && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold">{st.overdueTx} متأخرة</span>}
                  </>}
                  sub={[c.city, `${st.companies} ${st.companies === 1 ? "شركة" : "شركات"}`, st.openTx ? `${st.openTx} جارية` : null].filter(Boolean).join(" · ")}
                  footer={<>
                    <span className={c.status === "ACTIVE" ? "text-emerald-300" : c.status === "LEAD" ? "text-sky-300" : "text-neutral-300"}>● {CLIENT_STATUS_LABELS[c.status]}</span>
                    {h && <span style={{ color: HEALTH_COLORS[h.level] }} title={h.reasons.join("، ") || HEALTH_LABELS[h.level]}>♥ {h.score}</span>}
                  </>} />
              );
            })}
          </div>
        )
      )}
      {tableView && <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr><th>العميل</th><th>الحالة</th><th>الجوال</th><th>الشركات والسجل التجاري</th><th>المسؤول</th><th>آخر تواصل</th><th>المستندات</th></tr>
          </thead>
          <tbody>
            {shown.map((c) => {
              const wa = whatsappLink(c.phone);
              return (
                <tr key={c.id}>
                  <td><div className="flex items-center gap-2">
                    <OrgTile name={c.name} logo={logoUrl("client", c)} size="sm" />
                    <span><Link href={`/clients/directory/${c.id}`} className="link">{c.name}</Link>
                    {c.vip && <span className="mr-1" role="img" aria-label="عميل مميز">👑</span>}
                    {c.city && <span className="block text-xs text-neutral-500">{c.city}</span>}</span></div>
                  </td>
                  <td><Badge className={CLIENT_STATUS_STYLES[c.status]}>{CLIENT_STATUS_LABELS[c.status]}</Badge></td>
                  <td className="whitespace-nowrap">
                    {c.phone ? (
                      <span className="flex items-center gap-2">
                        <span dir="ltr">{c.phone}</span>
                        {wa && <a href={wa} target="_blank" rel="noopener" title="واتساب" className="text-emerald-600"><MessageCircle size={15} /></a>}
                      </span>
                    ) : "—"}
                  </td>
                  <td>
                    {c.companies.length === 0 && <span className="text-neutral-400">—</span>}
                    {c.companies.map((co) => (
                      <div key={co.id} className="flex flex-wrap gap-x-2">
                        <Link href={`/clients/companies/${co.id}`} className="hover:underline">{co.name}</Link>
                        {co.crNumber && <span className="text-xs text-neutral-500" dir="ltr">{co.crNumber}</span>}
                      </div>
                    ))}
                  </td>
                  <td>{c.accountManager?.name ?? <span className="text-neutral-400">—</span>}</td>
                  <td className="text-xs whitespace-nowrap">{c.interactions[0] ? formatDate(c.interactions[0].occurredAt) : <span className="text-neutral-400">—</span>}</td>
                  <td>{c._count.documents}</td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr><td colSpan={7} className="text-center text-neutral-500 py-10">
                {sp.q || sp.status || sp.manager || sp.vip ? "لا توجد نتائج" : "لا يوجد عملاء بعد — ابدأ بإضافة أول عميل"}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>}
    </div>
  );
}
