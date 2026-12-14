// أيقونة كل مرحلة من اسمها (للعرض فقط — المراحل يضيفها مدير النظام بأسماء حرة)
import { BookOpenText, Check, CheckCheck, Circle, CircleX, Coins, FileText, Plus, Receipt, Search, UploadCloud, UserCheck, type LucideIcon } from "lucide-react";
import type { StageKind } from "@prisma/client";

const RULES: [RegExp, LucideIcon][] = [
  [/صدر|معتمد/, Check],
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

// لون شارة المرحلة في جدول القائمة حسب معناها (قرار المالك): اعتماد أخضر، سداد كهرماني، مراجعة سماوي،
// رفع بنفسجي، جديد رمادي، تجهيز أزرق — وغير ذلك يبقى على لون المرحلة من الإعدادات
const TONES: [RegExp, string][] = [
  [/صدر|معتمد/, "#16b981"],
  [/سداد|رسوم|دفع/, "#f0a81c"],
  [/مراجعة/, "#1fb6d9"],
  [/رفع|المنصة/, "#8b3dff"],
  [/تجهيز/, "#2f6bff"],
  [/^جديد/, "#7b8799"],
];
export function stageTone(s: { kind: StageKind; name: string }): string | null {
  if (s.kind === "DONE") return "#16b981";
  return TONES.find(([re]) => re.test(s.name))?.[1] ?? null;
}
