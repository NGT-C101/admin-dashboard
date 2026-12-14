// أيقونة كل مرحلة من اسمها (للعرض فقط — المراحل يضيفها مدير النظام بأسماء حرة)
import { BadgeCheck, BookOpenText, CheckCheck, Circle, CircleX, Coins, FileText, Plus, Receipt, Search, UploadCloud, UserCheck, type LucideIcon } from "lucide-react";
import type { StageKind } from "@prisma/client";

const RULES: [RegExp, LucideIcon][] = [
  [/صدر|معتمد/, BadgeCheck],
  [/سداد|رسوم|دفع/, Coins],
  [/مراجعة|الجهة/, Search],
  [/رفع|المنصة/, UploadCloud],
  [/تجهيز|ملف|مستند/, FileText],
  [/عرض سعر|تسعير/, Receipt],
  [/موافقة|العميل/, UserCheck],
  [/دراسة/, BookOpenText],
  [/جديد/, Plus],
];

export function stageIcon(s: { kind: StageKind; name: string }): LucideIcon {
  if (s.kind === "DONE") return CheckCheck;
  if (s.kind === "CANCELLED") return CircleX;
  return RULES.find(([re]) => re.test(s.name))?.[1] ?? Circle;
}
