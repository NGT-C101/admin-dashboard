// العهد النقدية: صناديق النثرية لدى الموظفين، أرصدتها، والمصروفات بانتظار الاعتماد
import Link from "next/link";
import { PiggyBank, Receipt, Wallet } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import { Field, FieldGrid } from "@/components/ui/Field";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { CashBar, SpendRow } from "@/components/petty/PettyParts";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { lockedThrough } from "@/lib/period-lock";
import { fundBalances, fundSums, sar } from "@/lib/petty";
import { saveFund } from "../petty-actions";

export const metadata = { title: "العهد النقدية" };

export default async function PettyCashPage() {
  const user = await requireSection("accounts");
  const manage = can(user, "accounts", "MANAGE");
  const edit = can(user, "accounts", "EDIT");
  const [funds, users, lock] = await Promise.all([
    db.pettyFund.findMany({ orderBy: [{ active: "desc" }, { createdAt: "asc" }], include: { custodian: { select: { name: true } } } }),
    manage ? db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
    lockedThrough(),
  ]);
  const sums = await fundSums(db, funds.map((f) => f.id));
  const bal = new Map(funds.map((f) => [f.id, fundBalances(Number(f.limit), sums.get(f.id)!)]));
  const pending = await db.pettySpend.findMany({
    where: { status: "PENDING" }, orderBy: { date: "asc" }, take: 100,
    include: { receipts: { select: { id: true, fileName: true } }, createdBy: { select: { name: true } }, fund: { select: { id: true, name: true } } },
  });
  const active = funds.filter((f) => f.active);
  const total = (k: "cash" | "book" | "pending" | "replenish") => active.reduce((a, f) => a + bal.get(f.id)![k], 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="العهد النقدية"
        subtitle="نقدية نثرية لدى موظف (مندوب أو إداري) يصرف منها بإيصالات، تعتمدها الحسابات فتُسجَّل مصروفات تلقائياً، ثم تُعوَّض العهدة لسقفها"
        crumbs={[{ label: "الحسابات", href: "/accounts/invoices" }, { label: "العهد النقدية" }]}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="النقدية لدى الأمناء" value={formatSAR(sar(total("cash")))} icon={Wallet} />
        <Kpi label="رصيد العهد في الدفاتر" value={formatSAR(sar(total("book")))} icon={PiggyBank} hint="حساب 1105" />
        <Kpi label="بانتظار الاعتماد" value={pending.length} tone={pending.length ? "text-gold-300" : "text-white"} icon={Receipt} hint={formatSAR(sar(total("pending")))} />
        <Kpi label="التعويض المقترح" value={formatSAR(sar(total("replenish")))} icon={Wallet} hint="لإعادة العهد لسقوفها" />
      </div>

      <section className="space-y-3">
        <h2 className="font-bold text-navy-900">الصناديق</h2>
        {funds.length === 0 && <p className="card p-5 text-sm text-neutral-500">لا توجد عهد نقدية بعد{manage ? " — أنشئ أول عهدة من الأسفل." : "."}</p>}
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {funds.map((f) => {
            const b = bal.get(f.id)!;
            return (
              <Link key={f.id} prefetch={false} href={`/accounts/petty-cash/${f.id}`} className={`card block space-y-3 p-4 hover:ring-2 hover:ring-gold-400 ${f.active ? "" : "opacity-60"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-bold text-navy-900">{f.name}</h3>
                    <p className="text-xs text-neutral-500">الأمين: {f.custodian.name}{f.active ? "" : " — موقوفة"}</p>
                  </div>
                  {b.pendingCount > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800 ring-1 ring-amber-200"><span className="nx-num">{b.pendingCount}</span> بانتظار الاعتماد</span>}
                </div>
                <CashBar b={b} />
                {b.replenish > 0 && f.active && <p className="text-xs text-neutral-600">التعويض المقترح: <b className="nx-num text-navy-900">{formatSAR(sar(b.replenish))}</b></p>}
              </Link>
            );
          })}
        </div>
      </section>

      <section className="card">
        <h2 className="border-b border-neutral-100 p-4 font-bold text-navy-900">مصروفات بانتظار الاعتماد <span className="nx-num text-sm font-normal text-neutral-500">({pending.length})</span></h2>
        {pending.length ? (
          <ul className="divide-y divide-neutral-100">{pending.map((s) => <SpendRow key={s.id} s={s} userId={user.id} review={edit} manage={manage} lock={lock} />)}</ul>
        ) : <p className="p-4 text-sm text-neutral-500">لا شيء بانتظار الاعتماد.</p>}
      </section>

      {manage && (
        <Collapsible label="إنشاء عهدة نقدية جديدة">
          <ActionForm action={saveFund} submitLabel="إنشاء العهدة">
            <FieldGrid>
              <Field label="اسم العهدة *"><input name="name" required className="input" placeholder="مثال: عهدة المندوبين" /></Field>
              <Field label="أمين العهدة *">
                <select name="custodianId" required className="input" defaultValue="">
                  <option value="" disabled>اختر الموظف</option>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </Field>
              <Field label="السقف (ر.س) *"><input name="limit" required inputMode="decimal" dir="ltr" className="input" placeholder="2000" /></Field>
              <Field label="ملاحظات"><input name="note" className="input" /></Field>
            </FieldGrid>
          </ActionForm>
        </Collapsible>
      )}
    </div>
  );
}
