// التحقق من إجابات استبيان الرضا (مشترك بين الرابط العام والتسجيل الهاتفي)
import { z } from "zod";

const optScore = z.string().optional().transform((v) => (v && /^[1-5]$/.test(v) ? Number(v) : null));

export const answerSchema = z.object({
  overall: z.string({ message: "يرجى اختيار مدى الرضا العام" }).regex(/^[1-5]$/, "يرجى اختيار مدى الرضا العام").transform(Number),
  speed: optScore,
  communication: optScore,
  quality: optScore,
  nps: z.string().optional().transform((v) => (v && /^(10|[0-9])$/.test(v) ? Number(v) : null)),
  comment: z.string().trim().max(1500, "الملاحظات طويلة جداً").optional().transform((v) => v || null),
  wantsContact: z.string().optional().transform((v) => v === "on"),
});
