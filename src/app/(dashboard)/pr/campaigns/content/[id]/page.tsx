import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ExternalLink } from "lucide-react";
import { ContentForm, MetricsForm, MoveButton, PublishForm, ReviewForm } from "@/components/pr/CampaignForms";
import { CopyButton } from "@/components/pr/CopyLink";
import PrFiles from "@/components/pr/PrFiles";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  CONTENT_EDITABLE, CONTENT_STATUS_LABELS, CONTENT_STATUS_STYLES, CONTENT_TYPE_LABELS, PLATFORM_COLORS, PLATFORM_LABELS,
  contentNumber, engagementRate,
} from "@/lib/pr";
import { canOpenContent } from "@/lib/pr-access";
import { deleteContent } from "../../../campaign-actions";

export const metadata = { title: "مادة محتوى" };

const STEPS = [["IDEA", "فكرة"], ["DRAFT", "إعداد"], ["IN_REVIEW", "اعتماد"], ["APPROVED", "معتمدة"], ["PUBLISHED", "نُشرت"]] as const;
const fmt = (n: number | null) => (n == null ? "—" : n.toLocaleString("en-US"));

export default async function ContentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!(await canOpenContent(user, id))) notFound();
  const c = await db.prContent.findUnique({
    where: { id },
    include: {
      campaign: { select: { id: true, name: true } }, assignee: { select: { name: true } }, createdBy: { select: { name: true } },
      reviewedBy: { select: { name: true } }, files: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!c) notFound();
  const pr = can(user, "pr");
  const edit = can(user, "pr", "EDIT");
  const manage = can(user, "pr", "MANAGE");
  const work = edit || c.assigneeId === user.id;
  const editableNow = (CONTENT_EDITABLE as readonly string[]).includes(c.status) || (manage && ["IN_REVIEW", "APPROVED"].includes(c.status));
  const [users, campaigns] = await Promise.all([
    edit ? db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    edit ? db.prCampaign.findMany({ where: { OR: [{ status: { in: ["PLANNED", "ACTIVE"] } }, { id: c.campaignId ?? "" }] }, orderBy: { startDate: "desc" }, select: { id: true, name: true } }) : [],
  ]);
  const stepIdx = STEPS.findIndex(([k]) => k === (c.status === "RETURNED" ? "DRAFT" : c.status));
  const late = c.publishAt && c.publishAt < new Date() && !["PUBLISHED", "CANCELLED"].includes(c.status);
  const rate = engagementRate(c);
  const back = `/pr/campaigns/content/${c.id}`;
  const crumbs = pr
    ? [{ label: "الحملات وتقويم المحتوى", href: "/pr/campaigns" }, ...(c.campaign ? [{ label: c.campaign.name, href: `/pr/campaigns/${c.campaign.id}` }] : []), { label: contentNumber(c.number) }]
    : [{ label: contentNumber(c.number) }];

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader title={c.title} crumbs={crumbs} actions={<Badge className={CONTENT_STATUS_STYLES[c.status]}>{CONTENT_STATUS_LABELS[c.status]}</Badge>} />

      {/* مسار الاعتماد */}
      {c.status !== "CANCELLED" && (
        <ol className="card flex items-center gap-1 overflow-x-auto p-3 text-xs">
          {STEPS.map(([k, l], i) => (
            <li key={k} className="flex min-w-max flex-1 items-center gap-1.5">
              <span className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full font-bold ${i < stepIdx || c.status === "PUBLISHED" ? "bg-emerald-600 text-white" : i === stepIdx ? "bg-gold-500 text-navy-950" : "bg-neutral-100 text-neutral-500"}`}>
                {i < stepIdx || c.status === "PUBLISHED" ? <Check size={14} /> : i + 1}
              </span>
              <span className={i === stepIdx ? "font-semibold" : "text-neutral-500"}>{l}</span>
              {i < STEPS.length - 1 && <span className="mx-1 h-px flex-1 bg-neutral-200" />}
            </li>
          ))}
        </ol>
      )}

      {c.reviewNote && ["RETURNED", "APPROVED"].includes(c.status) && (
        <p className={`rounded-xl p-3 text-sm ring-1 ${c.status === "RETURNED" ? "bg-rose-50 text-rose-800 ring-rose-200" : "bg-emerald-50 text-emerald-800 ring-emerald-200"}`}>
          <b>{c.status === "RETURNED" ? "ملاحظات التعديل" : "ملاحظة الاعتماد"} ({c.reviewedBy?.name}):</b> {c.reviewNote}
        </p>
      )}
      {late && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">تجاوزت المادة موعد نشرها ({formatDateTime(c.publishAt!)}) ولم تُنشر بعد.</p>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] [&>*]:min-w-0">
        <div className="space-y-6">
          <section className="card p-5 space-y-3">
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div><dt className="inline text-neutral-500">الرقم: </dt><dd className="inline" dir="ltr">{contentNumber(c.number)}</dd></div>
              <div><dt className="inline text-neutral-500">النوع: </dt><dd className="inline">{CONTENT_TYPE_LABELS[c.type]}</dd></div>
              <div><dt className="inline text-neutral-500">موعد النشر: </dt><dd className="inline">{c.publishAt ? formatDateTime(c.publishAt) : "لم يُحدد"}</dd></div>
              <div><dt className="inline text-neutral-500">المسؤول عن الإعداد: </dt><dd className="inline">{c.assignee?.name ?? "—"}</dd></div>
              {c.campaign && <div><dt className="inline text-neutral-500">الحملة: </dt><dd className="inline">{pr ? <Link href={`/pr/campaigns/${c.campaign.id}`} className="link">{c.campaign.name}</Link> : c.campaign.name}</dd></div>}
              {c.occasion && <div><dt className="inline text-neutral-500">المناسبة: </dt><dd className="inline">{c.occasion}</dd></div>}
              <div className="sm:col-span-2 flex flex-wrap gap-1.5">
                {c.platforms.map((p) => (
                  <span key={p} className="inline-flex items-center gap-1 rounded-full bg-neutral-50 px-2.5 py-0.5 text-xs ring-1 ring-neutral-200">
                    <span className="size-2 rounded-full" style={{ background: PLATFORM_COLORS[p] }} />{PLATFORM_LABELS[p]}
                  </span>
                ))}
              </div>
              <div className="sm:col-span-2 text-xs text-neutral-500">
                أضافها {c.createdBy.name} — {formatDate(c.createdAt)}
                {c.reviewedBy && c.reviewedAt && ` · راجعها ${c.reviewedBy.name} — ${formatDate(c.reviewedAt)}`}
                {c.publishedAt && ` · نُشرت ${formatDateTime(c.publishedAt)}`}
              </div>
            </dl>
          </section>

          <section className="card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold">النص</h2>
              {c.body && <span className="ms-auto"><CopyButton text={c.body} /></span>}
            </div>
            {c.body ? <p className="whitespace-pre-line rounded-xl bg-neutral-50 p-4 text-sm leading-7">{c.body}</p> : <p className="text-sm text-neutral-500">لم يُكتب النص بعد.</p>}
            <PrFiles files={c.files} canDelete={edit && c.status !== "PUBLISHED"} back={back} />
            {work && editableNow && <Collapsible label="تعديل المادة أو إرفاق التصميم"><ContentForm c={c} users={users} campaigns={campaigns} limited={!edit} /></Collapsible>}
          </section>

          {c.status === "PUBLISHED" && (
            <section className="card p-5 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold">التفاعل</h2>
                {c.url && <a href={c.url} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1 text-sm">فتح المنشور <ExternalLink size={14} /></a>}
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {([["المشاهدات", c.views], ["الإعجابات", c.likes], ["المشاركات", c.shares], ["التعليقات", c.comments]] as const).map(([l, v]) => (
                  <div key={l} className="rounded-xl bg-neutral-50 p-3 text-center ring-1 ring-neutral-200">
                    <div className="stat-value text-xl">{fmt(v)}</div><div className="text-xs text-neutral-500">{l}</div>
                  </div>
                ))}
                <div className="rounded-xl bg-neutral-50 p-3 text-center ring-1 ring-neutral-200">
                  <div className="stat-value text-xl" dir="ltr">{rate == null ? "—" : `${(rate * 100).toFixed(1)}%`}</div><div className="text-xs text-neutral-500">معدل التفاعل</div>
                </div>
              </div>
              {work && <Collapsible label="تحديث أرقام التفاعل"><MetricsForm c={c} /></Collapsible>}
            </section>
          )}
        </div>

        <aside className="space-y-4">
          <section className="card p-4 space-y-3">
            <h2 className="font-semibold">الإجراء التالي</h2>
            {c.status === "IDEA" && work && <MoveButton id={c.id} to="DRAFT" label="بدء الإعداد" />}
            {(CONTENT_EDITABLE as readonly string[]).includes(c.status) && work && (
              <>
                <p className="text-xs text-neutral-500">بعد اكتمال النص أو التصميم، أرسل المادة لمدير العلاقات العامة لاعتمادها.</p>
                <MoveButton id={c.id} to="IN_REVIEW" label="إرسال للاعتماد" />
              </>
            )}
            {c.status === "IN_REVIEW" && (manage ? <ReviewForm id={c.id} /> : <p className="text-sm text-neutral-600">بانتظار اعتماد مدير العلاقات العامة.</p>)}
            {c.status === "APPROVED" && (work ? (
              <>
                <p className="text-xs text-neutral-500">بعد النشر على المنصات، سجّل النشر وأضف الرابط.</p>
                <PublishForm id={c.id} />
              </>
            ) : <p className="text-sm text-neutral-600">معتمدة بانتظار النشر.</p>)}
            {c.status === "PUBLISHED" && <p className="text-sm text-emerald-700">نُشرت المادة. حدّث أرقام التفاعل بعد أيام من النشر لقياس الأداء.</p>}
            {c.status === "CANCELLED" && (edit ? <MoveButton id={c.id} to="IDEA" label="إعادة فتح المادة" /> : <p className="text-sm text-neutral-600">المادة ملغاة.</p>)}
            {!work && !["IN_REVIEW", "PUBLISHED", "CANCELLED", "APPROVED"].includes(c.status) && <p className="text-sm text-neutral-600">قيد الإعداد لدى {c.assignee?.name ?? "الفريق"}.</p>}
          </section>
          {edit && !["PUBLISHED", "CANCELLED"].includes(c.status) && (
            <MoveButton id={c.id} to="CANCELLED" label="إلغاء المادة" confirm="إلغاء هذه المادة من التقويم؟" />
          )}
          {(manage || (edit && c.createdById === user.id && c.status !== "PUBLISHED")) && (
            <ConfirmForm action={deleteContent} fields={{ id: c.id }} confirm="حذف المادة ومرفقاتها نهائياً؟" label="حذف نهائي" className="text-sm text-rose-600 hover:underline" />
          )}
        </aside>
      </div>
    </div>
  );
}
