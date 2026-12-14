// «اسأل فوزي»: محادثة ببث مباشر (سطر JSON لكل حدث؛ نوع text/event-stream حتى لا يُخزَّن مؤقتاً في الوسيط). المفتاح لا يغادر الخادم.
// الأحداث: {t:"text",v} جزء من الرد | {t:"replace",v} استبدال النص كله | {t:"tool",v} فوزي يبحث | {t:"done",id,left} | {t:"error",v,left}
import type Anthropic from "@anthropic-ai/sdk";
import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { aiEnabled, runFawzi } from "@/lib/ai";
import { db } from "@/lib/db";
import { fawziUsage } from "@/lib/fawzi";
import { chatSystem } from "@/lib/fawzi-chat";
import { fawziIdentity } from "@/lib/fawzi-settings";
import { runTool, toolLabel, toolsFor } from "@/lib/fawzi-tools";
import { detectType } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_TURNS = 16;
const MAX_USER_CHARS = 3000;
const MAX_ASSISTANT_CHARS = 6000;
const MAX_ATTACH = 5 * 1024 * 1024; // 5 ميجا
const MAX_BODY = 8 * 1024 * 1024;

type Turn = { role: "user" | "assistant"; content: string };
type Body = { messages?: Turn[]; path?: string; attachment?: { name?: string; data?: string } | null };

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

export async function POST(req: NextRequest) {
  // نفس الموقع فقط (حماية من الطلبات المزوّرة من مواقع أخرى)
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return json({ error: "طلب غير مسموح" }, 403);
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return json({ error: "انتهت الجلسة، سجّل الدخول مرة أخرى" }, 401);
  if (!aiEnabled()) return json({ error: "المساعد الذكي غير مفعّل" }, 503);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return json({ error: "المرفق أكبر من 5 ميجابايت" }, 413);

  let body: Body;
  try { body = await req.json(); } catch { return json({ error: "طلب غير صحيح" }, 400); }

  const { text: identity, settings } = await fawziIdentity(user.name);
  if (!settings.enabled) return json({ error: "المساعد الذكي موقوف حالياً من مدير النظام" }, 503);

  // تنظيف المحادثة: أدوار صحيحة ومتناوبة، تبدأ وتنتهي برسالة المستخدم، بأطوال محدودة
  let turns: Turn[] = (Array.isArray(body.messages) ? body.messages : []).slice(-MAX_TURNS).flatMap((t) =>
    t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string" && t.content.trim()
      ? [{ role: t.role, content: t.content.trim().slice(0, t.role === "user" ? MAX_USER_CHARS : MAX_ASSISTANT_CHARS) }]
      : [],
  );
  while (turns.length && turns[0].role !== "user") turns = turns.slice(1);
  if (!turns.length || turns[turns.length - 1].role !== "user") return json({ error: "اكتب سؤالك أولاً" }, 400);
  if (turns.some((t, i) => i > 0 && t.role === turns[i - 1].role)) return json({ error: "تعذّر قراءة المحادثة، ابدأ محادثة جديدة" }, 400);

  // المرفق (صورة أو PDF) يُرفق بآخر رسالة فقط، ونتحقق من نوعه من محتواه
  let attach: Anthropic.Beta.Messages.BetaContentBlockParam | null = null;
  if (body.attachment?.data) {
    const buf = Buffer.from(String(body.attachment.data), "base64");
    if (buf.length > MAX_ATTACH) return json({ error: "المرفق أكبر من 5 ميجابايت" }, 413);
    const kind = detectType(buf);
    if (!kind) return json({ error: "نوع المرفق غير مدعوم (PDF أو صورة JPG / PNG / WEBP)" }, 400);
    const data = buf.toString("base64");
    attach = kind.mime === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : { type: "image", source: { type: "base64", media_type: kind.mime as "image/jpeg" | "image/png" | "image/webp", data } };
  }

  const { used, budgetError } = await fawziUsage(user.id);
  if (budgetError) return json({ error: budgetError, left: 0 }, 429);
  if (used >= settings.dailyLimit) return json({ error: `وصلت إلى الحد اليومي (${settings.dailyLimit} طلباً). يتجدد غداً.`, left: 0 }, 429);

  const tools = settings.dataAccess ? toolsFor(user) : [];
  const { system, txId } = await chatSystem(user, String(body.path ?? ""), identity, tools.length > 0);
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = turns.map((t, i) =>
    i === turns.length - 1 && attach ? { role: "user", content: [attach, { type: "text", text: t.content }] } : t,
  );

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (o: unknown) => { try { ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch {} };
      const r = await runFawzi({
        system, messages, tools, signal: req.signal,
        exec: (name, input) => runTool(user, name, input),
        onText: (v) => send({ t: "text", v }),
        onTool: (name) => send({ t: "tool", v: toolLabel(name) }),
        onReplace: (v) => send({ t: "replace", v }),
      });
      const log = await db.txAiLog.create({
        data: {
          transactionId: txId, userId: user.id, mode: attach ? "chat-file" : "chat", ok: r.ok,
          inputTokens: r.inputTokens, outputTokens: r.outputTokens, cacheTokens: r.cacheTokens, tools: r.tools.join(",") || null,
        },
      });
      const left = Math.max(0, settings.dailyLimit - used - 1);
      send(r.ok ? { t: "done", id: log.id, left } : { t: "error", v: r.error, left });
      ctrl.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } });
}
