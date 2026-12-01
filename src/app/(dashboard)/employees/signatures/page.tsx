// سجل التوقيعات الإلكترونية: كل إقرار وقّعه موظف مع نصه وبصمته وجهازه (للموارد البشرية — إدارة كاملة)
import Link from "next/link";
import type { Prisma, SignatureKind } from "@prisma/client";
import { PenLine, ShieldCheck, Users } from "lucide-react";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { SIGNATURE_KIND_LABELS, sigNumber } from "@/lib/signature";

export const metadata = { title: "سجل التوقيعات" };
type SP = { kind?: string; q?: string };

export default async function SignaturesPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSection("employees", "MANAGE");
  const sp = await searchParams;
  const kind = (Object.keys(SIGNATURE_KIND_LABELS) as SignatureKind[]).find((k) => k === sp.kind);
  const q = sp.q?.trim();
  const num = Number(q?.replace(/\D/g, "") || 0);
  const where: Prisma.SignatureWhereInput = {
    ...(kind ? { kind } : {}),
    ...(q ? { OR: [{ signerName: { contains: q, mode: "insensitive" } }, { title: { contains: q, mode: "insensitive" } }, ...(num ? [{ number: num }] : [])] } : {}),
  };
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const [rows, total, month, withSig, activeUsers] = await Promise.all([
    db.signature.findMany({ where, orderBy: { createdAt: "desc" }, take: 300 }),
    db.signature.count(),
    db.signature.count({ where: { createdAt: { gte: monthStart } } }),
    db.user.count({ where: { active: true, signatureKey: { not: null } } }),
    db.user.count({ where: { active: true } }),
  ]);
  const chip = (k: string | undefined, l: string) => (
    <Link key={l} href={`/employees/signatures${k ? `?kind=${k}` : ""}`} className={`rounded-full px-3 py-1.5 text-sm border ${kind === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{l}</Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="سجل التوقيعات" crumbs={[{ label: "الموظفين", href: "/employees/profiles" }, { label: "سجل التوقيعات" }]} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label="كل التوقيعات" value={total} icon={PenLine} tone="text-sky-300" />
        <Kpi label="توقيعات هذا الشهر" value={month} icon={ShieldCheck} tone="text-emerald-300" />
        <Kpi label="مستخدمون رسموا توقيعهم" value={`${withSig} / ${activeUsers}`} icon={Users} tone="text-gold-300" hint="من الحسابات النشطة" />
      </div>
      <div className="flex flex-wrap gap-2">
        {chip(undefined, "الكل")}
        {(Object.keys(SIGNATURE_KIND_LABELS) as SignatureKind[]).map((k) => chip(k, SIGNATURE_KIND_LABELS[k]))}
      </div>
      <SearchBox placeholder="اسم الموقّع أو الموضوع أو رقم السجل" defaultValue={q}>{kind && <input type="hidden" name="kind" value={kind} />}</SearchBox>
      <div className="card p-0">
        {rows.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد توقيعات</p> : (
          <ul className="divide-y divide-neutral-100">
            {rows.map((s) => (
              <li key={s.id}>
                <details className="p-4">
                  <summary className="flex cursor-pointer flex-wrap items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/signature/${s.id}`} alt="" className="h-10 w-24 rounded border border-neutral-200 bg-white object-contain" />
                    <span className="min-w-48 flex-1">
                      <span className="block font-semibold text-navy-900">{s.signerName} <span className="text-xs font-normal text-neutral-500">— {SIGNATURE_KIND_LABELS[s.kind]}</span></span>
                      <span className="block text-sm text-neutral-700">{s.title}</span>
                    </span>
                    <span className="text-left text-xs text-neutral-500"><span dir="ltr" className="block font-semibold">{sigNumber(s.number)}</span>{formatDateTime(s.createdAt)}</span>
                  </summary>
                  <div className="mt-3 space-y-2 text-sm">
                    <p className="whitespace-pre-line rounded-xl bg-neutral-50 p-3">{s.statement}</p>
                    <p className="text-xs text-neutral-500">بصمة النص: <span dir="ltr" className="font-mono break-all">{s.textHash}</span></p>
                    <p className="text-xs text-neutral-500">الجهاز: <span dir="ltr">{s.ip ?? "—"}</span> · {s.userAgent ?? "—"}</p>
                    <Link href={`/verify/sig/${s.token}`} target="_blank" className="link text-xs">صفحة التحقق العامة</Link>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
