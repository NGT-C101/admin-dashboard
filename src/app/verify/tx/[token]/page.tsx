import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { BadgeCheck, CircleX, LogIn, MessageSquare } from "lucide-react";
import { can, getCurrentUser } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { formatDateFull, formatDateTime, txNumber } from "@/lib/format";
import { canSeeTx } from "@/lib/transactions";

export const metadata: Metadata = { title: "التحقق من ملف معاملة", robots: { index: false, follow: false } };

// صفحة عامة (دون تسجيل دخول) يفتحها رمز QR على غلاف الملف الورقي: تثبت صحة الملف وتعرض بياناته الأساسية فقط
export default async function VerifyTxPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = /^[a-f0-9]{32}$/.test(token);
  const [t, p] = await Promise.all([
    valid ? db.transaction.findUnique({
      where: { verifyToken: token },
      select: {
        id: true, number: true, title: true, confidential: true, createdAt: true, assigneeId: true,
        participants: { select: { userId: true } },
        events: {
          where: { note: { not: null } }, orderBy: { createdAt: "desc" }, take: 100,
          select: { id: true, note: true, external: true, byClient: true, createdAt: true, user: { select: { name: true } }, stage: { select: { name: true } } },
        },
        stage: { select: { name: true, kind: true } },
        company: { select: { name: true } }, serviceType: { select: { name: true } }, govEntity: { select: { name: true } },
      },
    }) : null,
    getCompanyProfile(),
  ]);
  // التعليقات: الموظف المسجّل المخوّل يرى كل التعليقات، وغيره يرى التعليقات الموجّهة للعميل فقط (ولا شيء في المعاملة السرية)
  const user = t ? await getCurrentUser() : null;
  const staff = !!(t && user && can(user, "requests") && canSeeTx(user, t));
  const comments = !t ? [] : staff ? t.events : t.confidential ? [] : t.events.filter((e) => e.external || e.byClient);
  const issuer = p.legalName || BRAND.company;
  const cancelled = t?.stage.kind === "CANCELLED";
  const status = !t ? "" : t.stage.kind === "DONE" ? "مكتملة ومسلّمة" : cancelled ? "ملغاة" : `جارية — ${t.stage.name}`;
  // المعاملة السرية: لا يُعرض إلا رقمها وحالتها
  const rows: [string, React.ReactNode][] = !t ? [] : [
    ["رقم الملف", <bdi key="n" dir="ltr">{txNumber(t.number)}</bdi>],
    ...(t.confidential ? [] : ([
      ["الموضوع", t.title],
      ["العميل", t.company.name],
      ["الخدمة", t.serviceType?.name],
      ["الجهة", t.govEntity?.name],
    ] as [string, React.ReactNode][])),
    ["الحالة", status],
    ["تاريخ الفتح", formatDateFull(t.createdAt)],
    ["الجهة المسؤولة", issuer],
  ];

  return (
    <main className="min-h-screen bg-navy-950 px-4 py-10 text-neutral-900">
      <div className="mx-auto max-w-lg space-y-6">
        <div className="flex justify-center"><Image src={BRAND.logoOnDark} alt={BRAND.short} width={160} height={89} className="h-auto w-32" /></div>
        <div className="space-y-5 rounded-2xl bg-white p-6 shadow-lg">
          {t && !cancelled ? (
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-4 text-emerald-800">
              <BadgeCheck size={32} className="shrink-0" />
              <div><p className="text-lg font-bold">ملف معاملة صحيح ومسجّل</p><p className="text-sm">لدى {issuer}</p></div>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-xl bg-rose-50 p-4 text-rose-800">
              <CircleX size={32} className="shrink-0" />
              <div>
                <p className="text-lg font-bold">{cancelled ? "هذه المعاملة ملغاة" : "لم يُعثر على ملف معاملة بهذا الرمز"}</p>
                <p className="text-sm">{cancelled ? `أُلغيت لدى ${issuer} ولا يُعتد بالملف.` : "يرجى التأكد من مسح الرمز الصحيح أو التواصل مع الجهة المسؤولة."}</p>
              </div>
            </div>
          )}
          {t && (
            <dl className="grid gap-3 text-sm">
              {rows.filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-neutral-100 pb-2">
                  <dt className="shrink-0 text-neutral-500">{k}</dt><dd className="text-left font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {t && comments.length > 0 && (
            <section>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-navy-900">
                <MessageSquare size={16} /> {staff ? "تعليقات المعاملة" : "تحديثات المعاملة"} <span className="text-xs font-normal text-neutral-500">({comments.length})</span>
              </h2>
              <ol className="max-h-[28rem] space-y-2 overflow-y-auto text-sm">
                {comments.map((e) => (
                  <li key={e.id} className={`rounded-xl p-3 ${e.external || e.byClient ? "bg-emerald-50/70" : "bg-neutral-50"}`}>
                    <p className="text-xs text-neutral-500">
                      <b className="text-neutral-700">{e.byClient ? "العميل" : staff ? e.user.name : "فريق العمل"}</b> · {formatDateTime(e.createdAt)}
                      {e.stage && <> · «{e.stage.name}»</>}
                      {staff && !e.external && !e.byClient && <span className="ms-1 rounded bg-neutral-200 px-1.5 text-[10px] text-neutral-700">داخلي</span>}
                    </p>
                    <p className="mt-1 whitespace-pre-line break-words">{e.note}</p>
                  </li>
                ))}
              </ol>
              {!staff && <p className="mt-2 text-[11px] text-neutral-500">تظهر هنا التحديثات الموجّهة للعميل فقط. سجّل الدخول لعرض كل التعليقات.</p>}
            </section>
          )}
          {t && (
            <Link href={`/requests/all/${t.id}`} className="flex items-center justify-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800">
              <LogIn size={16} /> فتح المعاملة على المنصة (للموظفين)
            </Link>
          )}
          <p className="text-xs leading-relaxed text-neutral-500">
            تعرض هذه الصفحة البيانات الأساسية فقط للتحقق من صحة الملف. للاستفسار يرجى التواصل مع {issuer}{p.phone ? ` على ${p.phone}` : ""}.
          </p>
        </div>
      </div>
    </main>
  );
}
