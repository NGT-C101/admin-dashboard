"use server";

// سجل الطباعة وحفظ PDF: يُستدعى عند فتح نافذة الطباعة في أي صفحة
import { audit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";

const seen = new Map<string, number>();

export async function logPrint(path: string, title: string) {
  const user = await getCurrentUser();
  if (!user || typeof path !== "string" || !path.startsWith("/")) return;
  const key = `${user.id}:${path}`;
  // نفس الصفحة خلال دقيقة تُحسب مرة واحدة
  if (Date.now() - (seen.get(key) ?? 0) < 60_000) return;
  seen.set(key, Date.now());
  if (seen.size > 2000) seen.delete(seen.keys().next().value!);
  await audit({ action: "PRINT", note: `${String(title).slice(0, 120)} — ${path.slice(0, 160)}` });
}
