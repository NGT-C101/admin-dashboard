// «اسأل فوزي»: الاتصال بـ Claude API (على الخادم فقط — المفتاح في متغير البيئة ANTHROPIC_API_KEY ولا يصل للمتصفح أبداً)
import "server-only";
import Anthropic from "@anthropic-ai/sdk";

export const FAWZI_MODEL = "claude-opus-5-5";
/** الحد اليومي لطلبات الموظف الواحد (ضبط التكلفة) */
export const FAWZI_DAILY_LIMIT = 40;

export function aiEnabled() {
  return !!process.env.ANTHROPIC_API_KEY;
}

let client: Anthropic | null = null;
function getClient() {
  client ??= new Anthropic({ maxRetries: 2, timeout: 90_000 });
  return client;
}

export type FawziResult =
  | { ok: true; text: string; inputTokens: number; outputTokens: number }
  | { ok: false; error: string; inputTokens?: number; outputTokens?: number };

export type FawziTurn = { role: "user" | "assistant"; content: string };

/** طلب لفوزي (سؤال واحد أو محادثة كاملة): يعيد النص أو رسالة خطأ عربية مفهومة للموظف */
export async function callFawzi(system: string, user: string | FawziTurn[], opts: { effort?: "low" | "medium"; maxTokens?: number } = {}): Promise<FawziResult> {
  if (!aiEnabled()) return { ok: false, error: "المساعد الذكي غير مفعّل على هذا الخادم" };
  try {
    const res = await getClient().beta.messages.create({
      model: FAWZI_MODEL,
      max_tokens: opts.maxTokens ?? 4000,
      // التحويل التلقائي لنموذج بديل من جهة الخادم عند انشغال النموذج الأساسي
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: opts.effort ?? "low" },
      system,
      messages: typeof user === "string" ? [{ role: "user", content: user }] : user,
    });
    const usage = { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
    if (res.stop_reason === "refusal") return { ok: false, error: "اعتذر فوزي عن الإجابة على هذا الطلب", ...usage };
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
    if (!text) return { ok: false, error: "لم يُرجع فوزي إجابة، حاول مرة أخرى", ...usage };
    const cut = res.stop_reason === "max_tokens" ? "\n\n…(اقتُطع الرد لطوله)" : "";
    return { ok: true, text: text + cut, ...usage };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, error: "مفتاح المساعد الذكي غير صالح — راجع مدير النظام" };
    if (e instanceof Anthropic.PermissionDeniedError) return { ok: false, error: "المفتاح لا يملك صلاحية استخدام النموذج — راجع مدير النظام" };
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: "فوزي مشغول الآن (تجاوز حد الطلبات)، حاول بعد دقيقة" };
    if (e instanceof Anthropic.APIConnectionError) return { ok: false, error: "تعذّر الاتصال بخدمة المساعد الذكي، حاول مرة أخرى" };
    if (e instanceof Anthropic.APIError) {
      if (e.status === 400 && /credit|billing|balance/i.test(e.message)) return { ok: false, error: "رصيد المساعد الذكي نفد — راجع مدير النظام" };
      console.error("[fawzi]", e.status, e.message);
      return { ok: false, error: "حدث خطأ في خدمة المساعد الذكي، حاول مرة أخرى" };
    }
    console.error("[fawzi]", e);
    return { ok: false, error: "حدث خطأ غير متوقع في المساعد الذكي" };
  }
}
