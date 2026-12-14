// إعدادات «اسأل فوزي» واستخدامه وتكلفته (مدير النظام فقط)
import { Bot } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireAdmin } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { db } from "@/lib/db";
import { MAX_INSTRUCTIONS, getFawziSettings, officeName } from "@/lib/fawzi-settings";
import { toolLabel } from "@/lib/fawzi-tools";
import { DAY_MS } from "@/lib/time";
import { saveFawzi } from "./actions";

import Link from "next/link";
import { costUsd as cost, riyadhMonthStart } from "@/lib/fawzi-cost";

const usd = (v: number) => `$${v < 0.01 && v > 0 ? "<0.01" : v.toFixed(2)}`;
const sar = (v: number) => `${(v * 3.75).toFixed(2)} ر.س`;
const MODES: Record<string, string> = { brief: "الملخص الصباحي", delay: "تحليل تأخير معاملة", "complaint-reply": "مسودة رد على شكوى", "complaint-cause": "تحليل شكوى", chat: "محادثة", "chat-file": "محادثة بمرفق", summary: "تلخيص معاملة", reply: "مسودة رد للعميل", gov: "شرح ملاحظة الجهة", ask: "سؤال عن معاملة", precheck: "قبل ما تقدّم", letter: "صياغة خطاب", "letter-route": "إحالة خطاب وارد", "client-brief": "ملخص عميل قبل المكالمة", minutes: "تنظيم محضر", followups: "رسائل متابعة جماعية", "weekly-report": "قراءة التقرير الأسبوعي", advisor: "رأي المستشار في ملف عميل" };

export default async function FawziSettingsPage() {
  await requireAdmin();
  const [s, office] = await Promise.all([getFawziSettings(), officeName()]);
  const since = new Date(Date.now() - 30 * DAY_MS);
  const dayStart = new Date(Date.now() - ((Date.now() + 3 * 3600_000) % 86400_000));
  const logs = await db.txAiLog.findMany({
    where: { createdAt: { gte: since } },
    select: { userId: true, mode: true, inputTokens: true, outputTokens: true, cacheTokens: true, tools: true, rating: true, ok: true, createdAt: true },
  });
  const users = await db.user.findMany({ where: { id: { in: [...new Set(logs.map((l) => l.userId))] } }, select: { id: true, name: true } });

  const sum = (ls: typeof logs) => ls.reduce((a, l) => ({ n: a.n + 1, i: a.i + l.inputTokens, c: a.c + l.cacheTokens, o: a.o + l.outputTokens, up: a.up + (l.rating === 1 ? 1 : 0), down: a.down + (l.rating === -1 ? 1 : 0), fail: a.fail + (l.ok ? 0 : 1) }), { n: 0, i: 0, c: 0, o: 0, up: 0, down: 0, fail: 0 });
  const all = sum(logs);
  const today = sum(logs.filter((l) => l.createdAt >= dayStart));
  const perUser = users.map((u) => ({ u, ...sum(logs.filter((l) => l.userId === u.id)) })).sort((a, b) => b.n - a.n);
  const modes = Object.entries(logs.reduce<Record<string, number>>((m, l) => ({ ...m, [l.mode]: (m[l.mode] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const tools = Object.entries(logs.flatMap((l) => l.tools?.split(",") ?? []).reduce<Record<string, number>>((m, t) => ({ ...m, [t]: (m[t] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const rated = all.up + all.down;
  const monthStart = riyadhMonthStart();
  const month = await db.txAiLog.aggregate({ where: { createdAt: { gte: monthStart } }, _sum: { inputTokens: true, cacheTokens: true, outputTokens: true } });
  const monthSar = cost(month._sum.inputTokens ?? 0, month._sum.cacheTokens ?? 0, month._sum.outputTokens ?? 0) * 3.75;
  const topModes = (uid: string) => Object.entries(logs.filter((l) => l.userId === uid).reduce<Record<string, number>>((m, l) => ({ ...m, [l.mode]: (m[l.mode] ?? 0) + 1 }), {}))
    .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m, n]) => `${MODES[m] ?? m} (${n})`).join("، ");

  return (
    <div className="space-y-6">
      <PageHeader title="اسأل فوزي — المساعد الذكي" crumbs={[{ label: "الإعدادات" }, { label: "اسأل فوزي" }]}
        actions={<Link href="/fawzi-guide" className="btn-secondary !py-1.5">متى أستخدم فوزي؟</Link>} />

      {!aiEnabled() && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800 ring-1 ring-amber-200">
          مفتاح Claude API غير موجود على الخادم، لذلك فوزي مخفي عن الجميع. يُضاف المفتاح في ملف ‎.env‎ على الخادم باسم ANTHROPIC_API_KEY.
        </p>
      )}

      {s.monthlyCapSar > 0 && (
        <div className={`rounded-xl p-3 text-sm ring-1 ${monthSar >= s.monthlyCapSar ? "bg-red-50 text-red-800 ring-red-200" : "bg-neutral-50 text-neutral-700 ring-neutral-200"}`}>
          <div className="flex flex-wrap justify-between gap-2">
            <span>تكلفة هذا الشهر التقريبية: <b className="tabular-nums">{monthSar.toFixed(2)}</b> من سقف <b className="tabular-nums">{s.monthlyCapSar}</b> ر.س</span>
            {monthSar >= s.monthlyCapSar && <b>فوزي متوقف للجميع حتى بداية الشهر القادم</b>}
          </div>
          <div className="mt-2 h-2 rounded-full bg-neutral-200"><div className={`h-2 rounded-full ${monthSar >= s.monthlyCapSar * 0.8 ? "bg-red-500" : "bg-brand-500"}`} style={{ width: `${Math.min(100, (monthSar / s.monthlyCapSar) * 100)}%` }} /></div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-4">
        {[
          ["طلبات اليوم", String(today.n), usd(cost(today.i, today.c, today.o))],
          ["طلبات آخر 30 يوماً", String(all.n), `${usd(cost(all.i, all.c, all.o))} ≈ ${sar(cost(all.i, all.c, all.o))}`],
          ["رضا المستخدمين", rated ? `${Math.round((all.up / rated) * 100)}%` : "—", rated ? `${all.up} 👍 · ${all.down} 👎` : "لا تقييمات بعد"],
          ["طلبات لم تكتمل", String(all.fail), "رفض، خطأ، أو إيقاف من المستخدم"],
        ].map(([label, value, sub]) => (
          <div key={label} className="card p-4">
            <div className="text-xs text-neutral-500">{label}</div>
            <div className="mt-1 text-2xl font-bold">{value}</div>
            <div className="mt-1 text-xs text-neutral-500">{sub}</div>
          </div>
        ))}
      </div>

      <div className="card p-5">
        <h2 className="flex items-center gap-2 text-base font-bold"><Bot size={18} /> الإعدادات</h2>
        <ActionForm action={saveFawzi} submitLabel="حفظ الإعدادات" resetOnSuccess={false}>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={s.enabled} className="size-4" /> فوزي مفعّل لجميع المستخدمين</label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="dataAccess" defaultChecked={s.dataAccess} className="mt-1 size-4" />
            <span>السماح لفوزي بالبحث في بيانات المنصة (المعاملات، العملاء، يوم الموظف، الإجازات) — قراءة فقط، وكل مستخدم يرى عبره ما يراه بصلاحياته فقط، ولا تُرسل أرقام الهواتف أو الهويات أو الرواتب.</span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="morningBrief" defaultChecked={s.morningBrief} className="mt-1 size-4" />
            <span>الملخص الصباحي: إشعار لكل موظف بعد الساعة 8 صباحاً في أيام العمل بأولويات يومه (المتأخرة، ما ينتظر استلامه، المستحقة قريباً، طلبات الإجازة). لا يُرسل لمن ليس لديه شيء، ولا يُحسب من حده اليومي.</span>
          </label>
          <Field label="الحد اليومي لكل موظف (عدد الطلبات)">
            <input name="dailyLimit" type="number" min={1} max={500} required defaultValue={s.dailyLimit} className="input sm:max-w-40" />
          </Field>
          <Field label="السقف الشهري للتكلفة التقريبية بالريال (0 = بلا سقف)">
            <input name="monthlyCapSar" type="number" min={0} step="any" defaultValue={s.monthlyCapSar} className="input sm:max-w-40" />
          </Field>
          <p className="-mt-2 text-xs text-neutral-500">عند بلوغه يتوقف فوزي للجميع حتى بداية الشهر التالي (الملخص الصباحي يُرسل بنص ثابت). تكلفة هذا الشهر حتى الآن ≈ {monthSar.toFixed(2)} ر.س.</p>
          <Field label={`تعليمات المكتب الخاصة لفوزي (اختياري، حتى ${MAX_INSTRUCTIONS} حرف)`}>
            <textarea name="instructions" rows={6} maxLength={MAX_INSTRUCTIONS} defaultValue={s.instructions} className="input"
              placeholder={"أمثلة:\n- خاطب العملاء بـ «عميلنا العزيز».\n- لا تذكر أي مدة إنجاز للعميل قبل اعتمادها من مدير الحساب.\n- أوقات العمل من الأحد إلى الخميس 8 صباحاً حتى 5 مساءً."} />
          </Field>
          <p className="text-xs text-neutral-500">يوقّع فوزي الرسائل باسم المكتب «{office}» (من بيانات المنشأة) واسم الموظف الذي يسأله.</p>
        </ActionForm>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <h2 className="text-base font-bold">الاستخدام حسب الموظف (آخر 30 يوماً)</h2>
          {perUser.length ? (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-right text-xs text-neutral-500"><th className="py-2">الموظف</th><th>الطلبات</th><th>أكثر استخدام</th><th>التقييم</th><th>التكلفة التقريبية</th></tr></thead>
                <tbody>
                  {perUser.map((r) => (
                    <tr key={r.u.id} className="border-t border-neutral-100">
                      <td className="py-2">{r.u.name}</td><td>{r.n}</td>
                      <td className="text-xs text-neutral-600">{topModes(r.u.id)}</td>
                      <td>{r.up || r.down ? `${r.up} 👍 · ${r.down} 👎` : "—"}</td>
                      <td dir="ltr" className="text-right">{usd(cost(r.i, r.c, r.o))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="mt-2 text-sm text-neutral-500">لا يوجد استخدام بعد.</p>}
          <p className="mt-3 text-xs text-neutral-500">التكلفة تقديرية بأسعار النموذج الأساسي؛ الفاتورة الفعلية في لوحة Anthropic Console. لا يُحفظ نص الأسئلة أو الردود.</p>
        </div>
        <div className="card p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold">نوع الاستخدام</h2>
            <ul className="mt-2 space-y-1 text-sm">{modes.length ? modes.map(([m, n]) => <li key={m} className="flex justify-between"><span>{MODES[m] ?? m}</span><span>{n}</span></li>) : <li className="text-neutral-500">—</li>}</ul>
          </div>
          <div>
            <h2 className="text-base font-bold">ما بحث فيه فوزي</h2>
            <ul className="mt-2 space-y-1 text-sm">{tools.length ? tools.map(([t, n]) => <li key={t} className="flex justify-between"><span>{toolLabel(t)}</span><span>{n}</span></li>) : <li className="text-neutral-500">—</li>}</ul>
          </div>
        </div>
      </div>
    </div>
  );
}
