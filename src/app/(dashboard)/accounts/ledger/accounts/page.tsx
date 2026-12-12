import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { TYPE_LABELS, balances, syncLedger } from "@/lib/ledger";
import { riyadhToday } from "@/lib/time";
import { createAccount, deleteAccount, updateAccount } from "../../ledger-actions";
import LedgerTabs, { amt } from "../tabs";

export const dynamic = "force-dynamic";

// شجرة الحسابات بأرصدتها حتى اليوم؛ المدير يضيف حسابات فرعية ويعدّل الأسماء
export default async function AccountsTreePage() {
  const user = await requireSection("accounts");
  const manage = can(user, "accounts", "MANAGE");
  await syncLedger();
  const b = await balances(null, riyadhToday());
  const counts = new Map((await db.journalLine.groupBy({ by: ["accountId"], _count: true })).map((r) => [r.accountId, r._count]));
  const groups = b.accounts.filter((a) => a.isGroup);

  return (
    <div className="space-y-6">
      <PageHeader title="شجرة الحسابات" crumbs={[{ label: "الحسابات" }, { label: "القيود", href: "/accounts/ledger" }, { label: "شجرة الحسابات" }]} />
      <LedgerTabs active="/accounts/ledger/accounts" />
      <p className="text-sm text-neutral-600">حسابات النظام (المعلَّمة «نظام») تُرحَّل عليها القيود الآلية، ويُنشأ تحت «المصروفات التشغيلية» حساب لكل فئة مصروفات تلقائياً. يمكن للمدير تغيير الأسماء وإضافة حسابات للقيود اليدوية (أصول ثابتة، قروض، جاري الشركاء…).</p>

      {manage && (
        <div className="card p-4">
          <Collapsible label="إضافة حساب">
            <ActionForm action={createAccount} submitLabel="إضافة">
              <div className="grid gap-3 sm:grid-cols-4">
                <label className="block text-sm"><span className="mb-1 block text-neutral-600">الرمز *</span><input name="code" required dir="ltr" className="input" placeholder="1610" /></label>
                <label className="block text-sm sm:col-span-2"><span className="mb-1 block text-neutral-600">الاسم *</span><input name="name" required className="input" placeholder="أجهزة ومعدات مكتبية" /></label>
                <label className="block text-sm"><span className="mb-1 block text-neutral-600">تحت الحساب</span>
                  <select name="parentId" className="input" defaultValue=""><option value="">— رئيسي —</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.code} — {g.name}</option>)}</select>
                </label>
                <label className="block text-sm"><span className="mb-1 block text-neutral-600">النوع (للحساب الرئيسي)</span>
                  <select name="type" className="input" defaultValue="ASSET">{Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isGroup" /> حساب تجميعي (له حسابات فرعية)</label>
              </div>
            </ActionForm>
          </Collapsible>
        </div>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[760px] text-sm">
          <thead><tr><th>الرمز</th><th>الحساب</th><th>النوع</th><th>الرصيد</th><th>الحركات</th>{manage && <th></th>}</tr></thead>
          <tbody>
            {b.accounts.map((a) => {
              const t = b.totals.get(a.id)!;
              const pad = { paddingInlineStart: `${(b.depth.get(a.id) ?? 0) * 18 + 8}px` };
              return (
                <tr key={a.id} className={`${a.isGroup ? "bg-neutral-50 font-semibold" : ""} ${a.active ? "" : "opacity-50"}`}>
                  <td className="font-mono">{a.code}</td>
                  <td style={pad}>
                    {a.isGroup ? a.name : <Link href={`/accounts/ledger/account/${a.id}`} className="link">{a.name}</Link>}
                    {a.key && <span className="ms-2 rounded bg-sky-50 px-1.5 text-xs font-normal text-sky-700">نظام</span>}
                    {!a.active && <span className="ms-2 text-xs text-neutral-500">موقوف</span>}
                  </td>
                  <td className="text-xs text-neutral-500">{TYPE_LABELS[a.type]}</td>
                  <td dir="ltr" className={t.closing < 0 ? "text-rose-700" : ""}>{amt(t.closing)}</td>
                  <td className="text-xs text-neutral-500">{counts.get(a.id) ?? ""}</td>
                  {manage && (
                    <td className="text-xs">
                      <details>
                        <summary className="cursor-pointer text-sky-700">تعديل</summary>
                        <ActionForm action={updateAccount} submitLabel="حفظ" resetOnSuccess={false} className="mt-2 space-y-2">
                          <input type="hidden" name="id" value={a.id} />
                          <input name="name" defaultValue={a.name} className="input" />
                          <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={a.active} /> فعّال</label>
                        </ActionForm>
                        {!a.key && !counts.get(a.id) && !b.accounts.some((x) => x.parentId === a.id) && (
                          <ConfirmForm action={deleteAccount} fields={{ id: a.id }} confirm={`حذف الحساب ${a.code}؟`} label="حذف الحساب" className="mt-2 text-rose-700 hover:underline" />
                        )}
                      </details>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
