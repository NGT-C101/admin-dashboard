"use client";

import { useState } from "react";
import type { OrgOption } from "@/lib/org";

// اختيار القسم الإداري ثم الإدارة داخله (ملف الموظف). القيمة القديمة غير الموجودة في القائمة تبقى ظاهرة حتى لا تضيع
export default function OrgPicker({ org, department, unitId }: { org: OrgOption[]; department?: string | null; unitId?: string | null }) {
  const [dept, setDept] = useState(department ?? "");
  const [unit, setUnit] = useState(unitId ?? "");
  const legacy = dept && !org.some((s) => s.name === dept) ? dept : null;
  const units = org.find((s) => s.name === dept)?.units ?? [];
  return (
    <>
      <label className="block space-y-1">
        <span className="text-sm text-neutral-600">القسم الإداري</span>
        <select name="orgDepartment" value={dept} onChange={(e) => { setDept(e.target.value); setUnit(""); }} className="input">
          <option value="">—</option>
          {legacy && <option value={legacy}>{legacy} (غير موجود في الأقسام)</option>}
          {org.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
        </select>
      </label>
      <label className="block space-y-1">
        <span className="text-sm text-neutral-600">الإدارة</span>
        <select name="orgUnitId" value={unit} onChange={(e) => setUnit(e.target.value)} className="input" disabled={units.length === 0}>
          <option value="">{units.length ? "—" : "لا توجد إدارات لهذا القسم"}</option>
          {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </label>
    </>
  );
}
