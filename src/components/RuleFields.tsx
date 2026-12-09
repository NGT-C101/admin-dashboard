"use client";

// حقول قاعدة الأتمتة: تظهر الحقول المطلوبة فقط حسب الحدث والإجراء المختارين
import type { RuleAction, RuleTrigger, TxPriority } from "@prisma/client";
import { useState } from "react";
import { ACTION_LABELS, ACTION_NEEDS, TRIGGER_LABELS } from "@/lib/tx-rule-labels";

type Opt = { id: string; name: string };
export type RuleValue = {
  id: string; name: string; trigger: RuleTrigger; days: number | null; stageId: string | null; serviceTypeId: string | null;
  govEntityId: string | null; priority: TxPriority | null; action: RuleAction; userId: string | null; value: string | null;
};
const PR: [TxPriority, string][] = [["NORMAL", "عادية"], ["HIGH", "مهمة"], ["URGENT", "عاجلة"]];

export default function RuleFields({ r, stages, services, entities, users }: { r?: RuleValue; stages: Opt[]; services: Opt[]; entities: Opt[]; users: Opt[] }) {
  const [trigger, setTrigger] = useState<RuleTrigger>(r?.trigger ?? "CREATED");
  const [action, setAction] = useState<RuleAction>(r?.action ?? "NOTIFY_USER");
  const need = ACTION_NEEDS[action];
  const sel = (name: string, list: Opt[], def: string | null | undefined, empty: string) => (
    <select name={name} defaultValue={def ?? ""} className="input">
      <option value="">{empty}</option>
      {list.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  );
  const box = "rounded-lg border border-white/10 p-3 space-y-3";
  const lbl = "block space-y-1 text-sm";
  return (
    <div className="space-y-3">
      {r && <input type="hidden" name="id" value={r.id} />}
      <label className={lbl}><span className="text-neutral-600">اسم القاعدة *</span>
        <input name="name" required maxLength={80} defaultValue={r?.name} placeholder="مثال: معاملات وزارة التجارة لخالد" className="input" />
      </label>
      <div className={box}>
        <p className="text-sm font-semibold text-gold-500">١. عند…</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <select name="trigger" value={trigger} onChange={(e) => setTrigger(e.target.value as RuleTrigger)} className="input">
            {Object.entries(TRIGGER_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {trigger === "STAGE_CHANGED" && sel("stageId", stages, r?.stageId, "أي مرحلة")}
          {(trigger === "OVERDUE" || trigger === "WAITING") && (
            <label className="flex items-center gap-2 text-sm">لمدة
              <input name="days" type="number" min={1} max={365} required defaultValue={r?.days ?? 2} className="input w-24" dir="ltr" /> يوم أو أكثر
            </label>
          )}
        </div>
      </div>
      <div className={box}>
        <p className="text-sm font-semibold text-gold-500">٢. إذا كانت… <span className="font-normal text-neutral-500">(اتركها فارغة لتنطبق على كل المعاملات)</span></p>
        <div className="grid gap-3 sm:grid-cols-3">
          {sel("serviceTypeId", services, r?.serviceTypeId, "أي خدمة")}
          {sel("govEntityId", entities, r?.govEntityId, "أي جهة")}
          <select name="priority" defaultValue={r?.priority ?? ""} className="input">
            <option value="">أي أولوية</option>
            {PR.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </div>
      <div className={box}>
        <p className="text-sm font-semibold text-gold-500">٣. نفّذ…</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <select name="action" value={action} onChange={(e) => setAction(e.target.value as RuleAction)} className="input">
            {Object.entries(ACTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {need === "user" && sel("userId", users, r?.userId, "اختر الموظف")}
          {need === "priority" && (
            <select name="priorityValue" defaultValue={r?.action === "SET_PRIORITY" ? r.value ?? "" : "HIGH"} className="input">
              {PR.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}
          {need === "text" && <input name="text" maxLength={200} defaultValue={r?.action === "ADD_STEP" ? r.value ?? "" : ""} placeholder="عنوان الخطوة" className="input" />}
          {need === "stage" && sel("targetStageId", stages, r?.action === "MOVE_STAGE" ? r.value : null, "المرحلة المقصودة")}
          {(action === "NOTIFY_USER" || action === "NOTIFY_MANAGER") && (
            <input name="note" maxLength={200} defaultValue={r?.action === action ? r.value ?? "" : ""} placeholder="نص الإشعار (اختياري)" className="input sm:col-span-2" />
          )}
        </div>
      </div>
    </div>
  );
}
