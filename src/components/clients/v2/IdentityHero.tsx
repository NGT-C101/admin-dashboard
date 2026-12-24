// «الهوية الرقمية للعميل» بهوية قسم العملاء: بطاقة الهوية (الأرقام مخفية إلا آخر 4 خانات) + هيكل المنشأة + نسخ البيانات
import { BadgeCheck, Building2, FileText, Layers, MapPin, Network, Store, Waypoints } from "lucide-react";
import CopyText from "@/components/clients/CopyText";
import { db } from "@/lib/db";
import { CardHead, Glass, Ico, mask } from "./ui";

export default async function IdentityHero({ companyId }: { companyId: string }) {
  const co = await db.company.findUnique({
    where: { id: companyId },
    select: { name: true, crNumber: true, unifiedNumber: true, vatNumber: true, legalForm: true, activity: true, city: true, nationalAddress: true, branches: { select: { id: true, name: true, city: true }, orderBy: { createdAt: "asc" } } },
  });
  if (!co) return null;
  const copy = [
    `اسم المنشأة: ${co.name}`, co.crNumber && `السجل التجاري: ${co.crNumber}`, co.unifiedNumber && `الرقم الموحد: ${co.unifiedNumber}`,
    co.vatNumber && `الرقم الضريبي: ${co.vatNumber}`, co.legalForm && `نوع الكيان: ${co.legalForm}`, co.activity && `النشاط: ${co.activity}`,
    co.city && `المدينة: ${co.city}`, co.nationalAddress && `العنوان الوطني: ${co.nationalAddress}`,
  ].filter(Boolean).join("\n");
  const facts: [string, string | null, typeof Building2][] = [["نوع الكيان", co.legalForm, Building2], ["النشاط", co.activity, Layers], ["المدينة", co.city, MapPin]];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-4">
        <Glass className="p-5 sm:p-7">
          <span className="pointer-events-none absolute -top-10 start-1/3 h-40 w-[140%] -rotate-12 bg-gradient-to-l from-transparent via-[var(--id-gold)]/25 to-transparent" aria-hidden="true" />
          <p className="flex items-center justify-end gap-2 text-lg font-bold text-[var(--id-ink-2)]">الهوية الرقمية <BadgeCheck size={30} strokeWidth={1.6} className="cl-gold-ic" aria-hidden="true" /></p>
          <div className="mt-3 flex items-center gap-5">
            <Building2 size={84} strokeWidth={1.2} className="hidden shrink-0 text-[#c9a14d] sm:block" aria-hidden="true" />
            <span className="hidden h-20 w-px bg-[#c9a14d]/60 sm:block" aria-hidden="true" />
            <h3 className="font-display text-[clamp(1.4rem,1rem+1.6vw,2.2rem)] font-extrabold leading-snug">{co.name}</h3>
          </div>
          <div className="cl-tile mx-auto mt-6 grid max-w-3xl gap-3 p-3 sm:grid-cols-2">
            {[["السجل التجاري", co.crNumber, FileText], ["الرقم الموحد", co.unifiedNumber, Waypoints]].map(([l, v, I]) => (
              <div key={l as string} className="flex items-center gap-3 px-2 py-1">
                <Ico icon={I as typeof FileText} size={52} />
                <div><p className="text-sm font-bold text-[var(--id-ink-2)]">{l as string}</p><p dir="ltr" className="nx-num text-end text-xl font-extrabold">{mask(v as string | null)}</p></div>
              </div>
            ))}
          </div>
        </Glass>
        <div className="grid gap-4 sm:grid-cols-3">
          {facts.map(([l, v, I]) => (
            <Glass key={l} className="flex items-center gap-3 p-4">
              <Ico icon={I} size={54} />
              <div className="min-w-0"><p className="text-sm font-bold text-[var(--id-ink-2)]">{l}</p><p className="font-display text-[17px] font-extrabold leading-snug">{v || "—"}</p></div>
            </Glass>
          ))}
        </div>
      </div>

      <Glass className="flex flex-col p-5">
        <CardHead icon={Network} title="هيكل المنشأة" sub="التكوين التنظيمي للمنشأة وفروعها" />
        <div className="relative my-5 flex-1 space-y-3">
          <div className="cl-tile mx-auto flex w-fit items-center gap-3 bg-gradient-to-b from-[#fbf0d2] to-[#f0d998] px-5 py-3">
            <Building2 size={26} className="text-[var(--id-gold-ink)]" aria-hidden="true" /><b className="font-display text-lg">مقر رئيسي</b>
          </div>
          {co.branches.length > 0 && (
            <ul className="relative space-y-3 pe-10">
              <span className="absolute end-4 top-0 bottom-6 w-0.5 rounded bg-[var(--id-gold)]" aria-hidden="true" />
              {co.branches.slice(0, 6).map((b) => (
                <li key={b.id} className="relative">
                  <span className="absolute -end-6 top-1/2 h-0.5 w-6 bg-[var(--id-gold)]" aria-hidden="true" />
                  <div className="cl-tile flex items-center gap-3 px-4 py-2.5"><Store size={22} className="text-[var(--id-gold-ink)]" aria-hidden="true" /><b className="truncate">{b.name}</b>{b.city && <span className="cl-muted ms-auto text-xs">{b.city}</span>}</div>
                </li>
              ))}
              {co.branches.length > 6 && <li className="cl-muted text-center text-xs">+ {co.branches.length - 6} فروع أخرى</li>}
            </ul>
          )}
          {co.branches.length === 0 && <p className="cl-muted text-center text-xs">لا توجد فروع مسجّلة.</p>}
        </div>
        <CopyText text={copy} className="cl-btn-gold w-full py-3 text-base" />
      </Glass>
    </div>
  );
}
