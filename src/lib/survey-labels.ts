// نصوص أسئلة استبيان الرضا (ملف عادي بدون server-only لأن مكونات العميل تستخدمه)
// الأسئلة (الفصحى) — تُعرض كما هي في الصفحة العامة وفي التفاصيل
export const QUESTIONS = [
  { key: "overall", label: "ما مدى رضاكم بشكل عام عن الخدمة المقدمة؟" },
  { key: "speed", label: "سرعة إنجاز المعاملة" },
  { key: "communication", label: "التواصل والتعامل من فريق العمل" },
  { key: "quality", label: "جودة الخدمة ودقتها" },
] as const;
export type ScoreKey = (typeof QUESTIONS)[number]["key"];
export const SCORE_TEXT = ["", "غير راضٍ إطلاقاً", "غير راضٍ", "محايد", "راضٍ", "راضٍ جداً"];
export const NPS_QUESTION = "ما مدى احتمال أن توصوا بنا لأصدقائكم أو شركائكم؟";

