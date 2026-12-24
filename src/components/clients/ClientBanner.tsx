// رأس ملف العميل (ثابت فوق كل التبويبات): الشعار، الاسم، الرقم، الحالة، أفق الرياض، والإجراءات السريعة
import Link from "next/link";
import { Building2, ArrowLeft, FileBarChart, FileSignature, FileText, MessageCircle, Phone, Receipt } from "lucide-react";
import type { Client } from "@prisma/client";
import ImageUploader from "@/components/ImageUploader";
import { removeClientLogo, uploadClientLogo } from "@/app/(dashboard)/clients/logo-actions";
import ArchiveClientButton from "./ArchiveClientButton";
import { type CurrentUser, can } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { CLIENT_STATUS_LABELS, whatsappLink } from "@/lib/clients";
import { clientCode, logoUrl } from "@/lib/crm";

const STATUS_TONE = { ACTIVE: "border-emerald-400/50 bg-emerald-500/15 text-emerald-300", LEAD: "border-amber-400/50 bg-amber-500/15 text-amber-200", INACTIVE: "border-white/25 bg-white/10 text-white/70" } as const;

import { TIER_LABELS } from "@/lib/client-sla";

export default function ClientBanner({ client, user, manager }: { client: Client; user: CurrentUser; manager?: string | null }) {
  const base = `/clients/directory/${client.id}`;
  const logo = logoUrl("client", client);
  const wa = whatsappLink(client.phone);
  const canEdit = can(user, "clients", "EDIT");
  return (
    <header className="nx relative overflow-hidden rounded-[22px] border border-[var(--id-gold)]/30 bg-[var(--id-navy-900)] text-[#eef2f1] shadow-[0_14px_40px_rgba(0,0,0,0.35)]">
      {/* أفق الرياض على اليسار يذوب في الخلفية */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={BRAND.skyline} alt="" aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 h-full w-full object-cover object-left-bottom opacity-90 sm:w-[58%] [mask-image:linear-gradient(to_left,transparent,black_45%)]" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[var(--id-navy-900)] via-[var(--id-navy-900)]/85 to-[var(--id-navy-900)]/10" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-l from-transparent via-[var(--id-gold-hi)] to-transparent" />

      <div className="relative flex flex-wrap items-center gap-4 p-4 sm:p-5">
        <div className="flex flex-col items-center gap-1.5">
          <div className="grid size-20 place-items-center overflow-hidden rounded-2xl border border-[var(--id-gold-hi)]/70 bg-gradient-to-b from-[#1a2747] to-[#0c1630] shadow-[0_0_0_4px_rgba(201,164,92,0.08)] sm:size-24">
            {logo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={logo} alt={client.name} className="size-full bg-white object-contain p-2" />
              : <Building2 size={44} strokeWidth={1.5} className="text-[var(--id-gold-hi)]" aria-label={client.name} />}
          </div>
          {canEdit && (
            <div className="flex gap-1">
              <ImageUploader action={uploadClientLogo} id={client.id} has={!!logo} mode="contain" labels={["إضافة الشعار", "تغيير الشعار"]} />
              {logo && <form action={removeClientLogo}><input type="hidden" name="id" value={client.id} /><button className="rounded-lg bg-white/90 px-2 py-1 text-xs text-rose-600 shadow hover:bg-white">حذف</button></form>}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <span className="text-[13px] text-[#c9b48a]">ملف العميل</span>
          <h1 className="!text-white text-[clamp(20px,3vw,30px)] font-bold leading-tight" style={{ fontFamily: "var(--font-display)" }}>{client.name}</h1>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#c8d3dc]">
            <span>رقم العميل: <b dir="ltr" className="nx-num text-white">{clientCode(client.number)}</b></span>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE[client.status]}`}>{CLIENT_STATUS_LABELS[client.status]}</span>
            {client.archivedAt && <span className="rounded-full border border-rose-300/60 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-200" title="العميل مخفي من قائمة العملاء">مؤرشف</span>}
            {client.vip && <span className="rounded-full border border-[var(--id-gold-hi)]/60 px-2.5 py-0.5 text-xs text-[var(--id-gold-hi)]">عميل مميز</span>}
            {client.tier !== "STANDARD" && <span className="rounded-full border border-[var(--id-gold-hi)]/60 bg-[var(--id-gold-hi)]/10 px-2.5 py-0.5 text-xs font-semibold text-[var(--id-gold-hi)]" title="مستوى الخدمة">مستوى {TIER_LABELS[client.tier]}</span>}
            {manager && <span>مدير الحساب: <span className="text-[var(--id-gold-hi)]">{manager}</span></span>}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {can(user, "requests", "EDIT") && <Link href={`/requests/all/new?clientId=${client.id}`} className="nx-pill-gold !py-2 !text-[13px]">معاملة جديدة <ArrowLeft size={15} /></Link>}
            {can(user, "requests", "EDIT") && <Link href={`/requests/quotes/new?clientId=${client.id}`} className="nx-hero-btn" aria-label="عرض سعر جديد" title="عرض سعر جديد"><FileText size={17} /></Link>}
            {canEdit && <Link href={`/clients/contracts/new?clientId=${client.id}`} className="nx-hero-btn" aria-label="عقد جديد" title="عقد جديد"><FileSignature size={17} /></Link>}
            <Link href={`${base}/report`} className="nx-hero-btn" aria-label="التقرير الشهري" title="التقرير الشهري"><FileBarChart size={17} /></Link>
            {can(user, "accounts") && <Link href={`/accounts/statements/${client.id}`} className="nx-hero-btn" aria-label="كشف الحساب" title="كشف الحساب"><Receipt size={17} /></Link>}
            {client.phone && <a href={`tel:${client.phone}`} className="nx-hero-btn" aria-label="اتصال" title={client.phone}><Phone size={17} /></a>}
            {wa && <a href={wa} target="_blank" rel="noopener" className="nx-hero-btn" aria-label="واتساب" title="واتساب"><MessageCircle size={17} /></a>}
            {can(user, "clients", "MANAGE") && (
              <ArchiveClientButton id={client.id} archived={!!client.archivedAt} name={client.name} />
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
