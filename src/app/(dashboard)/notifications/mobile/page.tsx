import type { NotificationKind } from "@prisma/client";
import { Lock, MoonStar, Smartphone } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import PushControl from "@/components/PushControl";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { KIND_LABELS } from "@/lib/notifications";
import { removePushDevice, savePushPrefs } from "../push-actions";

export const metadata = { title: "إشعارات الجوال" };

export default async function MobileNotificationsPage() {
  const user = await requireUser();
  const [me, devices] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: user.id }, select: { pushMuted: true, pushQuiet: true } }),
    db.pushSubscription.findMany({
      where: { userId: user.id, OR: [{ sessionId: null }, { session: { revokedAt: null } }] },
      orderBy: { createdAt: "desc" },
      select: { id: true, device: true, createdAt: true, lastSentAt: true },
    }),
  ]);
  const kinds = Object.keys(KIND_LABELS) as NotificationKind[];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="إشعارات الجوال"
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "الإشعارات", href: "/notifications" }, { label: "إشعارات الجوال" }]}
      />

      <section className="card p-5 space-y-4" aria-labelledby="dev-now">
        <h2 id="dev-now" className="font-semibold">هذا الجهاز</h2>
        <PushControl />
      </section>

      <section className="card p-5 space-y-4" aria-labelledby="prefs-h">
        <h2 id="prefs-h" className="font-semibold">ما الذي يصلك على الجوال</h2>
        <ActionForm action={savePushPrefs} submitLabel="حفظ التفضيلات" resetOnSuccess={false} className="space-y-4">
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="sr-only">أنواع الإشعارات</legend>
            {kinds.map((k) => (
              <label key={k} className="flex items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2.5 text-sm">
                <input type="checkbox" name="kind" value={k} defaultChecked={k === "SECURITY" || !me.pushMuted.includes(k)} disabled={k === "SECURITY"} className="h-4 w-4 accent-amber-600" />
                <span className="flex-1">{KIND_LABELS[k]}</span>
                {k === "SECURITY" && <span className="text-xs text-neutral-500">دائماً</span>}
              </label>
            ))}
          </fieldset>
          <label className="flex items-start gap-2 rounded-lg border border-neutral-200 px-3 py-2.5 text-sm">
            <input type="checkbox" name="quiet" defaultChecked={me.pushQuiet} className="mt-1 h-4 w-4 accent-amber-600" />
            <span>
              <span className="flex items-center gap-1.5 font-medium"><MoonStar size={15} aria-hidden="true" /> عدم الإزعاج ليلاً</span>
              <span className="block text-neutral-500">لا تصل إشعارات الجوال من 10 مساءً إلى 7 صباحاً (عدا تنبيهات أمان الحساب). تبقى كلها في جرس المنصة.</span>
            </span>
          </label>
        </ActionForm>
      </section>

      <section className="card p-5 space-y-3" aria-labelledby="devs-h">
        <h2 id="devs-h" className="font-semibold">الأجهزة المفعّل عليها الإشعارات</h2>
        {devices.length === 0 ? <p className="text-sm text-neutral-500">لا يوجد جهاز مفعّل بعد.</p> : (
          <ul className="divide-y divide-neutral-100">
            {devices.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3 text-sm">
                  <Smartphone size={20} className="shrink-0 text-navy-700" aria-hidden="true" />
                  <div>
                    <div className="font-medium">{d.device || "جهاز"}</div>
                    <div className="text-xs text-neutral-500">فُعّل {formatDateTime(d.createdAt)}{d.lastSentAt && <> — آخر إشعار {formatDateTime(d.lastSentAt)}</>}</div>
                  </div>
                </div>
                <ActionForm action={removePushDevice} submitLabel="إيقاف" tone="danger">
                  <input type="hidden" name="id" value={d.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="flex items-start gap-2 text-sm text-neutral-600">
        <Lock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        حرصاً على الخصوصية، يظهر على الجوال نوع الإشعار فقط (مثل «لديك تحديث جديد في المعاملات») دون اسم عميل أو مبلغ، وتُعرض التفاصيل داخل المنصة بعد الدخول. عند تسجيل الخروج من جهاز تتوقف إشعاراته تلقائياً.
      </p>
    </div>
  );
}
