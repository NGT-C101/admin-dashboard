// بوابة الجودة قبل التسليم: ستة معايير يعتمدها المراجع، مع مؤشرات تلقائية من بيانات المعاملة
export const GATE = [
  { key: "path", label: "اكتمال مسار التنفيذ", hint: "أُنجزت جميع خطوات المسار" },
  { key: "data", label: "صحة البيانات ورقم الطلب", hint: "البيانات مطابقة لمستندات العميل ورقم الطلب على المنصة مسجّل" },
  { key: "gov", label: "معالجة ملاحظات الجهة", hint: "لا توجد ملاحظة رفض أو نواقص من الجهة دون معالجة" },
  { key: "output", label: "المخرجات النهائية", hint: "المخرج مرفوع، وصحيح، وباسم المنشأة الصحيحة" },
  { key: "fees", label: "تسوية الرسوم الحكومية", hint: "سُدّدت الرسوم، وما دفعه المكتب مسجّل للاسترداد" },
  { key: "client", label: "تواصل العميل", hint: "أُبلغ العميل بالتحديثات وبما يلزمه للاستلام" },
] as const;
export type GateKey = (typeof GATE)[number]["key"];
export const GATE_KEYS = GATE.map((g) => g.key) as GateKey[];
export const gateLabel = (k: string) => GATE.find((g) => g.key === k)?.label ?? k;

// مؤشرات تلقائية تُعين المراجع (true = متحقق، false = غير متحقق، null = يُقدَّر يدوياً)
export function gateSignals(t: {
  steps: { doneAt: Date | null }[]; platformRef: string | null; govNotes: { resolvedAt: Date | null }[];
  documents: unknown[]; govFees: unknown; payments: { amount: unknown; payer: string; reimbursedAt: Date | null }[];
  events: { external: boolean }[];
}): Record<GateKey, boolean | null> {
  const paid = t.payments.reduce((s, p) => s + Number(p.amount ?? 0), 0);
  const expected = Number(t.govFees ?? 0);
  return {
    path: t.steps.length ? t.steps.every((s) => s.doneAt) : null,
    data: t.platformRef?.trim() ? true : null,
    gov: !t.govNotes.some((n) => !n.resolvedAt),
    output: t.documents.length > 0,
    fees: expected > 0 || t.payments.length ? paid >= expected : null,
    client: t.events.some((e) => e.external) ? true : null,
  };
}
