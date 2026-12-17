// صفحة عهدة نقدية: الأرصدة، التغذية والإعادة، المصروفات، كشف الحركة، والإعدادات
import { notFound } from "next/navigation";
import { PiggyBank, Receipt, Wallet } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import Kpi from "@/components/ui/Kpi";
import LockedChip from "@/components/ui/LockedChip";
import PageHeader from "@/components/ui/PageHeader";
import { CashBar, SpendForm, SpendRow, Statement, statementLines } from "@/components/petty/PettyParts";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR } from "@/lib/format";
import { METHOD_LABELS } from "@/lib/invoices";
import { isLocked, lockedThrough } from "@/lib/period-lock";
import { fundBalances, fundSums, sar } from "@/lib/petty";
import { activeCenters } from "@/lib/cost-centers";
import { dateKey, riyadhToday } from "@/lib/time";
import { addPettyMove, approveAllPetty, deletePettyMove, saveFund } from "../../petty-actions";

export const metadata = { title: "عهدة نقدية" };

export default async function PettyFundPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSection("accounts");
  const { id } = await params;
  const manage = can(user, "accounts", "MANAGE");
  const edit = can(user, "accounts", "EDIT");
  const fund = await db.pettyFund.findUnique({
    where: { id },
    include: {
      custodian: { select: { name: true } },
      moves: { orderBy: { date: "desc" }, include: { createdBy: { select: { name: true } } } },
      spends: { orderBy: [{ date: "desc" }, { number: "desc" }], include: { receipts: { select: { id: true, fileName: true } }, createdBy: { select: { name: true } }, expense: { select: { id: true, date: true } } } },
    },
  });
  if (!fund) notFound();
  const [sums, lock, users, centers] = await Promise.all([
    fundSums(db, [fund.id]), lockedThrough(),
    manage ? db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
    activeCenters(),
  ]);
  const b = fundBalances(Number(fund.limit), sums.get(fund.id)!);
  const pending = fund.spends.filter((s) => s.status === "PENDING");
  const others = fund.spends.filter((s) => s.status !== "PENDING").slice(0, 50);
  const today = dateKey(riyadhToday());

  return (
    <div className="space-y-6">
      <PageHeader
        title={fund.name}
        subtitle={`أمين العهدة: ${fund.custodian.name}${fund.active ? "" : " — العهدة موقوفة"}${fund.note ? ` — ${fund.note}` : ""}`}
        crumbs={[{ label: "الحسابات", href: "/accounts/invoices" }, { label: "العهد النقدية", href: "/accounts/petty-cash" }, { label: fund.name }]}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="النقدية لدى الأمين" value={formatSAR(sar(b.cash))} tone={b.low ? "text-rose-300" : "text-white"} icon={Wallet} hint={`${b.pct}% من السقف`} />
        <Kpi label="رصيد الدفاتر" value={formatSAR(sar(b.book))} icon={PiggyBank} hint="النقدية + المعلّق" />
        <Kpi label="بانتظار الاعتماد" value={b.pendingCount} tone={b.pendingCount ? "text-gold-300" : "text-white"} icon={Receipt} hint={formatSAR(sar(b.pending))} />
        <Kpi label="التعويض المقترح" value={formatSAR(sar(b.replenish))} icon={Wallet} hint={`السقف ${formatSAR(sar(b.limit))}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 p-4">
            <h2 className="font-bold text-navy-900">بانتظار الاعتماد <span className="nx-num text-sm font-normal text-neutral-500">({pending.length})</span></h2>
            {edit && pending.length > 1 && (
              <ActionForm action={approveAllPetty} submitLabel={`اعتماد الكل (${pending.length})`} confirm="اعتماد كل المصروفات المعلّقة وتسجيلها مصروفات؟ تأكد من مراجعة الإيصالات أولاً." tone="success">
                <input type="hidden" name="fundId" value={fund.id} />
              </ActionForm>
            )}
          </div>
          {pending.length ? <ul className="divide-y divide-neutral-100">{pending.map((s) => <SpendRow key={s.id} s={s} userId={user.id} review={edit} manage={manage} lock={lock} />)}</ul>
            : <p className="p-4 text-sm text-neutral-500">لا شيء بانتظار الاعتماد.</p>}
        </section>

        <div className="space-y-4">
          <section className="card space-y-3 p-4"><CashBar b={b} /></section>
          {edit && fund.active && (
            <section className="card p-4">
              <h2 className="mb-3 font-bold text-navy-900">تغذية أو إعادة</h2>
              <ActionForm action={addPettyMove} submitLabel="تسجيل الحركة">
                <input type="hidden" name="fundId" value={fund.id} />
                <div className="space-y-3">
                  <Field label="النوع">
                    <select name="kind" className="input" defaultValue="FUND">
                      <option value="FUND">تغذية / تعويض (من الحسابات للأمين)</option>
                      <option value="RETURN">إعادة نقدية (من الأمين للحسابات)</option>
                    </select>
                  </Field>
                  <Field label="المبلغ (ر.س) *"><input name="amount" required inputMode="decimal" dir="ltr" className="input" defaultValue={b.replenish > 0 ? (b.replenish / 100).toFixed(2) : ""} /></Field>
                  <Field label="التاريخ *"><DateField name="date" defaultValue={today} required /></Field>
                  <Field label="من / إلى">
                    <select name="method" className="input" defaultValue="BANK_TRANSFER">
                      {Object.entries(METHOD_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </Field>
                  <Field label="المرجع (رقم الحوالة)"><input name="reference" dir="auto" className="input" /></Field>
                </div>
              </ActionForm>
              {b.replenish > 0 && <p className="mt-2 text-xs text-neutral-500">المبلغ المقترح يعيد العهدة لسقفها بعد المصروفات المعتمدة.</p>}
            </section>
          )}
        </div>
      </div>

      {(edit || fund.custodianId === user.id) && fund.active && (
        <Collapsible label="تسجيل مصروف نيابة عن الأمين">
          <SpendForm fundId={fund.id} cashLabel={formatSAR(sar(b.cash))} centers={centers} />
        </Collapsible>
      )}

      <section className="card">
        <h2 className="border-b border-neutral-100 p-4 font-bold text-navy-900">كشف حركة العهدة</h2>
        <Statement lines={statementLines(fund.moves, fund.spends)} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="border-b border-neutral-100 p-4 font-bold text-navy-900">المصروفات المعتمدة والمرفوضة</h2>
          {others.length ? <ul className="divide-y divide-neutral-100">{others.map((s) => <SpendRow key={s.id} s={s} userId={user.id} manage={manage} lock={lock} />)}</ul>
            : <p className="p-4 text-sm text-neutral-500">لا يوجد بعد.</p>}
        </section>
        <section className="card">
          <h2 className="border-b border-neutral-100 p-4 font-bold text-navy-900">التغذية والإعادة</h2>
          {fund.moves.length ? (
            <ul className="divide-y divide-neutral-100">
              {fund.moves.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                  <span className={`font-medium ${m.kind === "FUND" ? "text-emerald-700" : "text-rose-700"}`}>{m.kind === "FUND" ? "تغذية" : "إعادة"}</span>
                  <span className="nx-num font-bold text-navy-900">{formatSAR(Number(m.amount))}</span>
                  <span className="nx-num text-xs text-neutral-500">{formatDate(m.date)}</span>
                  <span className="text-xs text-neutral-500">{METHOD_LABELS[m.method]}{m.reference ? ` — ${m.reference}` : ""} — {m.createdBy.name}</span>
                  <span className="ms-auto">
                    {manage && (isLocked(lock, m.date) ? <LockedChip /> : <ConfirmForm action={deletePettyMove} fields={{ id: m.id }} confirm="حذف هذه الحركة؟" label="حذف" />)}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="p-4 text-sm text-neutral-500">لم تُغذَّ العهدة بعد.</p>}
        </section>
      </div>

      {manage && (
        <Collapsible label="إعدادات العهدة">
          <ActionForm action={saveFund} submitLabel="حفظ" resetOnSuccess={false}>
            <input type="hidden" name="id" value={fund.id} />
            <FieldGrid>
              <Field label="اسم العهدة *"><input name="name" required className="input" defaultValue={fund.name} /></Field>
              <Field label="أمين العهدة *">
                <select name="custodianId" required className="input" defaultValue={fund.custodianId}>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </Field>
              <Field label="السقف (ر.س) *"><input name="limit" required inputMode="decimal" dir="ltr" className="input" defaultValue={Number(fund.limit).toFixed(2)} /></Field>
              <Field label="ملاحظات"><input name="note" className="input" defaultValue={fund.note ?? ""} /></Field>
              <Field label="الحالة"><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={fund.active} /> العهدة فعّالة</label></Field>
            </FieldGrid>
          </ActionForm>
        </Collapsible>
      )}
    </div>
  );
}
