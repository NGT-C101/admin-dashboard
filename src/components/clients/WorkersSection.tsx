// عمالة الشركة: مؤشرات + جدول بالتواريخ الملوّنة + إضافة/تعديل + استيراد + فتح معاملة تجديد
import Link from "next/link";
import type { CompanyWorker } from "@prisma/client";
import { RefreshCcw } from "lucide-react";
import WorkerImport from "@/components/clients/WorkerImport";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import OcrFill from "@/components/ease/OcrFill";
import { Field, FieldGrid } from "@/components/ui/Field";
import { deleteWorker, saveWorker } from "@/app/(dashboard)/clients/worker-actions";
import { daysText } from "@/lib/clients";
import { formatDate } from "@/lib/format";
import { dayInput } from "@/lib/pr";
import {
  EXPIRY_STYLES, TRACKED_STATUSES, WORKER_DOCS, WORKER_STATUS_LABELS, WORKER_STATUS_STYLES, expiryState, nearestExpiry,
} from "@/lib/workers";

type W = CompanyWorker & { openTx: { id: string; number: number }[] };
const DAY = 86400000;

export function WorkerForm({ companyId, w }: { companyId: string; w?: CompanyWorker }) {
  return (
    <ActionForm action={saveWorker} submitLabel={w ? "حفظ التعديلات" : "إضافة العامل"} resetOnSuccess={!w}>
      <input type="hidden" name="companyId" value={companyId} />
      {w && <input type="hidden" name="id" value={w.id} />}
      <FieldGrid>
        <OcrFill kind="iqama" numberField="iqamaNumber" dateField="iqamaExpiry" />
        <Field label="الاسم"><input name="name" required defaultValue={w?.name} className="input" /></Field>
        <Field label="رقم الإقامة"><input name="iqamaNumber" inputMode="numeric" dir="ltr" defaultValue={w?.iqamaNumber ?? ""} className="input" placeholder="2xxxxxxxxx" /></Field>
        <Field label="الجنسية"><input name="nationality" defaultValue={w?.nationality ?? ""} className="input" /></Field>
        <Field label="المهنة"><input name="occupation" defaultValue={w?.occupation ?? ""} className="input" /></Field>
        <Field label="الجوال"><input name="phone" dir="ltr" defaultValue={w?.phone ?? ""} className="input" /></Field>
        <Field label="الحالة">
          <select name="status" defaultValue={w?.status ?? "ACTIVE"} className="input">
            {Object.entries(WORKER_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="انتهاء الإقامة"><DateField name="iqamaExpiry" defaultValue={dayInput(w?.iqamaExpiry)} /></Field>
        <Field label="انتهاء رخصة العمل"><DateField name="workPermitExpiry" defaultValue={dayInput(w?.workPermitExpiry)} /></Field>
        <Field label="انتهاء التأمين الطبي"><DateField name="insuranceExpiry" defaultValue={dayInput(w?.insuranceExpiry)} /></Field>
        <Field label="رقم الجواز"><input name="passportNumber" dir="ltr" defaultValue={w?.passportNumber ?? ""} className="input" /></Field>
        <Field label="انتهاء الجواز"><DateField name="passportExpiry" defaultValue={dayInput(w?.passportExpiry)} /></Field>
        <Field label="ملاحظات" wide><input name="notes" defaultValue={w?.notes ?? ""} className="input" /></Field>
      </FieldGrid>
    </ActionForm>
  );
}

export function renewalHref(companyId: string, w: CompanyWorker, serviceId: string | null, today: Date) {
  const due = WORKER_DOCS.map(([k, l]) => [l, w[k]] as const).filter(([, d]) => d && d.getTime() - today.getTime() <= 60 * DAY);
  const what = due.map(([l]) => l).join(" و") || "الإقامة";
  const q = new URLSearchParams({
    companyId, workerId: w.id,
    title: `تجديد ${what} — ${w.name}${w.iqamaNumber ? ` (${w.iqamaNumber})` : ""}`,
    description: due.map(([l, d]) => `${l}: تنتهي ${formatDate(d!)}`).join("\n"),
    ...(serviceId ? { serviceId } : {}),
  });
  return `/requests/all/new?${q}`;
}

export function ExpiryCell({ date, today }: { date: Date | null; today: Date }) {
  const st = expiryState(date, today);
  if (!date || !st) return <span className="text-neutral-400">—</span>;
  const left = Math.round((date.getTime() - today.getTime()) / DAY);
  return (
    <span className={`whitespace-nowrap text-xs ${EXPIRY_STYLES[st]}`}>
      {formatDate(date)}
      {st !== "ok" && <span className="block text-[11px]">{left < 0 ? `منتهية منذ ${daysText(-left)}` : left === 0 ? "تنتهي اليوم" : `متبقٍ ${daysText(left)}`}</span>}
    </span>
  );
}

export default function WorkersSection({ companyId, workers, today, edit, manage, canTx, serviceId, editId }: {
  companyId: string; workers: W[]; today: Date; edit: boolean; manage: boolean; canTx: boolean; serviceId: string | null; editId?: string;
}) {
  const tracked = workers.filter((w) => TRACKED_STATUSES.includes(w.status));
  const states = tracked.map((w) => WORKER_DOCS.map(([k]) => expiryState(w[k], today)));
  const expired = states.filter((s) => s.includes("expired")).length;
  const soon = states.filter((s) => !s.includes("expired") && s.includes("soon")).length;
  const sorted = [...workers].sort((a, b) => {
    const ta = TRACKED_STATUSES.includes(a.status) ? 0 : 1, tb = TRACKED_STATUSES.includes(b.status) ? 0 : 1;
    if (ta !== tb) return ta - tb;
    return (nearestExpiry(a)?.date.getTime() ?? Infinity) - (nearestExpiry(b)?.date.getTime() ?? Infinity);
  });
  const editing = editId ? workers.find((w) => w.id === editId) : undefined;
  const nats = new Map<string, number>();
  for (const w of tracked) if (w.nationality) nats.set(w.nationality, (nats.get(w.nationality) ?? 0) + 1);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([["العمالة الحالية", tracked.length, ""], ["وثائق منتهية", expired, expired ? "text-rose-600" : ""], ["تنتهي خلال 60 يوماً", soon, soon ? "text-amber-600" : ""], ["الجنسيات", nats.size, ""]] as const).map(([l, v, c]) => (
          <div key={l} className="card p-3 text-center"><div className={`stat-value text-2xl ${c}`}>{v}</div><div className="text-xs text-neutral-500">{l}</div></div>
        ))}
      </div>
      {canTx && expired + soon >= 2 && (
        <div className="card flex flex-wrap items-center gap-3 border-s-4 border-gold-500 p-3 text-sm">
          <span>{expired + soon} عمال لديهم وثائق منتهية أو تنتهي قريباً — افتح معاملات تجديدهم دفعة واحدة.</span>
          <Link href={`/requests/batches/new?${new URLSearchParams({ companyId, title: "تجديد إقامة", ...(serviceId ? { serviceId } : {}) })}`} prefetch={false} className="btn-primary ms-auto !py-1.5">فتح دفعة تجديد</Link>
        </div>
      )}
      {nats.size > 0 && (
        <p className="text-xs text-neutral-500">{[...nats].sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}`).join(" · ")}</p>
      )}

      {editing && edit && (
        <section className="card p-4 space-y-3">
          <div className="flex items-center gap-2"><h3 className="font-semibold">تعديل: {editing.name}</h3><Link href={`/clients/companies/${companyId}?tab=workers`} className="link ms-auto text-sm">إغلاق</Link></div>
          <WorkerForm companyId={companyId} w={editing} />
        </section>
      )}
      {edit && !editing && (
        <div className="grid gap-2 md:grid-cols-2">
          <Collapsible label="إضافة عامل" defaultOpen={workers.length === 0}><WorkerForm companyId={companyId} /></Collapsible>
          <Collapsible label="استيراد من Excel"><WorkerImport companyId={companyId} /></Collapsible>
        </div>
      )}

      <div className="card overflow-x-auto p-0">
        {workers.length === 0 ? <p className="p-8 text-center text-neutral-500">لم تُسجّل عمالة لهذه الشركة بعد.</p> : (
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-xs text-neutral-500">
              <tr>
                <th className="p-3 text-start">العامل</th>
                {WORKER_DOCS.map(([k, l]) => <th key={k} className="p-3 text-start">{l}</th>)}
                <th className="p-3 text-start">الحالة</th><th className="p-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {sorted.map((w) => {
                const st = WORKER_DOCS.map(([k]) => expiryState(w[k], today));
                const needs = TRACKED_STATUSES.includes(w.status) && st.some((x) => x === "expired" || x === "soon");
                return (
                  <tr key={w.id} className={TRACKED_STATUSES.includes(w.status) ? "" : "opacity-60"}>
                    <td className="p-3">
                      <div className="font-semibold">{w.name}</div>
                      <div className="text-xs text-neutral-500">
                        {w.iqamaNumber && <span dir="ltr">{w.iqamaNumber}</span>}{[w.nationality, w.occupation].filter(Boolean).map((x) => ` · ${x}`).join("")}
                      </div>
                    </td>
                    {WORKER_DOCS.map(([k]) => <td key={k} className="p-3"><ExpiryCell date={w[k]} today={today} /></td>)}
                    <td className="p-3"><Badge className={WORKER_STATUS_STYLES[w.status]}>{WORKER_STATUS_LABELS[w.status]}</Badge></td>
                    <td className="p-3">
                      <div className="flex items-center justify-end gap-3 whitespace-nowrap text-xs">
                        {w.openTx.length > 0 ? (
                          <Link href={`/requests/all/${w.openTx[0].id}`} className="link">معاملة جارية</Link>
                        ) : needs && canTx && (
                          <Link href={renewalHref(companyId, w, serviceId, today)} className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"><RefreshCcw size={13} /> معاملة تجديد</Link>
                        )}
                        {edit && <Link href={`/clients/companies/${companyId}?tab=workers&edit=${w.id}`} className="link">تعديل</Link>}
                        {manage && <ConfirmForm action={deleteWorker} fields={{ id: w.id }} confirm={`حذف ${w.name} من سجل العمالة؟`} label="حذف" className="text-rose-600 hover:underline" />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
