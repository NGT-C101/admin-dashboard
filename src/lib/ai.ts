// «اسأل فوزي»: الاتصال بـ Claude API (على الخادم فقط — المفتاح في متغير البيئة ANTHROPIC_API_KEY ولا يصل للمتصفح أبداً)
import "server-only";
import Anthropic from "@anthropic-ai/sdk";

export const FAWZI_MODEL = "claude-opus-5-5";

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
    return { ok: false, error: errorText(e) };
  }
}

/** ترجمة أخطاء الـ API لرسائل عربية مفهومة للموظف */
export function errorText(e: unknown) {
  if (e instanceof Anthropic.APIUserAbortError) return "أُوقف الرد";
  if (e instanceof Anthropic.AuthenticationError) return "مفتاح المساعد الذكي غير صالح — راجع مدير النظام";
  if (e instanceof Anthropic.PermissionDeniedError) return "المفتاح لا يملك صلاحية استخدام النموذج — راجع مدير النظام";
  if (e instanceof Anthropic.RateLimitError) return "فوزي مشغول الآن (تجاوز حد الطلبات)، حاول بعد دقيقة";
  if (e instanceof Anthropic.APIConnectionError) return "تعذّر الاتصال بخدمة المساعد الذكي، حاول مرة أخرى";
  if (e instanceof Anthropic.APIError) {
    if (e.status === 400 && /credit|billing|balance/i.test(e.message)) return "رصيد المساعد الذكي نفد — راجع مدير النظام";
    if (e.status === 413) return "المرفق أكبر من المسموح";
    console.error("[fawzi]", e.status, e.message);
    return "حدث خطأ في خدمة المساعد الذكي، حاول مرة أخرى";
  }
  console.error("[fawzi]", e);
  return "حدث خطأ غير متوقع في المساعد الذكي";
}

type BetaParam = Anthropic.Beta.Messages.BetaMessageParam;
type BetaTool = Anthropic.Beta.Messages.BetaTool;
export type FawziRun = { ok: boolean; error?: string; inputTokens: number; outputTokens: number; cacheTokens: number; tools: string[] };

/**
 * محادثة فوزي ببث مباشر للرد مع حلقة أدوات (قراءة فقط): يبث النص أولاً بأول عبر onText،
 * وعند طلب أداة يبلّغ onTool وينفّذها عبر exec ثم يكمل — بحد أقصى maxSteps خطوات.
 */
export async function runFawzi(o: {
  system: string; messages: BetaParam[]; tools: BetaTool[];
  exec: (name: string, input: unknown) => Promise<{ text: string; error?: boolean }>;
  onText: (t: string) => void; onTool: (name: string) => void;
  /** استبدال كل النص المعروض (عند اختلاف الرد النهائي عما بُثّ، مثل التحويل لنموذج بديل أثناء الرد) */
  onReplace: (all: string) => void;
  signal?: AbortSignal; maxSteps?: number; maxTokens?: number;
}): Promise<FawziRun> {
  const run: FawziRun = { ok: false, inputTokens: 0, outputTokens: 0, cacheTokens: 0, tools: [] };
  if (!aiEnabled()) return { ...run, error: "المساعد الذكي غير مفعّل على هذا الخادم" };
  const messages = [...o.messages];
  let total = ""; // كل ما يراه المستخدم حتى الآن
  let streamed = ""; // ما بُثّ في الخطوة الحالية
  let gap = false, nudged = false, lastTool = "";
  const trace: string[] = []; // تشخيص بلا محتوى: مسار الخطوات فقط
  const emit = (t: string) => { total += t; o.onText(t); };
  const onText = (t: string) => {
    if (gap && total) emit("\n\n");
    gap = false; streamed += t; emit(t);
  };
  const done = (r: Partial<FawziRun>) => {
    console.info("[fawzi]", trace.join(" → "), `len=${total.length}`);
    return { ...run, ...r };
  };
  try {
    for (let step = 0; step < (o.maxSteps ?? 6); step++) {
      streamed = "";
      const stream = getClient().beta.messages.stream({
        model: FAWZI_MODEL,
        max_tokens: o.maxTokens ?? 6000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" }, // الخطوات المتتالية تعيد نفس البداية: تُقرأ من الذاكرة المؤقتة بسعر أقل
        system: o.system,
        ...(o.tools.length ? { tools: o.tools } : {}),
        messages,
      }, { signal: o.signal });
      stream.on("text", onText);
      const msg = await stream.finalMessage();
      run.inputTokens += msg.usage.input_tokens + (msg.usage.cache_creation_input_tokens ?? 0);
      run.cacheTokens += msg.usage.cache_read_input_tokens ?? 0;
      run.outputTokens += msg.usage.output_tokens;

      // النص النهائي للخطوة هو المرجع: إن اختلف عما بُثّ (نموذج بديل أكمل الرد مثلاً) نصحّح المعروض
      const final = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      if (final !== streamed) {
        if (final.startsWith(streamed)) emit(final.slice(streamed.length));
        else { total = total.slice(0, total.length - streamed.length) + final; o.onReplace(total); }
        trace.push(`(fix ${streamed.length}→${final.length})`);
      }
      const calls = msg.content.filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use");
      trace.push(`${msg.stop_reason}${msg.model !== FAWZI_MODEL ? `@${msg.model}` : ""}${calls.length ? `[${calls.map((c) => c.name).join(",")}]` : ""}:${final.length}`);

      if (msg.stop_reason === "refusal") return done({ error: "اعتذر فوزي عن الإجابة على هذا الطلب" });
      if (msg.stop_reason === "max_tokens") {
        if (calls.length) return done({ error: "الطلب أكبر من اللازم، جرّب سؤالاً أضيق" });
        emit("\n\n…(اقتُطع الرد لطوله)");
        return done({ ok: true });
      }
      if (msg.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: msg.content }); continue; }

      if (msg.stop_reason !== "tool_use" || !calls.length) {
        // توقف بعد البحث دون أن يعرض النتائج (رد فارغ، أو جملة تمهيدية تنتهي بـ «:»): نطلب منه مرة واحدة أن يكمل
        const hanging = !final.trim() || /[:：]\s*$/.test(final);
        if (hanging && run.tools.length && !nudged) {
          nudged = true; trace.push("nudge");
          const ask = { type: "text" as const, text: "أكمل إجابتك للمستخدم الآن كاملةً بناءً على نتائج الأدوات أعلاه، واعرض البيانات نفسها." };
          if (final.trim()) {
            messages.push({ role: "assistant", content: msg.content }, { role: "user", content: [ask] });
          } else {
            const last = messages[messages.length - 1];
            if (last?.role === "user" && Array.isArray(last.content)) messages[messages.length - 1] = { role: "user", content: [...last.content, ask] };
            else messages.push({ role: "user", content: [ask] });
          }
          gap = gap || !!final.trim();
          continue;
        }
        // شبكة أمان أخيرة: نعرض نتيجة البحث نفسها حتى لا يبقى المستخدم بلا بيانات
        if (hanging && lastTool) { emit(`${total ? "\n" : ""}${lastTool.slice(0, 3000)}`); trace.push("raw"); }
        return done(total ? { ok: true } : { error: "لم يُرجع فوزي إجابة، حاول مرة أخرى" });
      }

      messages.push({ role: "assistant", content: msg.content });
      const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
      for (const c of calls) {
        o.onTool(c.name);
        if (!run.tools.includes(c.name)) run.tools.push(c.name);
        const r = await o.exec(c.name, c.input);
        if (!r.error) lastTool = r.text;
        results.push({ type: "tool_result", tool_use_id: c.id, content: r.text, ...(r.error ? { is_error: true } : {}) });
      }
      messages.push({ role: "user", content: results });
      gap = true;
    }
    emit("\n\n…(توقف فوزي بعد عدة خطوات بحث؛ جرّب سؤالاً أضيق)");
    return done({ ok: true });
  } catch (e) {
    trace.push(`error:${e instanceof Anthropic.APIError ? e.status : (e as Error).name}`);
    return done({ error: errorText(e) });
  }
}
