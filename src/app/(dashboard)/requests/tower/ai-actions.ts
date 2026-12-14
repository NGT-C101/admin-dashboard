"use server";

// «اطلب تحليل فوزي» في برج المراقبة: تحليل تشغيلي داخلي من مؤشرات مجمّعة فقط
// (نسب وأعداد، بلا أسماء عملاء أو موظفين أو مبالغ، والمعاملات السرية مستبعدة)
import { requireSection } from "@/lib/auth";
import { aiEnabled, callFawzi } from "@/lib/ai";
import { db } from "@/lib/db";
import { FAWZI_RULES, fawziUsage } from "@/lib/fawzi";
import { fawziIdentity } from "@/lib/fawzi-settings";
import { riyadhToday } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";
import { TOWER_PERIODS, TOWER_STATUS, towerData, towerRange } from "@/lib/tx-tower";

const SYSTEM = `أنت «فوزي»، المساعد الذكي لإدارة مكتب خدمات حكومية وتعقيب في المملكة العربية السعودية.
تحلّل مؤشرات تشغيلية مجمّعة لمعاملات المكتب (نسب وأعداد فقط) مرفقة بين الوسمين <page> و</page>، لمدير يريد قراراً عملياً.
${FAWZI_RULES}
- اعتمد الأرقام كما هي دون إعادة حسابها، ولا تفترض أسباباً غير مدعومة بالمؤشرات؛ قل «يُرجّح» عند الاستنتاج.`;

const staff = (n: number) => (n === 1 ? "موظف واحد" : n === 2 ? "موظفان" : n <= 10 ? `${n} موظفين` : `${n} موظفاً`);
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

export async function askTowerAnalysis(f: { client?: string; p?: string }): Promise<{ text?: string; error?: string; left?: number }> {
  const user = await requireSection("requests");
  if (!aiEnabled()) return { error: "المساعد الذكي غير مفعّل" };
  const { text: identity, settings } = await fawziIdentity(user.name);
  if (!settings.enabled) return { error: "المساعد الذكي موقوف حالياً من مدير النظام" };
  const { used, budgetError } = await fawziUsage(user.id);
  if (budgetError) return { error: budgetError };
  if (used >= settings.dailyLimit) return { error: `وصلت إلى الحد اليومي (${settings.dailyLimit} طلباً). يتجدد غداً.` };

  const p = TOWER_PERIODS.some(([k]) => k === f.p) ? f.p! : "all";
  const { from, to } = towerRange(p, riyadhToday());
  // المعاملات السرية لا تدخل التحليل إطلاقاً
  const d = await towerData({ AND: [visibleTxWhere(user), { confidential: false }] }, { clientId: f.client || undefined, from, to });
  if (!d.total) return { error: "لا توجد معاملات كافية للتحليل في هذا النطاق" };

  const L: string[] = [];
  L.push(`النطاق: ${f.client ? "معاملات عميل واحد محدد" : "كل معاملات المكتب المتاحة"} — الفترة: ${TOWER_PERIODS.find(([k]) => k === p)?.[1]}`);
  L.push(`إجمالي المعاملات: ${d.total} (الجارية منها: ${d.openCount}، والملغاة خارج الإجمالي: ${d.cancelled})`);
  L.push("التوزيع حسب الحالة: " + TOWER_STATUS.map((s) => `${s.label} ${d.counts[s.key]} (${pct(d.counts[s.key], d.total)}%)`).join("، "));
  L.push("نسبة الإنجاز في الموعد شهرياً (آخر 6 أشهر): " + d.months.map((m) => `${m.label}: ${m.pct === null ? "لا منجزات" : `${m.pct}% من ${m.done}`}`).join("، "));
  if (d.depts.length) L.push("حسب القسم (العدد — نسبة المنجز): " + d.depts.map((x) => `${x.name} ${x.n} — ${x.pct}%`).join("، "));
  L.push("رادار التعثر (نسبة المعاملات الجارية المتأثرة بكل سبب): " + d.radar.map((r) => `${r.label} ${r.pct}%`).join("، "));
  if (d.alerts.length) L.push("التنبيهات الحالية: " + d.alerts.map((a) => `${a.text}: ${a.n}`).join("، "));
  const loads = d.heat.rows.map((r) => r.open);
  if (loads.length) {
    const due14 = d.heat.days.map((_, i) => d.heat.rows.reduce((s, r) => s + r.cells[i], 0));
    const late = d.heat.rows.filter((r) => r.overdue).length;
    L.push(`حمل الفريق: ${staff(loads.length)} عليهم معاملات جارية؛ أعلى حمل ${Math.max(...loads)} ومتوسط ${Math.round(loads.reduce((a, b) => a + b, 0) / loads.length)}؛ ${late ? `${staff(late)} لديهم متأخرات` : "لا متأخرات على أي موظف"}`);
    L.push(`المواعيد المستحقة في الأيام الـ14 القادمة (يوماً بيوم من اليوم): ${due14.join("، ")}`);
  }

  const prompt = `<page>\n${L.join("\n")}\n</page>\n\nحلّل هذه المؤشرات في أربعة أقسام قصيرة بعناوين نصية:
1) الصورة العامة: الحالة في سطرين، وهل الاتجاه الشهري يتحسن أم يتراجع.
2) أين الخطر: أهم ثلاثة مواضع ضغط أو تعثر مرتبة بالأولوية، مع الرقم الدال على كل منها.
3) توصيات لهذا الأسبوع: خمس خطوات عملية محددة يستطيع المدير تنفيذها.
4) مؤشر يُتابع: مؤشر واحد يراقبه الأسبوع القادم وقيمته المستهدفة.
لا تتجاوز 250 كلمة.`;
  const r = await callFawzi(`${SYSTEM}\n${identity}`, prompt, { effort: "medium", maxTokens: 2500 });
  await db.txAiLog.create({ data: { userId: user.id, mode: "tower", inputTokens: r.inputTokens ?? 0, outputTokens: r.outputTokens ?? 0, ok: r.ok } });
  const left = Math.max(0, settings.dailyLimit - used - 1);
  return r.ok ? { text: r.text, left } : { error: r.error, left };
}
