import Link from "next/link";
import { notFound } from "next/navigation";
import { CampaignForm, CampaignResultForm, ContentForm } from "@/components/pr/CampaignForms";
import PrFiles from "@/components/pr/PrFiles";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import {
  CAMPAIGN_VIEW_LABELS, CAMPAIGN_VIEW_STYLES, CONTENT_STATUS_LABELS, CONTENT_STATUS_STYLES, CONTENT_TYPE_LABELS, PLATFORM_COLORS, PLATFORM_LABELS,
  campaignNumber, campaignView, contentNumber, engagementRate,
} from "@/lib/pr";
import { riyadhToday } from "@/lib/time";
import { cancelCampaign, deleteCampaign } from "../../campaign-actions";
import DealSourceImpact from "@/components/pr/DealSourceImpact";

export const metadata = { title: "حملة" };
const fmt = (n: number) => n.toLocaleString("en-US");

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSection("pr");
  const edit = can(user, "pr", "EDIT");
  const manage = can(user, "pr", "MANAGE");
  const { id } = await params;
  const c = await db.prCampaign.findUnique({
    where: { id },
    include: {
      owner: { select: { name: true } }, createdBy: { select: { name: true } }, files: { orderBy: { createdAt: "asc" } },
      contents: { orderBy: [{ publishAt: { sort: "asc", nulls: "last" } }], include: { assignee: { select: { name: true } } } },
    },
  });
  if (!c) notFound();
  const today = riyadhToday();
  const v = campaignView(c, today);
  const open = c.status !== "CANCELLED";
  const users = edit ? await db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  const pub = c.contents.filter((x) => x.status === "PUBLISHED");
  const live = c.contents.filter((x) => x.status !== "CANCELLED");
  const sum = (k: "views" | "likes" | "shares" | "comments") => pub.reduce((s, x) => s + (x[k] ?? 0), 0);
  const totals = { views: sum("views"), likes: sum("likes"), shares: sum("shares"), comments: sum("comments") };
  const rate = engagementRate(totals);

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader title={c.name} crumbs={[{ label: "الحملات", href: "/pr/campaigns?tab=campaigns" }, { label: campaignNumber(c.number) }]}
        actions={<Badge className={CAMPAIGN_VIEW_STYLES[v]}>{CAMPAIGN_VIEW_LABELS[v]}</Badge>} />
      {v === "AWAITING" && edit && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">انتهت مدة الحملة. يرجى تسجيل نتائجها لإغلاقها.</p>}

      <section className="card p-5 space-y-3">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div><dt className="inline text-neutral-500">الرقم: </dt><dd className="inline" dir="ltr">{campaignNumber(c.number)}</dd></div>
          <div><dt className="inline text-neutral-500">المدة: </dt><dd className="inline">{formatDate(c.startDate)}{c.endDate ? ` — ${formatDate(c.endDate)}` : " — مفتوحة"}</dd></div>
          <div><dt className="inline text-neutral-500">المسؤول: </dt><dd className="inline">{c.owner?.name ?? "—"}</dd></div>
          <div><dt className="inline text-neutral-500">الميزانية: </dt><dd className="inline">{c.budget ? formatSAR(c.budget) : "—"}{c.spent != null && ` · المصروف ${formatSAR(c.spent)}`}</dd></div>
          {c.audience && <div className="sm:col-span-2"><dt className="inline text-neutral-500">الجمهور: </dt><dd className="inline">{c.audience}</dd></div>}
          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-1.5">
            {c.channels.map((p) => (
              <span key={p} className="inline-flex items-center gap-1 rounded-full bg-neutral-50 px-2.5 py-0.5 text-xs ring-1 ring-neutral-200">
                <span className="size-2 rounded-full" style={{ background: PLATFORM_COLORS[p] }} />{PLATFORM_LABELS[p]}
              </span>
            ))}
          </div>
          <div className="sm:col-span-2 lg:col-span-3 text-xs text-neutral-500">أضافها {c.createdBy.name} — {formatDate(c.createdAt)}</div>
        </dl>
        {c.goal && <div className="rounded-xl bg-neutral-50 p-3 text-sm"><b>الهدف: </b><span className="whitespace-pre-line">{c.goal}</span></div>}
        <PrFiles files={c.files} canDelete={edit} back={`/pr/campaigns/${c.id}`} />
        {edit && open && <Collapsible label="تعديل الحملة أو إرفاق ملف"><CampaignForm c={c} users={users} /></Collapsible>}
      </section>

      {/* مؤشرات المواد */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {([["المواد المنشورة", `${pub.length} من ${live.length}`], ["المشاهدات", fmt(totals.views)], ["الإعجابات", fmt(totals.likes)], ["المشاركات", fmt(totals.shares)]] as const).map(([l, val]) => (
          <div key={l} className="card p-3 text-center"><div className="stat-value text-xl">{val}</div><div className="text-xs text-neutral-500">{l}</div></div>
        ))}
        <div className="card p-3 text-center"><div className="stat-value text-xl" dir="ltr">{rate == null ? "—" : `${(rate * 100).toFixed(1)}%`}</div><div className="text-xs text-neutral-500">معدل التفاعل</div></div>
      </div>

      <section className="card p-5 space-y-4">
        <h2 className="font-semibold">مواد الحملة ({live.length})</h2>
        {edit && open && (
          <Collapsible label="إضافة مادة للحملة">
            <ContentForm users={users} campaigns={[{ id: c.id, name: c.name }]} defaults={{ campaignId: c.id, platforms: c.channels }} stay />
          </Collapsible>
        )}
        {c.contents.length === 0 ? <p className="text-sm text-neutral-500">لا توجد مواد بعد.</p> : (
          <ul className="divide-y divide-neutral-100">
            {c.contents.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                <div className="min-w-48 flex-1">
                  <Link href={`/pr/campaigns/content/${x.id}`} className={`font-semibold hover:underline ${x.status === "CANCELLED" ? "text-neutral-400 line-through" : "text-navy-900"}`}>{x.title}</Link>
                  <div className="text-xs text-neutral-500">
                    <span dir="ltr">{contentNumber(x.number)}</span> · {CONTENT_TYPE_LABELS[x.type]} · {x.publishAt ? formatDateTime(x.publishAt) : "بلا موعد"}{x.assignee ? ` · ${x.assignee.name}` : ""}
                    {x.status === "PUBLISHED" && x.views != null && ` · ${fmt(x.views)} مشاهدة`}
                  </div>
                </div>
                <Badge className={CONTENT_STATUS_STYLES[x.status]}>{CONTENT_STATUS_LABELS[x.status]}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      {open && (c.status === "DONE" || v === "AWAITING" || v === "RUNNING") && (
        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">النتائج</h2>
          {c.status === "DONE" && (
            <div className="space-y-2 text-sm">
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-neutral-600">
                {c.spent != null && <span>المصروف: <b>{formatSAR(c.spent)}</b>{c.budget ? ` من ${formatSAR(c.budget)}` : ""}</span>}
                {c.reach != null && <span>الوصول: <b>{fmt(c.reach)}</b></span>}
                {c.leads != null && <span>عملاء محتملون: <b>{c.leads}</b></span>}
              </div>
              <p className="whitespace-pre-line rounded-xl bg-neutral-50 p-3">{c.results}</p>
            </div>
          )}
          {edit && (v === "AWAITING" ? <CampaignResultForm c={c} /> : <Collapsible label={c.status === "DONE" ? "تعديل النتائج" : "تسجيل النتائج وإغلاق الحملة مبكراً"}><CampaignResultForm c={c} /></Collapsible>)}
        </section>
      )}

      <DealSourceImpact by={{ campaignId: c.id }} cost={c.spent != null ? Number(c.spent) : c.budget != null ? Number(c.budget) : null} canSee={can(user, "clients")}
        newHref={can(user, "clients", "EDIT") ? `/clients/pipeline/new?${new URLSearchParams({ campaignId: c.id, source: "حملة تسويقية" })}` : null} />

      <div className="flex flex-wrap gap-4">
        {edit && c.status !== "DONE" && (
          <ConfirmForm action={cancelCampaign} fields={{ id: c.id }} confirm={open ? "إلغاء الحملة؟" : "إعادة تفعيل الحملة؟"} label={open ? "إلغاء الحملة" : "إعادة تفعيل الحملة"}
            className={open ? "text-sm text-rose-600 hover:underline" : "text-sm link"} />
        )}
        {manage && <ConfirmForm action={deleteCampaign} fields={{ id: c.id }} confirm="حذف الحملة نهائياً؟ (تبقى موادها في التقويم بلا حملة)" label="حذف الحملة نهائياً" className="text-sm text-rose-600 hover:underline" />}
      </div>
    </div>
  );
}
