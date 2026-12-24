import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageCircle } from "lucide-react";
import PrintButton from "@/components/PrintButton";
import EmailSend from "@/components/EmailSend";
import { emailReady, validEmail } from "@/lib/messaging";
import { emailStatement } from "../../email-actions";
import DateField from "@/components/ui/DateField";
import ReminderButton from "@/components/ReminderButton";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import { Field, FieldGrid } from "@/components/ui/Field";
import { can, requireSection } from "@/lib/auth";
import { COLLECTION_LABELS, COLLECTION_STYLES, collectionBoard, PROMISE_LABELS, PROMISE_STYLES, reminderText } from "@/lib/collections";
import { addCollectionNote, deleteCollectionNote } from "../../collection-actions";
import { setPortalLink } from "../../portal-actions";
import { receiveClientPayment } from "../../receive-actions";
import CopyLink from "@/components/pr/CopyLink";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { portalUrl, portalWhatsapp } from "@/lib/portal";
import { BRAND } from "@/lib/brand";
import { whatsappLink } from "@/lib/clients";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR, txNumber } from "@/lib/format";
import { formatIban } from "@/lib/hr";
import { METHOD_LABELS, balanceOf, invoiceNumber, num } from "@/lib/invoices";
import { dateKey, parseDateKey, riyadhToday } from "@/lib/time";

type SP = { from?: string; to?: string };
type Entry = { date: Date; ref: string; href?: string; desc: string; debit: number; credit: number; order: number };
const r2 = (v: number) => Math.round(v * 100) / 100;

// كشف حساب العميل: الفواتير (مدين) والإشعارات الدائنة والدفعات (دائن) برصيد متراكم
export default async function StatementPage({ params, searchParams }: { params: Promise<{ clientId: string }>; searchParams: Promise<SP> }) {
  const user = await requireSection("accounts");
  const { clientId } = await params;
  const sp = await searchParams;
  const today = riyadhToday();
  const isKey = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const from = isKey(sp.from) ? parseDateKey(sp.from!) : new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
  const to = isKey(sp.to) ? parseDateKey(sp.to!) : today;

  const [client, profile, invoices, payments, govOwed, notes, board] = await Promise.all([
    db.client.findUnique({ where: { id: clientId }, select: { id: true, name: true, phone: true, email: true, number: true, portalToken: true, portalSince: true } }),
    getCompanyProfile(),
    db.invoice.findMany({
      where: { clientId, status: "ISSUED", issueDate: { lte: to } },
      select: { id: true, kind: true, number: true, issueDate: true, dueDate: true, total: true, paid: true, credited: true, debited: true, reason: true, company: { select: { name: true } }, original: { select: { number: true, kind: true } } },
      orderBy: [{ issueDate: "asc" }, { number: "asc" }],
    }),
    db.invoicePayment.findMany({
      where: { invoice: { clientId }, paidOn: { lte: to } },
      select: { id: true, paidOn: true, amount: true, method: true, reference: true, invoice: { select: { id: true, kind: true, number: true } } },
      orderBy: { paidOn: "asc" },
    }),
    // رسوم حكومية دفعها المكتب عن العميل ولم تُسترد (خارج الفواتير)
    db.txPayment.findMany({
      where: { payer: "OFFICE", reimbursedAt: null, transaction: { company: { clientId } } },
      select: { amount: true, paidAt: true, sadadNo: true, transaction: { select: { id: true, number: true, title: true } } },
      orderBy: { paidAt: "asc" },
    }),
    db.collectionNote.findMany({
      where: { clientId }, orderBy: { createdAt: "desc" }, take: 30,
      include: { createdBy: { select: { name: true } }, invoice: { select: { kind: true, number: true } } },
    }),
    collectionBoard(riyadhToday(), clientId),
  ]);
  if (!client) notFound();

  const all: Entry[] = [
    ...invoices.map((i) => i.kind === "INVOICE"
      ? { date: i.issueDate!, ref: invoiceNumber(i.kind, i.number), href: `/accounts/invoices/${i.id}`, desc: `فاتورة ضريبية — ${i.company.name}`, debit: num(i.total), credit: 0, order: 0 }
      : i.kind === "DEBIT_NOTE"
        ? { date: i.issueDate!, ref: invoiceNumber(i.kind, i.number), href: `/accounts/invoices/${i.id}`, desc: `إشعار مدين على ${i.original ? invoiceNumber(i.original.kind, i.original.number) : ""}${i.reason ? ` — ${i.reason}` : ""}`, debit: num(i.total), credit: 0, order: 1 }
        : { date: i.issueDate!, ref: invoiceNumber(i.kind, i.number), href: `/accounts/invoices/${i.id}`, desc: `إشعار دائن على ${i.original ? invoiceNumber(i.original.kind, i.original.number) : ""}${i.reason ? ` — ${i.reason}` : ""}`, debit: 0, credit: num(i.total), order: 1 }),
    ...payments.map((p) => ({ date: p.paidOn, ref: p.reference ?? "—", href: `/accounts/invoices/${p.invoice.id}`, desc: `دفعة (${METHOD_LABELS[p.method]}) عن ${invoiceNumber(p.invoice.kind, p.invoice.number)}`, debit: 0, credit: num(p.amount), order: 2 })),
  ].sort((a, b) => a.date.getTime() - b.date.getTime() || a.order - b.order);

  const opening = r2(all.filter((e) => e.date < from).reduce((s, e) => s + e.debit - e.credit, 0));
  let run = opening;
  const lines = all.filter((e) => e.date >= from).map((e) => ({ ...e, bal: (run = r2(run + e.debit - e.credit)) }));
  const closing = run;
  const openInv = invoices.filter((i) => i.kind === "INVOICE" && balanceOf(i) > 0);
  const overdue = openInv.filter((i) => i.dueDate && i.dueDate < today);
  const gov = govOwed.reduce((s, g) => s + num(g.amount), 0);

  const wa = whatsappLink(client.phone);
  const portal = client.portalToken ? await portalUrl(client.portalToken) : null;
  const portalWa = portal ? portalWhatsapp(client.phone, client.name, portal, profile.legalName) : null;
  const edit = can(user, "accounts", "EDIT"), manage = can(user, "accounts", "MANAGE");
  const row = board[0];
  const reminder = row ? await reminderText(row, today, profile) : null;
  const waText = [
    "السلام عليكم ورحمة الله وبركاته،",
    `كشف حسابكم لدى ${profile.legalName || BRAND.company} حتى ${formatDate(to)}:`,
    closing > 0 ? `الرصيد المستحق: ${formatSAR(closing)}` : closing < 0 ? `رصيد دائن لصالحكم: ${formatSAR(-closing)}` : "لا يوجد رصيد مستحق، شاكرين لكم.",
    ...openInv.slice(0, 8).map((i) => `• ${invoiceNumber(i.kind, i.number)} بتاريخ ${formatDate(i.issueDate)} — المتبقي ${formatSAR(balanceOf(i))}${i.dueDate && i.dueDate < today ? " (متأخرة)" : ""}`),
    gov > 0 ? `رسوم حكومية سددناها عنكم بانتظار الاسترداد: ${formatSAR(gov)}` : "",
    closing > 0 && profile.iban ? `الحساب البنكي: ${profile.bankName ? `${profile.bankName} — ` : ""}${formatIban(profile.iban)}` : "",
  ].filter(Boolean).join("\n");

  return (
    <div className="space-y-4">
      <div className="print:hidden flex flex-wrap items-end justify-between gap-3">
        <Link href="/accounts/payments" className="link text-sm">→ الذمم المدينة</Link>
        <form className="flex flex-wrap items-end gap-2 text-sm">
          <label className="space-y-1"><span className="block text-xs text-neutral-500">من</span><DateField name="from" defaultValue={dateKey(from)} /></label>
          <label className="space-y-1"><span className="block text-xs text-neutral-500">إلى</span><DateField name="to" defaultValue={dateKey(to)} /></label>
          <button className="btn-secondary">عرض</button>
        </form>
        <div className="flex gap-2">
          {wa && <a href={`${wa}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer" className="btn-secondary"><MessageCircle size={16} /> إرسال الملخص للعميل</a>}
          {can(user, "accounts", "EDIT") && <EmailSend action={emailStatement} name="clientId" value={client.id} label="إرسال الملخص بالإيميل" disabledReason={!emailReady() ? "الإيميل غير مفعّل — من الإعدادات ← التواصل مع العملاء" : !validEmail(client.email) ? "لا يوجد إيميل للعميل" : null} />}
          <PrintButton />
        </div>
      </div>

      <article className="mx-auto max-w-4xl bg-white p-8 text-[14px] text-ink shadow-sm print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b-4 border-navy-800 pb-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-extrabold text-navy-900">كشف حساب</h1>
            <p className="text-sm text-neutral-600">Statement of Account</p>
            <p className="pt-2 text-sm"><span className="text-neutral-500">العميل: </span><b>{client.name}</b> <span dir="ltr" className="text-neutral-500">CL-{String(client.number).padStart(4, "0")}</span></p>
            <p className="text-sm"><span className="text-neutral-500">الفترة: </span>{formatDate(from)} — {formatDate(to)}</p>
          </div>
          <div className="text-left">
            <Image src={BRAND.logoOnLight} alt={BRAND.short} width={140} height={78} className="mr-auto h-auto w-28" />
            <p className="mt-1 text-xs text-neutral-600">{profile.legalName}</p>
          </div>
        </header>

        <div className="overflow-x-auto mt-5">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-navy-800 text-white">
                <th className="p-2 text-right font-semibold">التاريخ</th><th className="p-2 text-right font-semibold">المرجع</th><th className="p-2 text-right font-semibold">البيان</th>
                <th className="p-2 text-right font-semibold">مدين</th><th className="p-2 text-right font-semibold">دائن</th><th className="p-2 text-right font-semibold">الرصيد</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-neutral-200 bg-neutral-50 font-semibold"><td className="p-2" colSpan={5}>الرصيد الافتتاحي في {formatDate(from)}</td><td className="p-2 whitespace-nowrap">{formatSAR(opening)}</td></tr>
              {lines.length === 0 && <tr><td colSpan={6} className="p-4 text-center text-neutral-500">لا حركات في هذه الفترة</td></tr>}
              {lines.map((e, i) => (
                <tr key={i} className="border-b border-neutral-200">
                  <td className="p-2 whitespace-nowrap">{formatDate(e.date)}</td>
                  <td className="p-2 whitespace-nowrap" dir="ltr">{e.href ? <Link href={e.href} className="print:no-underline">{e.ref}</Link> : e.ref}</td>
                  <td className="p-2">{e.desc}</td>
                  <td className="p-2 whitespace-nowrap">{e.debit ? formatSAR(e.debit) : ""}</td>
                  <td className="p-2 whitespace-nowrap">{e.credit ? formatSAR(e.credit) : ""}</td>
                  <td className="p-2 whitespace-nowrap font-semibold">{formatSAR(e.bal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex justify-end">
          <p className={`rounded-lg px-4 py-2 text-base font-bold ${closing > 0 ? "bg-navy-800 text-white" : "bg-emerald-50 text-emerald-800"}`}>
            {closing >= 0 ? "الرصيد المستحق" : "رصيد دائن لصالح العميل"}: {formatSAR(Math.abs(closing))}
          </p>
        </div>
        {overdue.length > 0 && <p className="mt-3 text-sm font-semibold text-rose-700">منها {overdue.length} فاتورة تجاوزت تاريخ الاستحقاق بقيمة {formatSAR(overdue.reduce((s, i) => s + balanceOf(i), 0))}.</p>}

        {govOwed.length > 0 && (
          <section className="mt-6 rounded-xl border border-gold-500/50 bg-gold-100/40 p-4 text-sm">
            <p className="mb-2 font-bold">رسوم حكومية سددها المكتب عنكم بانتظار الاسترداد (خارج الفواتير، بلا ضريبة): {formatSAR(gov)}</p>
            <ul className="space-y-0.5">
              {govOwed.map((g, i) => <li key={i}>{formatDate(g.paidAt)} — <span dir="ltr">{txNumber(g.transaction.number)}</span> {g.transaction.title}{g.sadadNo ? ` — سداد ${g.sadadNo}` : ""}: <b>{formatSAR(g.amount)}</b></li>)}
            </ul>
          </section>
        )}
        {closing > 0 && profile.iban && <p className="mt-5 text-sm"><b>الحساب البنكي: </b>{profile.bankName ? `${profile.bankName} — ` : ""}<span dir="ltr" className="font-mono">{formatIban(profile.iban)}</span></p>}
        <footer className="mt-10 border-t border-neutral-200 pt-3 text-xs text-neutral-500">صدر في {formatDate(today)} — {profile.legalName}{profile.vatNumber ? ` — الرقم الضريبي ${profile.vatNumber}` : ""}</footer>
      </article>

      <section className="card mx-auto max-w-4xl space-y-3 p-5 print:hidden">
        <h2 className="font-semibold">رابط بوابة العميل</h2>
        <p className="text-sm text-neutral-600">صفحة خاصة بالعميل بلا تسجيل دخول: مستحقاته وفواتيره وأقساطه ورسومه الحكومية، وتنزيل الفواتير، وإرسال صورة التحويل للمراجعة (<Link href="/accounts/proofs" className="link">إثباتات التحويل</Link>).</p>
        {portal ? (
          <div className="space-y-2">
            <CopyLink url={portal} />
            <div className="flex flex-wrap items-center gap-4 text-sm">
              {portalWa && <a href={portalWa} target="_blank" rel="noopener noreferrer" className="btn-secondary"><MessageCircle size={16} /> إرسال الرابط واتساب</a>}
              <a href={portal} target="_blank" rel="noopener noreferrer" className="link">معاينة</a>
              {edit && <ConfirmForm action={setPortalLink} fields={{ clientId: client.id, op: "renew" }} confirm="تجديد الرابط؟ يتوقف الرابط الحالي." label="تجديد الرابط" className="text-xs text-sky-700 hover:underline" />}
              {edit && <ConfirmForm action={setPortalLink} fields={{ clientId: client.id, op: "stop" }} confirm="إيقاف رابط بوابة العميل؟" label="إيقاف الرابط" className="text-xs text-rose-700 hover:underline" />}
              {client.portalSince && <span className="text-xs text-neutral-500">منذ {formatDate(client.portalSince)}</span>}
            </div>
          </div>
        ) : edit ? <ConfirmForm action={setPortalLink} fields={{ clientId: client.id, op: "new" }} confirm="إنشاء رابط بوابة لهذا العميل؟" label="إنشاء الرابط" className="btn-primary" /> : <p className="text-sm text-neutral-500">لا يوجد رابط.</p>}
      </section>

      {edit && openInv.length > 0 && (
        <section id="receive" className="card mx-auto max-w-4xl space-y-3 p-5 print:hidden">
          <h2 className="font-semibold">استلام دفعة من العميل</h2>
          <p className="text-xs text-neutral-600">مبلغ واحد يُوزَّع تلقائياً على الفواتير الأقدم استحقاقاً أولاً ثم الرسوم الحكومية بانتظار الاسترداد — بدل تسجيله فاتورةً فاتورة. ترتيب التوزيع الآن: {openInv.slice().sort((a, b) => (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity)).slice(0, 6).map((i) => `${invoiceNumber(i.kind, i.number)} (${formatSAR(balanceOf(i))})`).join(" ← ")}{openInv.length > 6 ? " ← …" : ""}</p>
          <ActionForm action={receiveClientPayment} submitLabel="تسجيل الدفعة وتوزيعها">
            <input type="hidden" name="clientId" value={client.id} />
            <FieldGrid>
              <Field label="المبلغ (ريال)"><input name="amount" required inputMode="decimal" dir="ltr" className="input" placeholder="0.00" /></Field>
              <Field label="تاريخ الدفع"><DateField name="paidOn" defaultValue={dateKey(today)} /></Field>
              <Field label="طريقة الدفع">
                <select name="method" className="input" defaultValue="BANK_TRANSFER">
                  {Object.entries(METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <Field label="المرجع (اختياري)"><input name="reference" maxLength={100} dir="auto" className="input" placeholder="رقم الحوالة أو الإيصال" /></Field>
              <Field label="الأولوية">
                <select name="mode" className="input" defaultValue="client">
                  <option value="client">الفواتير أولاً ثم الرسوم الحكومية</option>
                  <option value="gov">الرسوم الحكومية أولاً ثم الفواتير</option>
                </select>
              </Field>
            </FieldGrid>
          </ActionForm>
        </section>
      )}

      <section id="collection" className="card mx-auto max-w-4xl space-y-4 p-5 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">متابعة التحصيل</h2>
          <div className="flex flex-wrap items-center gap-2">
            {row?.promise && <Badge className={PROMISE_STYLES[row.promise.state]}>{PROMISE_LABELS[row.promise.state]} — {formatDate(row.promise.on)}</Badge>}
            {edit && row && wa && reminder && <ReminderButton clientId={client.id} href={`${wa}?text=${encodeURIComponent(reminder)}`} label="تذكير بالسداد" />}
          </div>
        </div>
        {edit && (
          <ActionForm action={addCollectionNote} submitLabel="تسجيل">
            <input type="hidden" name="clientId" value={client.id} />
            <FieldGrid>
              <Field label="النوع">
                <select name="kind" className="input" defaultValue="CALL">
                  {(["CALL", "PROMISE", "REMINDER", "DISPUTE", "NOTE"] as const).map((k) => <option key={k} value={k}>{COLLECTION_LABELS[k]}</option>)}
                </select>
              </Field>
              <Field label="الفاتورة (اختياري)">
                <select name="invoiceId" className="input" defaultValue="">
                  <option value="">كل المستحقات</option>
                  {openInv.map((i) => <option key={i.id} value={i.id}>{invoiceNumber(i.kind, i.number)} — {formatSAR(balanceOf(i))}</option>)}
                </select>
              </Field>
              <Field label="تاريخ السداد الموعود (للوعد)"><DateField name="promisedOn" /></Field>
              <Field label="المبلغ الموعود (اختياري)"><input name="amount" inputMode="decimal" dir="ltr" className="input" placeholder="0.00" /></Field>
              <Field label="ما دار مع العميل" wide><textarea name="note" rows={2} className="input" placeholder="مثال: وعد بالتحويل بعد صرف الرواتب / يعترض على بند الرسوم" /></Field>
            </FieldGrid>
          </ActionForm>
        )}
        {notes.length === 0 ? <p className="text-sm text-neutral-500">لا توجد متابعات مسجلة.</p> : (
          <ul className="divide-y divide-neutral-100 text-sm">
            {notes.map((n) => (
              <li key={n.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className={COLLECTION_STYLES[n.kind]}>{COLLECTION_LABELS[n.kind]}</Badge>
                    {n.promisedOn && <b>{formatDate(n.promisedOn)}{n.amount ? ` — ${formatSAR(n.amount)}` : ""}</b>}
                    {n.invoice && <span dir="ltr" className="text-xs text-neutral-500">{invoiceNumber(n.invoice.kind, n.invoice.number)}</span>}
                  </div>
                  {n.note && <p className="text-neutral-700">{n.note}</p>}
                  <p className="text-xs text-neutral-500">{n.createdBy.name} — {formatDateTime(n.createdAt)}</p>
                </div>
                {edit && ((n.createdById === user.id && Date.now() - n.createdAt.getTime() < 86400000) || manage) && (
                  <form action={deleteCollectionNote}><input type="hidden" name="id" value={n.id} /><button className="text-xs text-rose-600 hover:underline">حذف</button></form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
