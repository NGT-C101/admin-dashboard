import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Activity, KeyRound, Lock } from "lucide-react";
import DateField from "@/components/ui/DateField";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { ACTION_LABELS, ACTION_STYLES, MODEL_LABELS, recordHref } from "@/lib/audit";
import { fieldLabel } from "@/lib/audit-fields";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { DAY_MS, parseDateKey } from "@/lib/time";

export const metadata = { title: "سجل التدقيق" };
const PAGE = 50;

type SP = { user?: string; model?: string; action?: string; from?: string; to?: string; q?: string; page?: string };
const day = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseDateKey(v) : null);
// تاريخ اليوم في الرياض يبدأ 21:00 UTC من اليوم السابق
const RIYADH_OFFSET = 3 * 60 * 60 * 1000;

const SECURITY = ["LOGIN", "LOGIN_FAILED", "LOCKED", "LOGOUT", "UNLOCK", "REVOKE", "NEW_DEVICE", "2FA_ON", "2FA_OFF", "2FA_CODES", "2FA_RESET"];

const EXPORTS = ["EXPORT", "PRINT"];

export default async function AuditPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const from = day(sp.from), to = day(sp.to);

  const and: Prisma.AuditLogWhereInput[] = [];
  if (sp.user === "system") and.push({ userId: null });
  else if (sp.user) and.push({ userId: sp.user });
  if (sp.model) and.push({ model: sp.model });
  if (sp.action === "security") and.push({ action: { in: SECURITY } });
  else if (sp.action === "data") and.push({ action: { notIn: [...SECURITY, ...EXPORTS] } });
  else if (sp.action === "exports") and.push({ action: { in: EXPORTS } });
  else if (sp.action) and.push({ action: sp.action });
  if (from) and.push({ createdAt: { gte: new Date(from.getTime() - RIYADH_OFFSET) } });
  if (to) and.push({ createdAt: { lt: new Date(to.getTime() + DAY_MS - RIYADH_OFFSET) } });
  const q = sp.q?.trim();
  if (q) and.push({ OR: [{ recordId: q }, { note: { contains: q, mode: "insensitive" } }, { userName: { contains: q, mode: "insensitive" } }, { ip: { startsWith: q } }] });
  const where: Prisma.AuditLogWhereInput = and.length ? { AND: and } : {};

  const since = new Date(Date.now() - DAY_MS);
  const [rows, total, users, models, failed24, locked24] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE, skip: (page - 1) * PAGE }),
    db.auditLog.count({ where }),
    db.user.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.auditLog.findMany({ where: { model: { not: null } }, distinct: ["model"], select: { model: true } }),
    db.auditLog.count({ where: { action: "LOGIN_FAILED", createdAt: { gte: since } } }),
    db.auditLog.count({ where: { action: "LOCKED", createdAt: { gte: since } } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (o: Partial<SP>) => {
    const p = new URLSearchParams();
    Object.entries({ ...sp, ...o }).forEach(([k, v]) => v && p.set(k, String(v)));
    return `/settings/audit?${p.toString()}`;
  };
  const modelOptions = models.map((m) => m.model!).sort((a, b) => (MODEL_LABELS[a] ?? a).localeCompare(MODEL_LABELS[b] ?? b, "ar"));

  return (
    <div className="space-y-6">
      <PageHeader title="سجل التدقيق" crumbs={[{ label: "الإعدادات" }, { label: "سجل التدقيق" }]} />

      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="العمليات المطابقة" value={total.toLocaleString("en")} icon={Activity} />
        <Link href={qs({ action: "LOGIN_FAILED", page: undefined })} className="rounded-2xl focus-visible:ring-2 focus-visible:ring-gold-400 hover:opacity-90">
          <Kpi label="محاولات دخول فاشلة (آخر 24 ساعة)" value={failed24} tone={failed24 ? "text-amber-300" : "text-white"} icon={KeyRound} />
        </Link>
        <Link href={qs({ action: "LOCKED", page: undefined })} className="rounded-2xl focus-visible:ring-2 focus-visible:ring-gold-400 hover:opacity-90">
          <Kpi label="حسابات قُفلت مؤقتاً (آخر 24 ساعة)" value={locked24} tone={locked24 ? "text-rose-300" : "text-white"} icon={Lock} />
        </Link>
      </div>

      <form className="card p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end text-sm">
        <label className="space-y-1">
          <span className="text-neutral-600">المستخدم</span>
          <select name="user" defaultValue={sp.user ?? ""} className="input">
            <option value="">الكل</option>
            <option value="system">النظام / غير معروف</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-neutral-600">نوع العملية</span>
          <select name="action" defaultValue={sp.action ?? ""} className="input">
            <option value="">الكل</option>
            <option value="data">تعديلات البيانات</option>
            <option value="security">الدخول والأمان</option>
            <option value="exports">التصدير والطباعة</option>
            {Object.entries(ACTION_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-neutral-600">القسم / السجل</span>
          <select name="model" defaultValue={sp.model ?? ""} className="input">
            <option value="">الكل</option>
            {modelOptions.map((m) => <option key={m} value={m}>{MODEL_LABELS[m] ?? m}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-neutral-600">بحث (اسم، ملاحظة، IP، رقم السجل)</span>
          <input name="q" defaultValue={q ?? ""} className="input" />
        </label>
        <div className="space-y-1">
          <span className="text-neutral-600">من تاريخ</span>
          <DateField name="from" defaultValue={sp.from ?? ""} ariaLabel="من تاريخ" />
        </div>
        <div className="space-y-1">
          <span className="text-neutral-600">إلى تاريخ</span>
          <DateField name="to" defaultValue={sp.to ?? ""} ariaLabel="إلى تاريخ" />
        </div>
        <div className="flex gap-2">
          <button className="btn-primary">تصفية</button>
          <Link href="/settings/audit" className="btn-secondary">مسح</Link>
        </div>
      </form>

      <div className="card p-0 overflow-x-auto">
        {rows.length === 0 ? (
          <p className="p-8 text-center text-neutral-500">لا توجد عمليات مطابقة</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-neutral-600 text-right">
              <tr>
                <th className="px-4 py-3 font-medium">الوقت</th>
                <th className="px-4 py-3 font-medium">المستخدم</th>
                <th className="px-4 py-3 font-medium">العملية</th>
                <th className="px-4 py-3 font-medium">السجل</th>
                <th className="px-4 py-3 font-medium">التفاصيل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map((r) => {
                const href = r.action !== "DELETE" ? recordHref(r.model, r.recordId) : null;
                const label = r.model ? MODEL_LABELS[r.model] ?? r.model : "—";
                return (
                  <tr key={r.id} className="align-top">
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums text-neutral-600">{formatDateTime(r.createdAt)}</td>
                    <td className="px-4 py-3">
                      {r.userId ? <Link href={qs({ user: r.userId, page: undefined })} className="link">{r.userName ?? "—"}</Link> : <span className="text-neutral-500">{r.userName ?? "النظام"}</span>}
                      {r.ip && <div className="text-xs text-neutral-400" dir="ltr">{r.ip}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs ring-1 ${ACTION_STYLES[r.action] ?? ACTION_STYLES.UPDATE}`}>{ACTION_LABELS[r.action] ?? r.action}</span>
                      {r.count != null && r.count > 1 && <span className="text-xs text-neutral-500"> ({r.count} سجلات)</span>}
                    </td>
                    <td className="px-4 py-3">{href ? <Link href={href} className="link">{label}</Link> : label}</td>
                    <td className="px-4 py-3 text-neutral-600 max-w-md">
                      {r.note && <div>{r.note}</div>}
                      {r.fields.length > 0 && <div className="text-xs text-neutral-500">الحقول: {r.fields.map(fieldLabel).join("، ")}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {pages > 1 && (
        <nav className="flex items-center justify-center gap-3 text-sm text-navy-100" aria-label="الصفحات">
          {page > 1 && <Link href={qs({ page: String(page - 1) })} className="btn-secondary">السابق</Link>}
          <span className="tabular-nums">صفحة {page} من {pages}</span>
          {page < pages && <Link href={qs({ page: String(page + 1) })} className="btn-secondary">التالي</Link>}
        </nav>
      )}
      <p className="text-xs text-navy-200">يُسجَّل اسم الحقل الذي تغيّر دون قيمته. تُحذف السجلات الأقدم من سنتين تلقائياً.</p>
    </div>
  );
}
