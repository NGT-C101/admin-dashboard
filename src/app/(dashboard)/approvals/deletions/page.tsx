// طلبات الحذف بموافقة شخصين: ما ينتظر قرارك، وطلباتك، والسجل
import Link from "next/link";
import { ShieldCheck, Trash2 } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DEL_KIND_LABELS, canApprovePerm, type DelKind } from "@/lib/deletion";
import { formatDateTime } from "@/lib/format";
import { approveDeletion, cancelDeletion, rejectDeletion } from "../deletion-actions";

export const metadata = { title: "طلبات الحذف" };
export const dynamic = "force-dynamic";

export default async function DeletionsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser();
  const tab = (await searchParams).tab === "done" ? "done" : "open";
  const pending = await db.deletionRequest.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 200 });
  const forMe = pending.filter((r) => r.requestedById !== user.id && canApprovePerm(user, r.perm));
  const mine = pending.filter((r) => r.requestedById === user.id);
  const done = tab === "done" ? (await db.deletionRequest.findMany({ where: { status: { not: "PENDING" } }, orderBy: { decidedAt: "desc" }, take: 100 })).filter((r) => r.requestedById === user.id || canApprovePerm(user, r.perm)) : [];
  const chip = (on: boolean) => `rounded-full px-3 py-1 ${on ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`;

  return (
    <div className="space-y-6">
      <PageHeader title="طلبات الحذف" subtitle="الحذف المهم (مستندات، مصروفات، قيود يدوية) يحتاج موافقة شخص ثانٍ — لا أحد يعتمد طلبه بنفسه"
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "بانتظار قراري", href: "/approvals" }, { label: "طلبات الحذف" }]} />
      <div className="flex gap-1 text-xs">
        <Link href="/approvals/deletions" prefetch={false} className={chip(tab === "open")}>المفتوحة ({forMe.length + mine.length})</Link>
        <Link href="/approvals/deletions?tab=done" prefetch={false} className={chip(tab === "done")}>السجل</Link>
      </div>

      {tab === "open" && <>
        <section className="card overflow-hidden" aria-label="بانتظار موافقتك">
          <h2 className="flex items-center gap-2 px-5 pt-4 font-bold text-navy-900"><ShieldCheck size={18} aria-hidden="true" /> بانتظار موافقتك</h2>
          {forMe.length === 0 ? <p className="p-6 text-center text-sm text-neutral-500">لا توجد طلبات حذف تنتظر موافقتك.</p> : (
            <ul className="divide-y divide-neutral-100 px-2 py-2">
              {forMe.map((r) => (
                <li key={r.id} className="del-row">
                  <span className="del-ic" aria-hidden="true"><Trash2 size={16} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold"><span className="del-kind">{DEL_KIND_LABELS[r.kind as DelKind]}</span> <Link href={r.href} prefetch={false} className="link" dir="auto">{r.label}</Link></p>
                    <p className="text-xs text-neutral-500">طلبه {r.requestedBy} · {formatDateTime(r.createdAt)}</p>
                  </div>
                  <div className="flex gap-2">
                    <ActionForm action={approveDeletion} submitLabel="موافقة وحذف" tone="danger" confirm={`حذف «${r.label}» نهائياً؟`}><input type="hidden" name="id" value={r.id} /></ActionForm>
                    <ActionForm action={rejectDeletion} submitLabel="رفض — إبقاء السجل" tone="success"><input type="hidden" name="id" value={r.id} /></ActionForm>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {mine.length > 0 && (
          <section className="card overflow-hidden" aria-label="طلباتي">
            <h2 className="px-5 pt-4 font-bold text-navy-900">طلباتي بانتظار موافقة زميل</h2>
            <ul className="divide-y divide-neutral-100 px-2 py-2">
              {mine.map((r) => (
                <li key={r.id} className="del-row">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold"><span className="del-kind">{DEL_KIND_LABELS[r.kind as DelKind]}</span> <span dir="auto">{r.label}</span></p>
                    <p className="text-xs text-neutral-500">منذ {formatDateTime(r.createdAt)}</p>
                  </div>
                  <form action={cancelDeletion}><input type="hidden" name="id" value={r.id} /><button className="btn-secondary !py-1 text-xs">سحب الطلب</button></form>
                </li>
              ))}
            </ul>
          </section>
        )}
      </>}

      {tab === "done" && (
        <section className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className="text-right">النوع</th><th className="text-right">السجل</th><th>طلبه</th><th>القرار</th><th>بواسطة</th><th>التاريخ</th></tr></thead>
            <tbody>
              {done.map((r) => (
                <tr key={r.id}>
                  <td>{DEL_KIND_LABELS[r.kind as DelKind]}</td><td dir="auto">{r.label}</td><td>{r.requestedBy}</td>
                  <td><span className={r.status === "APPROVED" ? "text-rose-700 font-semibold" : "text-emerald-700 font-semibold"}>{r.status === "APPROVED" ? "حُذف" : "رُفض / لم يُحذف"}</span></td>
                  <td>{r.decidedBy ?? "—"}</td><td>{r.decidedAt ? formatDateTime(r.decidedAt) : "—"}</td>
                </tr>
              ))}
              {done.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-neutral-500">لا يوجد سجل بعد.</td></tr>}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
