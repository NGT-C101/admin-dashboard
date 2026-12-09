// صفحة عامة: «تابع معاملتك» — تعرض للعميل المرحلة والتعليقات الخارجية والتسليمات فقط (بدون تسجيل دخول)
import Image from "next/image";
import { CheckCircle2, CircleDot, PackageCheck, XCircle } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, txNumber } from "@/lib/format";
import { validTrackToken } from "@/lib/track";

export const metadata = { title: "تابع معاملتك", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function TrackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const tx = validTrackToken(token) ? await db.transaction.findUnique({
    where: { trackToken: token },
    select: {
      number: true, title: true, createdAt: true, dueDate: true,
      company: { select: { name: true } }, govEntity: { select: { name: true } },
      stage: { select: { id: true, name: true, kind: true, order: true, readyForDelivery: true } },
      events: { where: { external: true, note: { not: null } }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, note: true, createdAt: true } },
      deliveries: { orderBy: { deliveredAt: "desc" }, select: { id: true, deliveredAt: true, recipientName: true, items: true } },
    },
  }) : null;
  const stages = tx ? await db.stage.findMany({ where: { active: true, kind: "OPEN" }, orderBy: { order: "asc" }, select: { id: true, name: true, order: true } }) : [];
  const done = tx?.stage.kind === "DONE", cancelled = tx?.stage.kind === "CANCELLED";
  const idx = tx ? stages.findIndex((s) => s.id === tx.stage.id) : -1;
  const steps = [...stages.map((s) => s.name), "مكتملة"];
  const current = done ? steps.length - 1 : idx;
  const late = tx?.dueDate && !done && !cancelled && tx.dueDate < new Date();

  return (
    <main className="min-h-screen bg-[#eef2f1] px-3 py-6 text-ink sm:py-10">
      <div className="mx-auto w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 bg-[#1f4b49] px-5 py-4 text-[#e7cf95]">
          <div><b className="font-display text-lg">تابع معاملتك</b><p className="text-xs text-white/80">{BRAND.company}</p></div>
          <Image src={BRAND.logoOnDark} alt={BRAND.short} width={80} height={44} className="h-9 w-auto" />
        </div>
        {!tx ? (
          <p className="flex items-center gap-2 p-6 font-bold text-red-700"><XCircle size={22} /> الرابط غير صالح أو أُوقف. يسعدنا تواصلكم معنا مباشرة.</p>
        ) : (
          <div className="space-y-6 p-5 sm:p-6">
            <div>
              <p className="text-xs text-neutral-500"><bdi dir="ltr">{txNumber(tx.number)}</bdi> · {tx.company.name}</p>
              <h1 className="text-xl font-bold">{tx.title}</h1>
              <p className="mt-1 text-xs text-neutral-500">
                بدأت في {formatDate(tx.createdAt)}{tx.govEntity && ` · ${tx.govEntity.name}`}
                {tx.dueDate && !done && !cancelled && <> · الموعد المتوقع {formatDate(tx.dueDate)}</>}
              </p>
            </div>

            <div className={`rounded-2xl p-4 text-center ${cancelled ? "bg-rose-50 text-rose-800" : done ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
              <div className="text-xs">الحالة الحالية</div>
              <div className="text-lg font-bold">{cancelled ? "ملغاة" : done ? "مكتملة ✅" : tx.stage.readyForDelivery ? "جاهزة للتسليم" : tx.stage.name}</div>
              {late && <div className="mt-1 text-xs">نعمل على إنجازها في أقرب وقت، وسنوافيكم بالمستجدات.</div>}
            </div>

            {!cancelled && (
              <ol className="space-y-2">
                {steps.map((s, i) => {
                  const st = i < current ? "done" : i === current ? "now" : "next";
                  return (
                    <li key={s + i} className={`flex items-center gap-3 text-sm ${st === "next" ? "text-neutral-400" : ""}`}>
                      {st === "done" ? <CheckCircle2 size={20} className="shrink-0 text-emerald-600" /> : st === "now" ? <CircleDot size={20} className="shrink-0 text-amber-600" /> : <span className="size-5 shrink-0 rounded-full border-2 border-neutral-300" />}
                      <span className={st === "now" ? "font-bold" : ""}>{s}</span>
                    </li>
                  );
                })}
              </ol>
            )}

            {tx.deliveries.length > 0 && (
              <section className="space-y-2">
                <h2 className="font-semibold">التسليم</h2>
                {tx.deliveries.map((d) => (
                  <div key={d.id} className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
                    <PackageCheck size={18} className="mt-0.5 shrink-0" />
                    <div>سُلّمت المخرجات إلى {d.recipientName} في {formatDateTime(d.deliveredAt)}{d.items && <p className="mt-1 whitespace-pre-line text-xs">{d.items}</p>}</div>
                  </div>
                ))}
              </section>
            )}

            <section className="space-y-2">
              <h2 className="font-semibold">آخر المستجدات</h2>
              {tx.events.length === 0 ? <p className="text-sm text-neutral-500">لا توجد مستجدات بعد، وسنوافيكم بها هنا.</p> : (
                <ul className="space-y-2">
                  {tx.events.map((e) => (
                    <li key={e.id} className="rounded-xl border border-neutral-200 p-3 text-sm">
                      <div className="text-[11px] text-neutral-500">{formatDateTime(e.createdAt)}</div>
                      <p className="whitespace-pre-line">{e.note}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
        <p className="border-t border-neutral-100 px-5 py-3 text-center text-[11px] text-neutral-500">{BRAND.slogan} · هذه الصفحة خاصة بكم، يرجى عدم مشاركة رابطها</p>
      </div>
    </main>
  );
}
