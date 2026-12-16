import Link from "next/link";
import type { Prisma, PrMentionKind, PrSentiment } from "@prisma/client";
import { ExternalLink, Eye, Newspaper, ThumbsDown, ThumbsUp } from "lucide-react";
import MentionForm from "@/components/pr/MentionForm";
import PrFiles from "@/components/pr/PrFiles";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { arIn, arLookup } from "@/lib/ar-search";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { MENTION_KIND_LABELS, SENTIMENT_LABELS, SENTIMENT_STYLES, enumKeys } from "@/lib/pr";
import { riyadhToday } from "@/lib/time";
import { deleteMention } from "../media-actions";

export const metadata = { title: "التغطية الإعلامية" };
type SP = { q?: string; s?: string; k?: string; id?: string };
const fmt = (n: number) => n.toLocaleString("en-US");

export default async function MediaPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("pr");
  const edit = can(user, "pr", "EDIT");
  const manage = can(user, "pr", "MANAGE");
  const sp = await searchParams;
  const q = sp.q?.trim();
  const sentiment = enumKeys(SENTIMENT_LABELS).includes(sp.s as PrSentiment) ? (sp.s as PrSentiment) : undefined;
  const kind = enumKeys(MENTION_KIND_LABELS).includes(sp.k as PrMentionKind) ? (sp.k as PrMentionKind) : undefined;
  const today = riyadhToday();
  const yearStart = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));

  const ar = await arLookup(q, ["PrMention", "PrOrg"]);
  const where: Prisma.PrMentionWhereInput = sp.id ? { id: sp.id } : {
    AND: [
      q ? { OR: [
        { title: { contains: q, mode: "insensitive" } }, { outlet: { contains: q, mode: "insensitive" } }, ...arIn(ar, "PrMention"),
        { org: { name: { contains: q, mode: "insensitive" } } }, ...arIn(ar, "PrOrg", "orgId"),
      ] } : {},
      sentiment ? { sentiment } : {}, kind ? { kind } : {},
    ],
  };
  const [rows, year, orgs, clients] = await Promise.all([
    db.prMention.findMany({
      where, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 300,
      include: { org: { select: { id: true, name: true } }, createdBy: { select: { name: true } }, files: true },
    }),
    db.prMention.findMany({ where: { date: { gte: yearStart } }, select: { sentiment: true, reach: true } }),
    edit ? db.prOrg.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    edit ? db.client.findMany({ where: { archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
  ]);
  const pos = year.filter((m) => m.sentiment === "POSITIVE").length;
  const neg = year.filter((m) => m.sentiment === "NEGATIVE").length;
  const reach = year.reduce((s, m) => s + (m.reach ?? 0), 0);
  const yearLabel = today.getUTCFullYear();

  const chip = (href: string, active: boolean, l: string) => (
    <Link key={href} href={href} className={`rounded-full px-3 py-1.5 text-sm border ${active ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{l}</Link>
  );
  const qs = (o: Partial<SP>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ q, s: sentiment, k: kind, ...o })) if (v) u.set(k, v);
    const t = u.toString();
    return t ? `/pr/media?${t}` : "/pr/media";
  };

  return (
    <div className="space-y-6">
      <PageHeader title="التغطية الإعلامية" crumbs={[{ label: "العلاقات العامة", href: "/pr" }, { label: "التغطية الإعلامية" }]} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={`تغطيات ${yearLabel}`} value={year.length} icon={Newspaper} />
        <Kpi label="نسبة التغطية الإيجابية" value={year.length ? `${Math.round((pos / year.length) * 100)}%` : "—"} tone="text-emerald-300" icon={ThumbsUp} />
        <Kpi label="الوصول التقريبي" value={fmt(reach)} tone="text-sky-300" icon={Eye} />
        <Kpi label="تغطيات سلبية" value={neg} tone={neg ? "text-rose-300" : "text-white"} icon={ThumbsDown} />
      </div>

      {edit && <Collapsible label="تسجيل تغطية إعلامية"><MentionForm orgs={orgs} clients={clients} /></Collapsible>}

      {sp.id ? <Link href="/pr/media" className="link text-sm">عرض كل السجل</Link> : (
        <>
          <div className="flex flex-wrap gap-2">
            {chip(qs({ s: undefined }), !sentiment, "الكل")}
            {enumKeys(SENTIMENT_LABELS).map((k) => chip(qs({ s: k }), sentiment === k, SENTIMENT_LABELS[k]))}
          </div>
          <SearchBox placeholder="العنوان أو الوسيلة أو الجهة" defaultValue={q}>
            <select name="k" defaultValue={kind ?? ""} className="input !w-auto" aria-label="النوع">
              <option value="">كل الأنواع</option>
              {enumKeys(MENTION_KIND_LABELS).map((k) => <option key={k} value={k}>{MENTION_KIND_LABELS[k]}</option>)}
            </select>
            {sentiment && <input type="hidden" name="s" value={sentiment} />}
          </SearchBox>
        </>
      )}

      {rows.length === 0 ? <p className="card p-8 text-center text-neutral-500">لا توجد تغطيات مسجلة</p> : (
        <ul className="space-y-3">
          {rows.map((m) => (
            <li key={m.id} className="card space-y-2 p-4">
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-56 flex-1">
                  <div className="font-semibold text-navy-900">{m.title}</div>
                  <div className="text-xs text-neutral-500">
                    {m.outlet} · {MENTION_KIND_LABELS[m.kind]} · {formatDate(m.date)}
                    {m.reach != null && ` · وصول ${fmt(m.reach)}`}
                    {m.org && <> · <Link href={`/pr/partnerships/${m.org.id}`} className="link">{m.org.name}</Link></>}
                  </div>
                </div>
                <Badge className={SENTIMENT_STYLES[m.sentiment]}>{SENTIMENT_LABELS[m.sentiment]}</Badge>
              </div>
              {m.notes && <p className="whitespace-pre-line text-sm text-neutral-700">{m.notes}</p>}
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {m.url && <a href={m.url} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1">فتح الرابط <ExternalLink size={12} /></a>}
                <span className="text-neutral-500">سجّلها {m.createdBy.name}</span>
                {edit && !sp.id && <Link href={`/pr/media?id=${m.id}`} className="link">تعديل أو إرفاق</Link>}
                {edit && (manage || m.createdById === user.id) && <ConfirmForm action={deleteMention} fields={{ id: m.id }} confirm="حذف هذه التغطية من السجل؟" label="حذف" className="text-rose-600 hover:underline" />}
              </div>
              <PrFiles files={m.files} canDelete={edit} back="/pr/media" />
              {edit && sp.id && <Collapsible label="تعديل التغطية أو إرفاق ملف" defaultOpen><MentionForm m={m} orgs={orgs} clients={clients} /></Collapsible>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
