import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { REPLY_CATEGORY } from "@/lib/tx-finance";
import { TX_REPLY_VARS } from "@/lib/tx-labels";
import { deleteReply, saveReply } from "../finance-actions";

export const metadata = { title: "الردود الجاهزة" };

function ReplyFields({ r }: { r?: { id: string; title: string; body: string } }) {
  return (
    <div className="space-y-3">
      {r && <input type="hidden" name="id" value={r.id} />}
      <input name="title" required maxLength={80} defaultValue={r?.title} placeholder="اسم الرد — مثال: طلب مستند ناقص" className="input" aria-label="اسم الرد" />
      <textarea name="body" required rows={4} maxLength={2000} defaultValue={r?.body} className="input text-sm" aria-label="نص الرد"
        placeholder={"مثال: نفيدكم بأن معاملة {{عنوان_المعاملة}} وصلت إلى مرحلة {{المرحلة}}، ويمكنكم متابعتها عبر {{رابط_المتابعة}}"} />
    </div>
  );
}

export default async function RepliesPage() {
  const user = await requireSection("requests");
  const edit = can(user, "requests", "EDIT");
  const replies = await db.messageTemplate.findMany({
    where: { category: REPLY_CATEGORY }, orderBy: [{ usedCount: "desc" }, { title: "asc" }], include: { createdBy: { select: { name: true } } },
  });
  return (
    <div className="space-y-6">
      <PageHeader title="الردود الجاهزة" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "الردود الجاهزة" }]} />
      <div className="card p-4 text-sm">
        <p>تظهر الردود في نموذج التعليق بصفحة المعاملة: اختيار الرد يملأ النص ويجعله تعليقاً خارجياً للعميل يمكن إرساله على واتساب.</p>
        <p className="mt-2 text-xs text-neutral-500">المتغيرات المتاحة: {TX_REPLY_VARS.map((v) => <code key={v.key} className="mx-0.5 rounded bg-neutral-100 px-1" title={v.hint}>{`{{${v.key}}}`}</code>)}</p>
        <p className="mt-2 text-xs text-neutral-500">ولإبلاغ العميل تلقائياً عند دخول مرحلة معيّنة، اكتب «رسالة العميل» للمرحلة من الإعدادات ← القوائم.</p>
      </div>
      {edit && <Collapsible label="إضافة رد جاهز"><ActionForm action={saveReply} submitLabel="إضافة"><ReplyFields /></ActionForm></Collapsible>}
      {replies.length === 0 ? <p className="card p-6 text-sm text-neutral-500">لا توجد ردود جاهزة بعد.</p> : (
        <ul className="space-y-3">
          {replies.map((r) => (
            <li key={r.id} className="card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b>{r.title}</b>
                <span className="text-xs text-neutral-500">استُخدم {r.usedCount} مرة — {r.createdBy.name}</span>
              </div>
              <p className="mt-1 whitespace-pre-line text-sm text-neutral-700">{r.body}</p>
              {edit && (
                <div className="mt-2 flex flex-wrap items-start gap-3">
                  <details className="min-w-0 flex-1">
                    <summary className="cursor-pointer select-none text-sm text-brand-700">تعديل</summary>
                    <ActionForm action={saveReply} submitLabel="حفظ" resetOnSuccess={false} className="mt-2"><ReplyFields r={r} /></ActionForm>
                  </details>
                  {(r.createdById === user.id || can(user, "requests", "MANAGE")) && (
                    <form action={deleteReply}><input type="hidden" name="id" value={r.id} /><button className="text-sm text-rose-600 hover:underline">حذف</button></form>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
