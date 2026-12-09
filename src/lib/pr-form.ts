// أدوات التحقق المشتركة لنماذج العلاقات العامة
import { z } from "zod";

export const text = (max: number) => z.string().trim().max(max, "النص أطول من المسموح").optional().transform((v) => v || null);
export const reqText = (min: number, max: number, msg: string) => z.string({ message: msg }).trim().min(min, msg).max(max, "النص أطول من المسموح");
export const date = (msg = "يرجى إدخال تاريخ صحيح") => z.string({ message: msg }).regex(/^\d{4}-\d{2}-\d{2}$/, msg).transform((v) => new Date(`${v}T00:00:00Z`));
export const optDate = z.string().optional().transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null));
// «2026-12-01T09:30» أو «2026-12-01» بتوقيت الرياض → Date
export const riyadhDateTime = (msg = "يرجى إدخال التاريخ") => z.string({ message: msg }).regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/, msg)
  .transform((v) => new Date(`${v.length === 10 ? `${v}T00:00` : v}:00+03:00`));
export const optRiyadhDateTime = z.string().optional().transform((v) =>
  v && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(v) ? new Date(`${v.length === 10 ? `${v}T00:00` : v}:00+03:00`) : null);
export const num = (msg: string, max: number, int = false) => z.string().optional().transform((v, ctx) => {
  const s = (v ?? "").replace(/[,٬\s]/g, "").replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > max || (int && !Number.isInteger(n))) { ctx.addIssue({ code: "custom", message: msg }); return z.NEVER; }
  return n;
});
export const url = z.string().trim().max(500).optional().transform((v, ctx) => {
  if (!v) return null;
  const u = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try { new URL(u); return u; } catch { ctx.addIssue({ code: "custom", message: "الرابط غير صحيح" }); return z.NEVER; }
});
export const optEmail = z.string().trim().max(200).optional().transform((v, ctx) => {
  if (!v) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { ctx.addIssue({ code: "custom", message: "البريد الإلكتروني غير صحيح" }); return z.NEVER; }
  return v.toLowerCase();
});
export const optId = z.string().optional().transform((v) => v || null);
