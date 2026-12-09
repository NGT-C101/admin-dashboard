// قواعد الأتمتة: تسميات الأحداث والإجراءات ووصف القاعدة بجملة مقروءة (ملف خالٍ من الخادم ليُستخدم في الواجهة)
import type { RuleAction, RuleTrigger, TxPriority } from "@prisma/client";

export const TRIGGER_LABELS: Record<RuleTrigger, string> = {
  CREATED: "عند إنشاء معاملة",
  STAGE_CHANGED: "عند نقل المعاملة إلى مرحلة",
  OVERDUE: "عند تأخر المعاملة عن موعدها",
  WAITING: "عند بقائها بانتظار العميل",
  CLIENT_UPLOAD: "عند رفع العميل مستنداً",
  CLIENT_DECISION: "عند ردّ العميل على طلب موافقة",
};
export const TRIGGER_TIMED: RuleTrigger[] = ["OVERDUE", "WAITING"];

export const ACTION_LABELS: Record<RuleAction, string> = {
  ASSIGN: "إسنادها إلى موظف",
  SET_PRIORITY: "تغيير الأولوية",
  ADD_PARTICIPANT: "إشراك زميل",
  ADD_STEP: "إضافة خطوة عمل",
  NOTIFY_USER: "إشعار موظف",
  NOTIFY_MANAGER: "إشعار المدير المباشر للمسؤول",
  MOVE_STAGE: "نقلها إلى مرحلة",
};
// الحقول التي يحتاجها كل إجراء
export const ACTION_NEEDS: Record<RuleAction, "user" | "priority" | "text" | "stage" | "note"> = {
  ASSIGN: "user", ADD_PARTICIPANT: "user", NOTIFY_USER: "user",
  SET_PRIORITY: "priority", ADD_STEP: "text", NOTIFY_MANAGER: "note", MOVE_STAGE: "stage",
};

const PRIORITY_AR: Record<TxPriority, string> = { NORMAL: "عادية", HIGH: "مهمة", URGENT: "عاجلة" };
const days = (n: number) => (n === 1 ? "يوماً واحداً" : n === 2 ? "يومين" : n <= 10 ? `${n} أيام` : `${n} يوماً`);

type RuleLike = {
  trigger: RuleTrigger; days: number | null; stageId: string | null; serviceTypeId: string | null; govEntityId: string | null;
  priority: TxPriority | null; action: RuleAction; userId: string | null; value: string | null;
};
type Names = { stages: Map<string, string>; services: Map<string, string>; entities: Map<string, string>; users: Map<string, string> };

// «عند … إذا … ← …» بجملة كاملة تُعرض في قائمة القواعد
export function describeRule(r: RuleLike, n: Names) {
  const when =
    r.trigger === "STAGE_CHANGED" ? `عند نقل المعاملة إلى «${n.stages.get(r.stageId ?? "") ?? "أي مرحلة"}»`
    : r.trigger === "OVERDUE" ? `عند تأخر المعاملة ${days(r.days ?? 1)} عن موعدها`
    : r.trigger === "WAITING" ? `عند بقائها بانتظار العميل ${days(r.days ?? 1)}`
    : TRIGGER_LABELS[r.trigger];
  const ifs = [
    r.serviceTypeId && `الخدمة «${n.services.get(r.serviceTypeId) ?? "—"}»`,
    r.govEntityId && `الجهة «${n.entities.get(r.govEntityId) ?? "—"}»`,
    r.priority && `الأولوية ${PRIORITY_AR[r.priority]}`,
  ].filter(Boolean);
  const user = n.users.get(r.userId ?? "") ?? "—";
  const then =
    r.action === "ASSIGN" ? `أسندها إلى ${user}`
    : r.action === "ADD_PARTICIPANT" ? `أشرك ${user}`
    : r.action === "NOTIFY_USER" ? `أشعر ${user}${r.value ? `: «${r.value}»` : ""}`
    : r.action === "NOTIFY_MANAGER" ? `أشعر المدير المباشر للمسؤول${r.value ? `: «${r.value}»` : ""}`
    : r.action === "SET_PRIORITY" ? `اجعل الأولوية ${PRIORITY_AR[(r.value ?? "NORMAL") as TxPriority] ?? "—"}`
    : r.action === "ADD_STEP" ? `أضف خطوة «${r.value ?? ""}»`
    : `انقلها إلى «${n.stages.get(r.value ?? "") ?? "—"}»`;
  return { when, ifs: ifs.length ? `إذا كانت ${ifs.join(" و")}` : "لكل المعاملات", then };
}
