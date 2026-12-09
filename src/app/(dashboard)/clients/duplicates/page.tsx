import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import ConfirmForm from "@/components/ui/ConfirmForm";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { CLIENT_STATUS_LABELS, CLIENT_STATUS_STYLES } from "@/lib/clients";
import { clientCode } from "@/lib/crm";
import { DUP_REASON_LABELS, findDuplicateClients } from "@/lib/duplicates";
import { formatDate } from "@/lib/format";
import { ignoreDuplicate, mergeClients } from "../merge-actions";

export const metadata = { title: "العملاء المكررون" };

export default async function DuplicatesPage() {
  await requireSection("clients", "MANAGE");
  const groups = await findDuplicateClients();
  return (
    <div className="space-y-6">
      <PageHeader title="العملاء المكررون" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "المكررون" }]} />
      <p className="text-sm text-navy-100">ملفات يُحتمل أنها لعميل واحد (نفس الجوال أو الهوية أو البريد أو الاسم). عند الدمج تنتقل كل الشركات والمعاملات والعقود والعروض والتواصل والمستندات والصفقات إلى الملف الأساسي، ويُستكمل منه ما كان فارغاً، ثم يُحذف الملف المكرر. لا يمكن التراجع عن الدمج.</p>
      {groups.length === 0 ? <div className="card p-8 text-center text-neutral-500">لا توجد ملفات مكررة ✅</div> : groups.map((g) => {
        const score = (m: (typeof g.members)[number]) => Object.values(m._count).reduce((a, b) => a + b, 0);
        const keep = [...g.members].sort((a, b) => score(b) - score(a))[0];
        return (
          <section key={g.key} className="card space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              {g.reasons.map((r) => <Badge key={r} className="bg-amber-50 text-amber-800 ring-amber-200">{DUP_REASON_LABELS[r]}</Badge>)}
              <ConfirmForm action={ignoreDuplicate} fields={{ key: g.key }} confirm="تأكيد أن هذه الملفات لعملاء مختلفين؟" label="ليسوا مكررين" className="ms-auto text-xs text-neutral-500 hover:underline" />
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {g.members.map((m) => (
                <div key={m.id} className={`rounded-xl border p-3 text-sm ${m.id === keep.id ? "border-emerald-400" : "border-neutral-200"}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/clients/directory/${m.id}`} className="link font-semibold">{m.name}</Link>
                    <span dir="ltr" className="text-[11px] text-neutral-400">{clientCode(m.number)}</span>
                    <Badge className={CLIENT_STATUS_STYLES[m.status]}>{CLIENT_STATUS_LABELS[m.status]}</Badge>
                    {m.archivedAt && <Badge className="bg-neutral-100 text-neutral-600 ring-neutral-200">مؤرشف</Badge>}
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                    <dt className="text-neutral-500">الجوال</dt><dd dir="ltr" className="text-right">{m.phone ?? "—"}</dd>
                    <dt className="text-neutral-500">الهوية</dt><dd dir="ltr" className="text-right">{m.nationalId ?? "—"}</dd>
                    <dt className="text-neutral-500">البريد</dt><dd dir="ltr" className="truncate text-right">{m.email ?? "—"}</dd>
                    <dt className="text-neutral-500">الشركات</dt><dd>{m.companies.map((c) => c.name).join("، ") || "—"}</dd>
                    <dt className="text-neutral-500">المسؤول</dt><dd>{m.accountManager?.name ?? "—"}</dd>
                    <dt className="text-neutral-500">السجلات</dt><dd>{m._count.contracts} عقد · {m._count.quotes} عرض · {m._count.interactions} تواصل · {m._count.deals} صفقة</dd>
                    <dt className="text-neutral-500">التسجيل</dt><dd>{formatDate(m.createdAt)}</dd>
                  </dl>
                </div>
              ))}
            </div>
            <ActionForm action={mergeClients} submitLabel="دمج الملفين" confirm="سيتم نقل كل سجلات الملف المكرر ثم حذفه نهائياً. متابعة؟">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm"><span className="text-neutral-600">الملف الأساسي (يبقى)</span>
                  <select name="keepId" defaultValue={keep.id} className="input">{g.members.map((m) => <option key={m.id} value={m.id}>{m.name} — {clientCode(m.number)}</option>)}</select>
                </label>
                <label className="space-y-1 text-sm"><span className="text-neutral-600">الملف المكرر (يُدمج ويُحذف)</span>
                  <select name="dropId" defaultValue={g.members.find((m) => m.id !== keep.id)!.id} className="input">{g.members.map((m) => <option key={m.id} value={m.id}>{m.name} — {clientCode(m.number)}</option>)}</select>
                </label>
              </div>
            </ActionForm>
          </section>
        );
      })}
    </div>
  );
}
