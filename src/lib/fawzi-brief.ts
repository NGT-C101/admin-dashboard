// «ملخص فوزي الصباحي»: إشعار لكل موظف صباح أيام العمل بأولويات يومه (من التذكيرات اليومية، مرة واحدة لكل موظف في اليوم)
import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { aiEnabled, callFawzi } from "@/lib/ai";
import { db } from "@/lib/db";
import { FAWZI_RULES, fawziBudgetError } from "@/lib/fawzi";
import { getFawziSettings } from "@/lib/fawzi-settings";
import { myDayData } from "@/lib/fawzi-tools";
import { notify } from "@/lib/notifications";
import { isWeekend } from "@/lib/time";

const MAX_BODY = 290; // حد نص الإشعار 300 حرف

async function users(): Promise<CurrentUser[]> {
  const rows = await db.user.findMany({
    where: { active: true },
    select: { id: true, name: true, email: true, role: true, mustChangePassword: true, permissions: { select: { section: true, level: true } }, employee: { select: { id: true } } },
  });
  return rows.map((u) => ({
    id: u.id, name: u.name, email: u.email, role: u.role, mustChangePassword: u.mustChangePassword, isAdmin: u.role === "ADMIN",
    perms: Object.fromEntries(u.permissions.map((p) => [p.section, p.level])), employeeId: u.employee?.id ?? null,
    sid: null, twoFactor: false,
  }));
}

const first = (name: string) => name.split(" ")[0];

// النص البديل بلا ذكاء اصطناعي (إن تعذّر الاتصال أو كان فوزي موقوفاً)
function plain(u: CurrentUser, n: Awaited<ReturnType<typeof myDayData>>["n"]) {
  const parts = [
    n.overdue && `${n.overdue} متأخرة — ابدأ بها`,
    n.accept && `${n.accept} بانتظار استلامك`,
    n.soon && `${n.soon} مستحقة خلال 7 أيام`,
    n.leaves && `${n.leaves} طلب إجازة ينتظر قرارك`,
  ].filter(Boolean);
  return `صباح الخير ${first(u.name)}، لديك ${n.open === 1 ? "معاملة جارية واحدة" : `${n.open} معاملات جارية`}${parts.length ? `: ${parts.join("، ")}` : ""}.`;
}

/** يُستدعى من التذكيرات اليومية — يعيد عدد الملخصات المرسلة */
export async function morningBriefs(today: Date, once: (key: string) => Promise<boolean>, dayKey: string) {
  const s = await getFawziSettings();
  if (!s.morningBrief || isWeekend(today)) return 0;
  const ai = aiEnabled() && s.enabled && !(await fawziBudgetError()); // بعد بلوغ السقف الشهري يُرسل الملخص الثابت بلا مساعد
  let sent = 0;
  for (const u of await users()) {
    try {
      const d = await myDayData(u);
      if (!d.n.open && !d.n.accept && !d.n.leaves) continue; // لا شيء يستحق الإشعار
      if (!(await once(`fawzi-brief:${u.id}:${dayKey}`))) continue;
      let body = plain(u, d.n);
      if (ai) {
        const r = await callFawzi(
          `أنت «فوزي»، المساعد الذكي لموظفي مكتب خدمات حكومية وتعقيب. تكتب ملخصاً صباحياً قصيراً جداً يظهر كإشعار.\n${FAWZI_RULES}`,
          `<tx>\n${d.text}\n</tx>\n\nاكتب للموظف «${first(u.name)}» ملخصاً صباحياً في سطرين أو ثلاثة (أقل من 40 كلمة وأقل من 250 حرفاً): ابدأ بـ «صباح الخير ${first(u.name)}»، ثم أهم أولوية اليوم بالاسم ورقم المعاملة (المتأخرة أولاً ثم ما ينتظر استلامه ثم الأقرب موعداً)، ثم العدد الإجمالي. بلا روابط ولا نقاط.`,
          { effort: "low", maxTokens: 400 },
        );
        await db.txAiLog.create({ data: { userId: u.id, mode: "brief", inputTokens: r.inputTokens ?? 0, outputTokens: r.outputTokens ?? 0, ok: r.ok } });
        if (r.ok && r.text.length <= MAX_BODY + 40) body = r.text.replace(/\s*\n\s*/g, " ").slice(0, MAX_BODY);
      }
      await notify({ to: [u.id], kind: "TRANSACTION", title: "☀️ ملخصك الصباحي من فوزي", body, href: "/requests/today" });
      sent++;
    } catch (e) {
      console.error("fawzi brief failed", u.id, e);
    }
  }
  return sent;
}
