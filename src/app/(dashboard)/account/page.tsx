import Link from "next/link";
import QRCode from "qrcode";
import { CalendarDays, MonitorSmartphone, Palette, ShieldAlert, ShieldCheck } from "lucide-react";
import Illustration from "@/components/vis/Illustration";
import AppearancePrefs from "@/components/vis/AppearancePrefs";
import { headers } from "next/headers";
import CopyLink from "@/components/pr/CopyLink";
import ActionForm from "@/components/ui/ActionForm";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import { deviceLabel, getTwoFactorPolicy, groupSecret, openSecret, otpauthUrl, twoFactorRequired } from "@/lib/security";
import { activeSessions } from "@/lib/user-sessions";
import CodesForm from "@/components/security/CodesForm";
import { cancelTwoFactorSetup, confirmTwoFactor, disableTwoFactor, endDeviceSession, regenerateRecovery, startTwoFactor } from "./security-actions";
import { PERM_LEVEL_LABELS, serviceText } from "@/lib/hr";
import { DEPARTMENT_LABELS } from "@/lib/nav";
import { changePassword, logoutOtherDevices, setCalendarLink } from "./actions";
import MySignatureCard from "@/components/signature/MySignatureCard";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ setup2fa?: string }> }) {
  const user = await requireUser({ allowPasswordChange: true });
  const { setup2fa } = await searchParams;
  const [sec, policy, sessions] = await Promise.all([
    db.user.findUnique({ where: { id: user.id }, select: { totpSecret: true, totpEnabledAt: true, recoveryCodes: true, calendarToken: true } }),
    getTwoFactorPolicy(),
    activeSessions(user.id),
  ]);
  const required = twoFactorRequired(policy, user.isAdmin);
  // سر أُنشئ ولم يُؤكَّد: نعرض رمز QR والمفتاح اليدوي
  const pendingSecret = sec?.totpSecret && !sec.totpEnabledAt ? openSecret(sec.totpSecret) : null;
  const qr = pendingSecret ? await QRCode.toDataURL(otpauthUrl(pendingSecret, user.email), { margin: 1, width: 220 }) : null;
  const employee = user.employeeId
    ? await db.employee.findUnique({ where: { id: user.employeeId }, include: { manager: { select: { fullName: true } } } })
    : null;
  const perms = Object.entries(user.perms);
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const calUrl = sec?.calendarToken ? `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}/cal/${sec.calendarToken}` : null;

  return (
    <div className="space-y-6 max-w-2xl">
      <PageHeader title="حسابي" />
      {user.mustChangePassword && (
        <div className="shell-dark flex flex-col items-center gap-3 overflow-hidden rounded-2xl border border-[#c9a45c]/35 bg-[#0d1b2a] p-5 text-center text-[#eef2f1] sm:flex-row sm:text-start">
          <Illustration kind="welcome" className="h-28 w-auto shrink-0" />
          <div>
            <p className="flex items-center justify-center gap-1.5 text-lg font-bold sm:justify-start"><ShieldAlert size={18} className="text-[#e9c46a]" aria-hidden="true" /> مرحباً بك في المنصة</p>
            <p className="text-sm text-[#cfd6e4]">لحماية حسابك، يرجى تعيين كلمة مرور جديدة خاصة بك قبل المتابعة.</p>
          </div>
        </div>
      )}
      <div className="card p-5 text-sm space-y-2">
        <div><span className="text-neutral-500">الاسم: </span><b>{user.name}</b></div>
        <div><span className="text-neutral-500">البريد الإلكتروني: </span><span dir="ltr">{user.email}</span></div>
        {employee && (
          <>
            <div><span className="text-neutral-500">المسمى الوظيفي: </span>{employee.jobTitle}{employee.orgDepartment && ` — ${employee.orgDepartment}`}</div>
            <div><span className="text-neutral-500">الرقم الوظيفي: </span><span dir="ltr">EMP-{String(employee.number).padStart(4, "0")}</span></div>
            {employee.manager && <div><span className="text-neutral-500">المدير المباشر: </span>{employee.manager.fullName}</div>}
            <div><span className="text-neutral-500">تاريخ الالتحاق: </span>{formatDate(employee.hireDate)} ({serviceText(employee.hireDate)})</div>
          </>
        )}
        <div className="pt-2 border-t border-neutral-100">
          <span className="text-neutral-500">الصلاحيات: </span>
          {user.isAdmin ? <b>مدير النظام (جميع الصلاحيات)</b>
            : perms.length === 0 ? "لا توجد صلاحيات على الأقسام"
            : perms.map(([d, l]) => `${DEPARTMENT_LABELS[d as keyof typeof DEPARTMENT_LABELS]}: ${PERM_LEVEL_LABELS[l!]}`).join(" · ")}
        </div>
        {employee && user.isAdmin === false && (
          <p className="text-xs text-neutral-500">لتحديث بياناتك الوظيفية يرجى التواصل مع إدارة الموارد البشرية.</p>
        )}
      </div>
      <div className="card p-5">
        <h2 className="font-semibold mb-4">تغيير كلمة المرور</h2>
        <ActionForm action={changePassword} submitLabel="تغيير كلمة المرور">
          <Field label="كلمة المرور الحالية">
            <input name="current" type="password" required dir="ltr" autoComplete="current-password" className="input" />
          </Field>
          <Field label="كلمة المرور الجديدة (10 أحرف على الأقل)">
            <input name="next" type="password" required minLength={10} dir="ltr" autoComplete="new-password" className="input" />
          </Field>
          <Field label="تأكيد كلمة المرور الجديدة">
            <input name="confirm" type="password" required minLength={10} dir="ltr" autoComplete="new-password" className="input" />
          </Field>
        </ActionForm>
      </div>
      {!user.mustChangePassword && (
        <section id="two-factor" className="card p-5 space-y-4" aria-labelledby="tf-h">
          {setup2fa && !user.twoFactor && required && (
            <div role="alert" className="flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
              <ShieldAlert className="shrink-0" aria-hidden="true" />
              <div className="text-sm"><b>التحقق بخطوتين إلزامي لحسابك.</b> فعّله للمتابعة إلى المنصة.</div>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <h2 id="tf-h" className="font-semibold">التحقق بخطوتين</h2>
            {user.twoFactor
              ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200"><ShieldCheck size={14} aria-hidden="true" /> مفعّل</span>
              : <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-700 ring-1 ring-neutral-200">غير مفعّل</span>}
          </div>
          <p className="text-sm text-neutral-600">
            بعد كلمة المرور يُطلب رمز من 6 أرقام يتغير كل 30 ثانية في تطبيق مصادقة على جوالك (Google Authenticator أو Microsoft Authenticator أو غيرهما). حتى لو عرف أحد كلمة مرورك لن يدخل بدون جوالك.
          </p>

          {user.twoFactor && sec ? (
            <>
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <div className="rounded-lg bg-neutral-50 p-3"><span className="text-neutral-500">مفعّل منذ: </span>{formatDate(sec.totpEnabledAt!)}</div>
                <div className={`rounded-lg p-3 ${sec.recoveryCodes.length <= 2 ? "bg-amber-50 text-amber-900" : "bg-neutral-50"}`}>
                  <span className="text-neutral-500">الرموز الاحتياطية المتبقية: </span><b>{sec.recoveryCodes.length}</b> من 8
                </div>
              </div>
              <details className="rounded-lg border border-neutral-200 p-3">
                <summary className="cursor-pointer text-sm font-medium">إنشاء رموز احتياطية جديدة</summary>
                <div className="mt-3">
                  <CodesForm action={regenerateRecovery} submitLabel="إنشاء رموز جديدة">
                    <Field label="رمز التطبيق الحالي"><input name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} dir="ltr" className="input font-mono tracking-widest" /></Field>
                    <p className="text-xs text-neutral-500">ستُبطَل الرموز القديمة كلها.</p>
                  </CodesForm>
                </div>
              </details>
              {required ? (
                <p className="text-xs text-neutral-500">التحقق بخطوتين إلزامي لحسابك حسب سياسة المنشأة. إذا فقدت جوالك ورموزك الاحتياطية تواصل مع مدير النظام.</p>
              ) : (
                <details className="rounded-lg border border-rose-200 p-3">
                  <summary className="cursor-pointer text-sm font-medium text-rose-700">إيقاف التحقق بخطوتين</summary>
                  <ActionForm action={disableTwoFactor} submitLabel="إيقاف التحقق بخطوتين" tone="danger" className="mt-3 space-y-3">
                    <Field label="كلمة المرور"><input name="password" type="password" required dir="ltr" autoComplete="current-password" className="input" /></Field>
                    <Field label="رمز التطبيق"><input name="code" required inputMode="numeric" maxLength={6} dir="ltr" className="input font-mono tracking-widest" /></Field>
                  </ActionForm>
                </details>
              )}
            </>
          ) : pendingSecret && qr ? (
            <div className="space-y-4">
              <ol className="list-decimal space-y-1 ps-5 text-sm">
                <li>ثبّت تطبيق مصادقة على جوالك إن لم يكن لديك.</li>
                <li>من التطبيق اختر «إضافة حساب» وامسح الرمز التالي.</li>
                <li>أدخل الرمز المكوّن من 6 أرقام الظاهر في التطبيق.</li>
              </ol>
              <div className="flex flex-wrap items-center gap-5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr} alt="رمز QR لإضافة الحساب إلى تطبيق المصادقة" width={180} height={180} className="rounded-xl bg-white p-2 ring-1 ring-neutral-200" />
                <div className="text-sm">
                  <div className="text-neutral-500">لا تستطيع المسح؟ أدخل هذا المفتاح يدوياً:</div>
                  <code dir="ltr" className="mt-1 block select-all rounded-lg bg-neutral-100 px-3 py-2 font-mono text-sm tracking-wider">{groupSecret(pendingSecret)}</code>
                </div>
              </div>
              <CodesForm action={confirmTwoFactor} submitLabel="تأكيد وتفعيل">
                <Field label="الرمز من التطبيق"><input name="code" required autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} dir="ltr" className="input max-w-48 font-mono text-lg tracking-[0.3em]" /></Field>
              </CodesForm>
              <ActionForm action={cancelTwoFactorSetup} submitLabel="إلغاء الإعداد" tone="danger" className="space-y-2">{null}</ActionForm>
            </div>
          ) : (
            <ActionForm action={startTwoFactor} submitLabel="تفعيل التحقق بخطوتين" resetOnSuccess={false}>{null}</ActionForm>
          )}
        </section>
      )}

      {!user.mustChangePassword && (
        <section id="devices" className="card p-5 space-y-4" aria-labelledby="dev-h">
          <h2 id="dev-h" className="font-semibold">أجهزتي</h2>
          <p className="text-sm text-neutral-600">الأجهزة المسجّل دخولها إلى حسابك الآن. إذا رأيت جهازاً لا تعرفه فأنهِ جلسته وغيّر كلمة المرور فوراً.</p>
          {sessions.length === 0 ? <p className="text-sm text-neutral-500">لا توجد جلسات مسجّلة بعد — ستظهر من الدخول القادم.</p> : (
            <ul className="divide-y divide-neutral-100">
              {sessions.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="flex items-center gap-3">
                    <MonitorSmartphone size={20} className="shrink-0 text-navy-700" aria-hidden="true" />
                    <div className="text-sm">
                      <div className="font-medium">{deviceLabel(d.userAgent)}{d.id === user.sid && <span className="ms-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 ring-1 ring-emerald-200">هذا الجهاز</span>}</div>
                      <div className="text-xs text-neutral-500">دخول {formatDateTime(d.createdAt)} — آخر نشاط {formatDateTime(d.lastSeenAt)}{d.ip && <> — <span dir="ltr">{d.ip}</span></>}</div>
                    </div>
                  </div>
                  {d.id !== user.sid && (
                    <ActionForm action={endDeviceSession} submitLabel="إنهاء الجلسة" tone="danger" className="flex items-center gap-2">
                      <input type="hidden" name="sid" value={d.id} />
                    </ActionForm>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!(sessions.length === 1 && sessions[0].id === user.sid) && (
            <ActionForm action={logoutOtherDevices} submitLabel="تسجيل الخروج من كل الأجهزة الأخرى" confirm="سيتم تسجيل الخروج من كل الأجهزة الأخرى. متابعة؟">{null}</ActionForm>
          )}
        </section>
      )}
      {!user.mustChangePassword && (
        <section id="appearance" className="card p-5 space-y-4" aria-labelledby="ap-h">
          <h2 id="ap-h" className="flex items-center gap-2 font-semibold"><Palette size={18} aria-hidden="true" /> المظهر</h2>
          <p className="text-sm text-neutral-600">اختر شكل المنصة على هذا الجهاز. لا يؤثر على زملائك.</p>
          <AppearancePrefs />
        </section>
      )}
      {!user.mustChangePassword && (
        <section id="calendar" className="card p-5 space-y-3" aria-labelledby="cal-h">
          <h2 id="cal-h" className="flex items-center gap-2 font-semibold"><CalendarDays size={18} aria-hidden="true" /> تقويمي على الجوال</h2>
          <p className="text-sm text-neutral-600">
            اشترك برابط خاص بك في تقويم الجوال (آيفون، جوجل، أوتلوك) لتظهر مواعيدك تلقائياً: المتابعات والاجتماعات ومواعيد العملاء المحجوزة،
            ومواعيد إنجاز معاملاتك، وبنود المحاضر، والشكاوى والصفقات المسندة إليك، وإجازاتك والعطلات الرسمية. يتحدث التقويم كل ساعة تقريباً.
          </p>
          <p className="text-xs text-neutral-500">حفاظاً على سرية بيانات العملاء تظهر العناوين عامة (مثل «اجتماع مع عميل») دون أسماء أو مبالغ، والتفاصيل تُفتح من رابط الموعد داخل المنصة. الرابط سري: لا تشاركه، وجدّده إن شككت في تسرّبه.</p>
          {calUrl ? (
            <div className="space-y-3">
              <CopyLink url={calUrl} />
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <a href={calUrl.replace(/^https?:/, "webcal:")} className="btn-primary !py-1.5">إضافة إلى تقويم الآيفون</a>
                <a href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(calUrl.replace(/^https?:/, "webcal:"))}`} target="_blank" rel="noopener noreferrer" className="btn-secondary !py-1.5">إضافة إلى تقويم جوجل</a>
              </div>
              <ul className="list-disc space-y-1 ps-5 text-xs text-neutral-500">
                <li>آيفون: اضغط «إضافة إلى تقويم الآيفون» من الجوال ثم «اشتراك».</li>
                <li>جوجل: من الكمبيوتر اضغط الزر، أو في تقويم جوجل اختر «إضافة تقويم ← من عنوان URL» والصق الرابط. يظهر بعدها على أندرويد تلقائياً.</li>
                <li>أوتلوك: «إضافة تقويم ← الاشتراك من الويب» والصق الرابط.</li>
              </ul>
              <div className="flex flex-wrap gap-2">
                <ActionForm action={setCalendarLink} submitLabel="تجديد الرابط" confirm="سيتوقف الرابط الحالي وتحتاج إلى إضافة الرابط الجديد في تقويمك. متابعة؟" tone="success" className="space-y-2"><input type="hidden" name="op" value="renew" /></ActionForm>
                <ActionForm action={setCalendarLink} submitLabel="إيقاف الرابط" confirm="إيقاف رابط التقويم؟" tone="danger" className="space-y-2"><input type="hidden" name="op" value="stop" /></ActionForm>
              </div>
            </div>
          ) : (
            <ActionForm action={setCalendarLink} submitLabel="إنشاء رابط التقويم" resetOnSuccess={false}><input type="hidden" name="op" value="new" /></ActionForm>
          )}
        </section>
      )}
      {!user.mustChangePassword && <Link href="/" className="text-sm link">← العودة إلى الرئيسية</Link>}
      {!user.mustChangePassword && <MySignatureCard userId={user.id} />}
    </div>
  );
}
