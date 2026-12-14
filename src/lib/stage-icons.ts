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
  [/دراسة/, "#14b8a6"],
  [/عرض سعر|تسعير/, "#c9a45c"],
  [/موافقة|العميل/, "#e24d8b"],
];
export function stageTone(s: { kind: StageKind; name: string }): string | null {
  if (s.kind === "DONE") return "#16b981";
  return TONES.find(([re]) => re.test(s.name))?.[1] ?? null;
}

// اللون الموحّد للمرحلة في كل صفحات المعاملات (هوية الكحلي والذهبي):
// لون المعنى أولًا، وإلا لون الإعدادات ما لم يكن أزرق ساطعًا، وإلا رمادي هادئ
const BRIGHT_BLUES = new Set(["#0284c7", "#2563eb", "#4f46e5"]);
export function stageHex(s: { kind: StageKind; name: string }, configured?: string | null): string {
  const t = stageTone(s);
  if (t) return t;
  if (s.kind === "CANCELLED") return "#64748b";
  return configured && !BRIGHT_BLUES.has(configured) ? configured : "#7b8799";
}
