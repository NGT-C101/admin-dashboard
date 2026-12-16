"use client";

// اختيار الوجهة: القسم ← الإدارة ← الموظف (اختياري)، مع الانشغال والغياب اليوم وتمييز المدير
import { useState } from "react";
import { Field } from "@/components/ui/Field";
import type { DirSection } from "@/lib/handoff-labels";

const loadAr = (n: number) => (n === 0 ? "بلا مهام" : n === 1 ? "مهمة واحدة" : n === 2 ? "مهمتان" : n <= 10 ? `${n} مهام` : `${n} مهمة`);

export default function HandoffPicker({ sections, kind, excludeUserId, sectionId: s0 = "", unitId: u0 = "" }: {
  sections: DirSection[];
  kind: "TRANSFER" | "REQUEST";
  excludeUserId?: string | null;
  sectionId?: string; unitId?: string;
}) {
  const [sectionId, setSection] = useState(s0);
  const [unitId, setUnit] = useState(u0);
  const [assigneeId, setAssignee] = useState("");
  const sec = sections.find((s) => s.id === sectionId);
  const members = (sec?.members ?? []).filter((m) => !unitId || m.unitId === unitId);
  const picked = members.find((m) => m.userId === assigneeId);

  return (
    <div className="space-y-3">
      <Field label="القسم *">
        <select name="sectionId" required value={sectionId} onChange={(e) => { setSection(e.target.value); setUnit(""); setAssignee(""); }} className="input">
          <option value="" disabled>اختر القسم</option>
          {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Field>
      {sec && sec.units.length > 0 && (
        <Field label="الإدارة">
          <select name="unitId" value={unitId} onChange={(e) => { setUnit(e.target.value); setAssignee(""); }} className="input">
            <option value="">القسم كله</option>
            {sec.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
      )}
      {sec && (
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-sm font-medium">الموظف</legend>
          <label className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm ${!assigneeId ? "border-gold-500 bg-gold-50" : "border-neutral-200"}`}>
            <input type="radio" name="assigneeId" value="" checked={!assigneeId} onChange={() => setAssignee("")} />
            <span><b>وارد {sec.units.find((u) => u.id === unitId)?.name ?? `قسم ${sec.name}`}</b><span className="block text-xs text-neutral-500">يستلمه أحد الأعضاء أو يوجّهه المدير</span></span>
          </label>
          <div className="max-h-64 space-y-1.5 overflow-y-auto">
            {members.length === 0 && <div className="rounded-lg bg-neutral-50 p-2 text-xs text-neutral-500">لا يوجد موظفون مسجّلون في هذه الإدارة — حدّد إدارة كل موظف من ملفه.</div>}
            {members.map((m, i) => {
              const off = !m.userId || m.userId === excludeUserId || (kind === "TRANSFER" && !m.canTake);
              const why = !m.userId ? "بلا حساب على المنصة" : m.userId === excludeUserId ? "المسؤول الحالي" : kind === "TRANSFER" && !m.canTake ? "لا يعمل على المعاملات — استخدم الطلب الداخلي" : null;
              return (
                <label key={m.userId ?? `x${i}`} className={`flex items-center gap-2 rounded-lg border p-2 text-sm ${off ? "cursor-not-allowed border-neutral-100 opacity-55" : "cursor-pointer border-neutral-200"} ${assigneeId && assigneeId === m.userId ? "border-gold-500 bg-gold-50" : ""}`}>
                  <input type="radio" name="assigneeId" value={m.userId ?? ""} disabled={off} checked={!!m.userId && assigneeId === m.userId} onChange={() => setAssignee(m.userId ?? "")} />
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">{m.name}</span>{m.manager && <span className="ms-1 rounded bg-navy-50 px-1.5 text-[11px] text-navy-700">مدير</span>}
                    <span className="block truncate text-xs text-neutral-500">{m.jobTitle}{why ? ` — ${why}` : ""}</span>
                  </span>
                  {m.userId && (
                    <span className="shrink-0 text-end text-[11px]">
                      <span className="block text-neutral-600">{loadAr(m.open)}</span>
                      {m.away && <span className="block font-semibold text-rose-700">غائب اليوم</span>}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
          {picked?.away && <div role="status" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{picked.name} غائب اليوم — يُفضّل الإسناد لوارد الإدارة أو لزميل حاضر.</div>}
          {kind === "REQUEST" && sec.days && <div className="text-xs text-neutral-500">مهلة رد القسم: {sec.days} {sec.days <= 10 ? "أيام عمل" : "يوم عمل"} (إن لم تحدد موعداً)</div>}
        </fieldset>
      )}
    </div>
  );
}
