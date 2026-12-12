import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { invoiceNumber } from "@/lib/invoices";
import { ENV_LABELS, getZatcaSettings, sellerParty, ZATCA_STATUS_LABELS, ZATCA_STATUS_STYLES } from "@/lib/zatca";
import { onboardAction, retryAllAction, saveZatcaSettingsAction } from "../../zatca-actions";

export const dynamic = "force-dynamic";

const DEVICE_STATUS: Record<string, string> = { NEW: "جديد", COMPLIANCE: "لم يكتمل الربط", ACTIVE: "مفعّل", RETIRED: "مستبدل" };

export default async function ZatcaPage() {
  await requireSection("accounts", "MANAGE");
  const s = await getZatcaSettings();
  const [seller, devices, counts, problems] = await Promise.all([
    sellerParty(s),
    db.zatcaDevice.findMany({
      orderBy: { createdAt: "desc" }, take: 6,
      select: { id: true, env: true, status: true, commonName: true, certExpiry: true, icv: true, activatedAt: true, createdAt: true, lastError: true, createdBy: { select: { name: true } } },
    }),
    db.invoice.groupBy({ by: ["zatcaStatus"], where: { zatcaStatus: { not: null } }, _count: true }),
    db.invoice.findMany({
      where: { zatcaStatus: { in: ["PENDING", "REJECTED"] } }, orderBy: { zatcaAt: "desc" }, take: 20,
      select: { id: true, kind: true, number: true, status: true, zatcaStatus: true, zatcaAt: true, company: { select: { name: true } } },
    }),
  ]);
  const active = devices.find((d) => d.status === "ACTIVE" && d.env === s.env);
  const count = (k: "CLEARED" | "PENDING" | "REJECTED") => counts.find((c) => c.zatcaStatus === k)?._count ?? 0;
  const profileMissing = seller.missing.filter((m) => ["الاسم القانوني", "الرقم الضريبي", "رقم السجل التجاري"].includes(m));

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="الربط مع منصة «فاتورة»" crumbs={[{ label: "الفواتير", href: "/accounts/invoices" }, { label: "الربط مع فاتورة" }]} />

      <div className={`rounded-xl p-4 text-sm ${s.enabled && active ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
        {s.enabled && active
          ? <>الاعتماد المسبق مفعّل ({ENV_LABELS[s.env]}): كل فاتورة وإشعار دائن يُرسل لهيئة الزكاة والضريبة والجمارك عند الإصدار، ولا يُسلَّم للعميل إلا بعد الاعتماد.</>
          : <>الفواتير تصدر حالياً بصيغة المرحلة الأولى (رمز QR فقط). للتحول للمرحلة الثانية: أكمل العنوان الوطني أدناه ← اربط الجهاز برمز OTP من بوابة «فاتورة» ← فعّل الاعتماد عند الإصدار.</>}
      </div>

      {profileMissing.length > 0 && (
        <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">
          بيانات المنشأة ناقصة: {profileMissing.join("، ")} — أكملها من <Link href="/settings/company" className="link font-semibold">الإعدادات ← بيانات المنشأة</Link>.
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        {(["CLEARED", "PENDING", "REJECTED"] as const).map((k) => (
          <div key={k} className="card p-4">
            <div className="text-xs text-neutral-500">{ZATCA_STATUS_LABELS[k]}</div>
            <div className="mt-1 text-2xl font-bold">{count(k)}</div>
          </div>
        ))}
      </div>

      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">الإعدادات والعنوان الوطني للمنشأة</h2>
        <ActionForm action={saveZatcaSettingsAction} submitLabel="حفظ الإعدادات" resetOnSuccess={false}>
          <FieldGrid>
            <Field label="البيئة">
              <select name="env" defaultValue={s.env} className="input">
                {Object.entries(ENV_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <span className="mt-1 block text-xs text-neutral-500">ابدأ بالمحاكاة للتجربة، ثم البيئة الفعلية برمز OTP جديد من البوابة الفعلية.</span>
            </Field>
            <Field label="اسم الفرع"><input name="branchName" defaultValue={s.branchName} className="input" /></Field>
            <Field label="النشاط"><input name="industry" defaultValue={s.industry} className="input" placeholder="خدمات" /></Field>
            <Field label="اسم الشارع"><input name="street" defaultValue={s.street} className="input" /></Field>
            <Field label="رقم المبنى (4 أرقام)"><input name="building" defaultValue={s.building} className="input" dir="ltr" inputMode="numeric" maxLength={4} /></Field>
            <Field label="الرقم الإضافي (اختياري)"><input name="additional" defaultValue={s.additional} className="input" dir="ltr" inputMode="numeric" maxLength={10} /></Field>
            <Field label="الحي"><input name="district" defaultValue={s.district} className="input" /></Field>
            <Field label="المدينة"><input name="city" defaultValue={s.city} className="input" /></Field>
            <Field label="الرمز البريدي (5 أرقام)"><input name="postal" defaultValue={s.postal} className="input" dir="ltr" inputMode="numeric" maxLength={5} /></Field>
            <label className="flex items-start gap-2 text-sm sm:col-span-2">
              <input type="checkbox" name="enabled" defaultChecked={s.enabled} className="mt-0.5 size-4" />
              <span>تفعيل الاعتماد المسبق عند الإصدار (يتطلب جهازاً مربوطاً في البيئة المختارة، وعنواناً وطنياً مفصّلاً لكل شركة تُصدر لها فاتورة)</span>
            </label>
          </FieldGrid>
        </ActionForm>
      </section>

      <section className="card space-y-4 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">جهاز الفوترة (EGS)</h2>
          {active && <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">مفعّل — {ENV_LABELS[active.env as keyof typeof ENV_LABELS]}</Badge>}
        </div>
        {active ? (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-neutral-500">المعرّف</dt><dd dir="ltr" className="text-right">{active.commonName}</dd></div>
            <div><dt className="text-neutral-500">تاريخ الربط</dt><dd>{active.activatedAt ? formatDate(active.activatedAt) : "—"} — {active.createdBy.name}</dd></div>
            <div><dt className="text-neutral-500">انتهاء الشهادة</dt><dd>{active.certExpiry ? formatDate(active.certExpiry) : "—"}</dd></div>
            <div><dt className="text-neutral-500">عدد المستندات المرسلة (العدّاد)</dt><dd>{active.icv}</dd></div>
          </dl>
        ) : (
          <p className="text-sm text-neutral-600">لا يوجد جهاز مربوط في {ENV_LABELS[s.env]}.</p>
        )}
        <ActionForm action={onboardAction} submitLabel={active ? "إعادة ربط الجهاز (تجديد الشهادة)" : "ربط الجهاز"} confirm={active ? "سيُستبدل الجهاز الحالي بجهاز جديد يكمل العدّاد والسلسلة نفسها. متابعة؟" : undefined}>
          <FieldGrid>
            <Field label="رمز التحقق OTP (6 أرقام)">
              <input name="otp" required inputMode="numeric" maxLength={6} className="input" dir="ltr" autoComplete="off" />
              <span className="mt-1 block text-xs text-neutral-500">
                من بوابة «فاتورة» (fatoora.zatca.gov.sa) ← تسجيل وحدة حلول جديدة ← توليد رمز OTP. صالح لساعة واحدة. في بيئة المطورين يُقبل الرمز 123345.
              </span>
            </Field>
          </FieldGrid>
        </ActionForm>
        <p className="text-xs text-neutral-500">
          يُنشأ المفتاح الخاص وتُحفظ الشهادات على الخادم مشفّرة، ولا تظهر في أي شاشة. يُجري الربط فحوص الامتثال الثلاثة (فاتورة ضريبية، إشعار دائن، إشعار مدين) قبل إصدار شهادة الإنتاج.
        </p>
        {devices.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-neutral-600">سجل الأجهزة</summary>
            <ul className="mt-2 space-y-1">
              {devices.map((d) => (
                <li key={d.id} className="flex flex-wrap gap-2 text-neutral-700">
                  <span>{formatDate(d.createdAt)}</span>
                  <span>{ENV_LABELS[d.env as keyof typeof ENV_LABELS] ?? d.env}</span>
                  <span className="font-medium">{DEVICE_STATUS[d.status] ?? d.status}</span>
                  {d.lastError && d.status !== "ACTIVE" && <span className="text-rose-700">{d.lastError}</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {problems.length > 0 && (
        <section className="card space-y-3 p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">مستندات تحتاج متابعة</h2>
            {count("PENDING") > 0 && <ActionForm action={retryAllAction} submitLabel="إعادة إرسال المعلّقة">{null}</ActionForm>}
          </div>
          <ul className="divide-y divide-neutral-100 text-sm">
            {problems.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link href={`/accounts/invoices/${p.id}`} className="link">
                  {p.status === "DRAFT" ? "مسودة" : invoiceNumber(p.kind, p.number)} — {p.company.name}
                </Link>
                <Badge className={ZATCA_STATUS_STYLES[p.zatcaStatus!]}>{ZATCA_STATUS_LABELS[p.zatcaStatus!]}</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
