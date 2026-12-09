import Link from "next/link";
import type { IntakeStatus, Prisma } from "@prisma/client";
import { ArrowLeftRight, Inbox, Link2, MessageCircle, Paperclip } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import PageHeader from "@/components/ui/PageHeader";
import CopyLink from "@/components/pr/CopyLink";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime, txNumber } from "@/lib/format";
import { INTAKE_STATUS, intakeNumber, requestUrl, requestWhatsapp } from "@/lib/intake";
import { daysAr, daysSince } from "@/lib/tx-workflow";
import { makeRequestLink, rejectIntake, stopRequestLink } from "../intake-actions";

export const metadata = { title: "طلبات العملاء الإلكترونية" };

const TABS: [string, string][] = [["NEW", "جديدة"], ["CONVERTED", "حُوّلت لمعاملات"], ["REJECTED", "اعتذار"], ["all", "الكل"]];
const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`;

export default async function IntakePage({ searchParams }: { searchParams: Promise<{ status?: string; client?: string }> }) {
  const user = await requireSection("requests");
  const edit = can(user, "requests", "EDIT");
  const sp = await searchParams;
  const status = TABS.some(([k]) => k === sp.status) ? sp.status! : "NEW";
  const where: Prisma.TxIntakeWhereInput = status === "all" ? {} : { status: status as IntakeStatus };
  const [list, counts, clients, linked, picked] = await Promise.all([
    db.txIntake.findMany({
      where, orderBy: { createdAt: status === "NEW" ? "asc" : "desc" }, take: 100,
      include: { client: { select: { name: true } }, company: { select: { name: true } }, documents: { select: { id: true, fileName: true } } },
    }),
    db.txIntake.groupBy({ by: ["status"], _count: true }),
    edit ? db.client.findMany({ where: { archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    db.client.findMany({ where: { requestToken: { not: null }, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, phone: true, requestToken: true, _count: { select: { intakes: true } } } }),
    sp.client ? db.client.findFirst({ where: { id: sp.client, requestToken: { not: null } }, select: { id: true, name: true, phone: true, requestToken: true } }) : null,
  ]);
  const n = Object.fromEntries(counts.map((c) => [c.status, c._count])) as Record<string, number>;
  const txs = new Map((await db.transaction.findMany({ where: { id: { in: list.map((i) => i.transactionId).filter((x): x is string => !!x) } }, select: { id: true, number: true } })).map((t) => [t.id, t.number]));
  const pickedUrl = picked ? await requestUrl(picked.requestToken!) : null;
  const now = Date.now();

  return (
    <div className="space-y-6">
      <PageHeader title="طلبات العملاء الإلكترونية" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "طلبات العملاء الإلكترونية" }]} />
      <div className="card space-y-3 p-4">
        <p className="flex items-center gap-2 font-semibold text-gold-500"><Link2 size={16} /> رابط «اطلب خدمة» لكل عميل</p>
        <p className="text-sm text-navy-100">رابط خاص يرسله الموظف للعميل مرة واحدة: يطلب منه أي خدمة جديدة ويرفق المستندات في أي وقت، فيصل الطلب هنا وإلى مسؤول العميل، ويُحوَّل إلى معاملة بضغطة. ويرى العميل حالة طلباته ورابط متابعة المعاملة الناتجة.</p>
        {edit && (
          <form action={makeRequestLink} className="flex flex-wrap items-center gap-2">
            <select name="clientId" required defaultValue="" className="input max-w-xs">
              <option value="" disabled>اختر العميل</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button className="btn-primary">إنشاء الرابط / عرضه</button>
          </form>
        )}
        {picked && pickedUrl && (
          <div className="space-y-2 rounded-xl border border-gold-500/40 p-3">
            <p className="text-sm font-semibold">رابط {picked.name}</p>
            <CopyLink url={pickedUrl} />
            <div className="flex flex-wrap gap-2">
              {(() => { const wa = requestWhatsapp(picked.phone, picked.name, pickedUrl); return wa && <a href={wa} target="_blank" rel="noreferrer" className="btn-secondary !px-3 !py-1 !text-xs"><MessageCircle size={13} /> إرسال عبر واتساب</a>; })()}
              {edit && <form action={makeRequestLink}><input type="hidden" name="clientId" value={picked.id} /><input type="hidden" name="rotate" value="1" /><button className="btn-secondary !px-3 !py-1 !text-xs">رابط جديد (يُبطل القديم)</button></form>}
            </div>
          </div>
        )}
        {linked.length > 0 && (
          <details>
            <summary className="cursor-pointer select-none text-sm text-brand-700">العملاء الذين لديهم رابط ({linked.length})</summary>
            <ul className="mt-2 divide-y divide-white/10 text-sm">
              {linked.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>{c.name} <span className="text-xs text-neutral-500">· {c._count.intakes} طلب</span></span>
                  <span className="flex items-center gap-3">
                    <Link href={`/requests/intake?client=${c.id}`} className="text-xs text-gold-300 hover:underline">عرض الرابط</Link>
                    {edit && <form action={stopRequestLink}><input type="hidden" name="clientId" value={c.id} /><button className="text-xs text-rose-600 hover:underline">إيقاف</button></form>}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map(([k, v]) => (
          <Link key={k} href={k === "NEW" ? "/requests/intake" : `/requests/intake?status=${k}`} className={chip(status === k)}>
            {v}{k !== "all" && n[k] ? ` (${n[k]})` : ""}
          </Link>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="card flex items-center gap-2 p-6 text-sm text-neutral-500"><Inbox size={18} /> لا توجد طلبات {status === "NEW" ? "جديدة" : "هنا"}.</p>
      ) : (
        <ul className="space-y-3">
          {list.map((i) => {
            const age = daysSince(i.createdAt, now);
            const txNo = i.transactionId ? txs.get(i.transactionId) : null;
            return (
              <li key={i.id} className="card min-w-0 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{i.serviceName} <Badge className={INTAKE_STATUS[i.status].cls}>{INTAKE_STATUS[i.status].label}</Badge></p>
                    <p className="text-sm text-neutral-600">{i.client.name}{i.company && ` · ${i.company.name}`}</p>
                    <p className="text-[11px] text-neutral-500">
                      <bdi dir="ltr">{intakeNumber(i.number)}</bdi> · {formatDateTime(i.createdAt)}
                      {i.status === "NEW" && <span className={age >= 1 ? " text-rose-400" : ""}> · منذ {daysAr(age)}</span>}
                    </p>
                  </div>
                  {edit && i.status === "NEW" && (
                    <Link href={`/requests/all/new?intake=${i.id}`} className="btn-primary !px-3 !py-1 !text-xs"><ArrowLeftRight size={13} /> تحويل إلى معاملة</Link>
                  )}
                  {txNo && i.transactionId && <Link href={`/requests/all/${i.transactionId}`} className="text-sm text-gold-300 hover:underline"><bdi dir="ltr">{txNumber(txNo)}</bdi></Link>}
                </div>
                <p className="mt-2 whitespace-pre-line text-sm">{i.details}</p>
                <p className="mt-1 text-xs text-neutral-500">مقدّم الطلب: {i.contactName}{i.contactPhone && <> · <bdi dir="ltr">{i.contactPhone}</bdi></>}</p>
                {i.documents.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {i.documents.map((d) => <a key={d.id} href={`/api/files/${d.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full border border-white/20 px-2 py-0.5 text-xs hover:bg-white/10"><Paperclip size={12} /> {d.fileName}</a>)}
                  </div>
                )}
                {i.status !== "NEW" && <p className="mt-2 text-[11px] text-neutral-500">{i.status === "REJECTED" ? `اعتذار: ${i.note} — ` : ""}{i.handledByName} · {i.handledAt && formatDateTime(i.handledAt)}</p>}
                {edit && i.status === "NEW" && (
                  <details className="mt-2">
                    <summary className="cursor-pointer select-none text-xs text-rose-500">اعتذار عن الطلب</summary>
                    <ActionForm action={rejectIntake} submitLabel="تسجيل الاعتذار" tone="danger" className="mt-2">
                      <input type="hidden" name="id" value={i.id} />
                      <input name="note" required minLength={5} maxLength={500} placeholder="السبب كما سيظهر للعميل" className="input" />
                    </ActionForm>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
