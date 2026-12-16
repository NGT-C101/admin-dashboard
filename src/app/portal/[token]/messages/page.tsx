// بوابة العميل: مراسلة فريقنا وردودنا
import { Phone } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { portalSendMessage } from "@/app/portal/actions";
import { portalClient } from "@/lib/client-portal";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "تواصل معنا" };

export default async function PortalMessages({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const [msgs, profile] = await Promise.all([
    db.clientMessage.findMany({ where: { clientId: client.id }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, byClient: true, body: true, contactName: true, createdAt: true, user: { select: { name: true } } } }),
    getCompanyProfile(),
  ]);
  // فتح الصفحة = قراءة ردود فريقنا
  await db.clientMessage.updateMany({ where: { clientId: client.id, byClient: false, readAt: null }, data: { readAt: new Date() } });
  const thread = [...msgs].reverse();

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <div>
        <h1 className="text-xl font-bold">تواصل معنا</h1>
        <p className="mt-1 text-sm text-neutral-600">
          أرسلوا استفساركم أو طلبكم وسيرد عليكم {client.accountManager ? <>مسؤول حسابكم <b>{client.accountManager.name}</b></> : "فريقنا"} هنا.
        </p>
        {profile.phone && <p className="mt-1 flex items-center gap-1 text-sm text-neutral-600"><Phone size={14} aria-hidden="true" /> للأمور العاجلة: <span dir="ltr">{profile.phone}</span></p>}
      </div>

      {thread.length > 0 && (
        <ol className="space-y-3" aria-label="الرسائل">
          {thread.map((m) => (
            <li key={m.id} className={`max-w-[85%] rounded-2xl p-3 text-sm ${m.byClient ? "ms-auto bg-[#0d1a3d] text-white" : "me-auto bg-neutral-100"}`}>
              <div className={`mb-1 text-[11px] ${m.byClient ? "text-white/75" : "text-neutral-500"}`}>
                {m.byClient ? (m.contactName ?? "أنتم") : (m.user?.name ?? "فريقنا")} · {formatDateTime(m.createdAt)}
              </div>
              <p className="whitespace-pre-line">{m.body}</p>
            </li>
          ))}
        </ol>
      )}

      <section className="rounded-2xl border border-[#0d1a3d]/20 p-4" aria-labelledby="msg-h">
        <h2 id="msg-h" className="mb-3 font-bold">رسالة جديدة</h2>
        <ActionForm action={portalSendMessage} submitLabel="إرسال" className="space-y-3">
          <input type="hidden" name="portal" value={token} />
          <label className="block text-sm"><span className="mb-1 block">اسم المرسل *</span><input name="contactName" required minLength={3} maxLength={100} className="input" /></label>
          <label className="block text-sm"><span className="mb-1 block">الرسالة *</span><textarea name="body" required minLength={5} maxLength={2000} rows={4} className="input" /></label>
          <p className="text-[11px] text-neutral-500">لا ترسلوا كلمات مرور أو بيانات دخول عبر الرسائل.</p>
        </ActionForm>
      </section>
    </div>
  );
}
