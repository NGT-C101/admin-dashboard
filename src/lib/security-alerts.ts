// تنبيه مديري النظام عند محاولات الدخول الخاطئة المتكررة (قفل حساب أو حظر جهاز)
// النص عام بلا أسماء — التفاصيل في سجل التدقيق
import "server-only";
import { db } from "./db";
import { notify } from "./notifications";

export async function alertAdmins(kind: "account" | "device", lockedUserId?: string) {
  try {
    const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
    // صاحب الحساب المقفول لا يُنبَّه هنا (لو كان مديراً فسيعرف من شاشة الدخول)
    const to = admins.map((a) => a.id).filter((id) => id !== lockedUserId);
    await notify({
      to, actorId: null, kind: "SECURITY",
      href: kind === "account" ? "/settings/audit?action=LOCKED" : "/settings/audit?action=LOGIN_FAILED",
      title: kind === "account" ? "قُفل حساب مؤقتاً بسبب محاولات دخول خاطئة متكررة" : "محاولات دخول خاطئة كثيرة من جهاز واحد — حُظر مؤقتاً",
      body: "راجع سجل التدقيق للتفاصيل. لو لم تكن المحاولات من أحد الفريق فقد تكون محاولة اختراق.",
    });
  } catch (e) {
    console.error("security alert failed", e);
  }
}
