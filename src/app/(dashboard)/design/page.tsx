import { CheckCircle2, ClipboardList, Users } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import Kpi from "@/components/ui/Kpi";
import Badge from "@/components/ui/Badge";
import StageBadge from "@/components/ui/StageBadge";
import { Field, FieldGrid } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import FormStepper from "@/components/vis/FormStepper";
import Illustration from "@/components/vis/Illustration";
import { BulletBar, RingStat, StageFunnel, TrendLines } from "@/components/vis/Charts2";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "نظام التصميم" };

// صفحة داخلية لفريق العمل: مرجع موحّد للألوان والخطوط والمكوّنات (بيانات توضيحية وهمية فقط)
// الهوية v2 (2026-12-24) — نفس قيم src/app/tokens.css
const SWATCHES = [
  ["كحلي عميق — الخلفية", "#0a1526"], ["كحلي 800 — الألواح", "#112038"], ["كحلي 950", "#060e1a"],
  ["عاجي لؤلؤي — البطاقات", "#f4ede1"], ["عاجي فاتح", "#faf6ee"], ["ذهبي شامباني — الإجراء الأهم", "#d2ad6d"],
  ["ذهبي فاتح", "#ead3a0"], ["ذهبي عميق", "#b08e52"], ["نص ذهبي على العاجي", "#6f5226"],
];
const SERIES = [["سلسلة 1 — أزرق", "#2a5bd7"], ["سلسلة 2 — أخضر", "#0e9f7e"], ["سلسلة 3 — برتقالي", "#e0673f"], ["المستهدف — ذهبي", "#b8862f"]];
const STATUS = [["جيد", "#10B981"], ["تنبيه", "#D4A548"], ["خطر", "#E11D48"]];
const TYPE = [["--fs-display", "عنوان رئيسي للصفحة"], ["--fs-h1", "عنوان قسم كبير"], ["--fs-h2", "عنوان بطاقة"], ["--fs-body", "نص أساسي للقراءة"], ["--fs-small", "نص مساعد وتلميحات"], ["--fs-micro", "تسميات صغيرة"]];

function Sec({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="card p-5 space-y-4"><h2 className="ds-h">{title}</h2>{children}</section>;
}

export default async function DesignSystem() {
  await requireUser();
  return (
    <div className="space-y-6">
      <PageHeader title="نظام التصميم" crumbs={[{ label: "الرئيسية", href: "/" }, { label: "نظام التصميم" }]} />
      <p className="text-sm text-navy-100">مرجع داخلي لفريق المنصة: كل مكوّن هنا هو نفسه المستخدم في الصفحات. البيانات المعروضة توضيحية فقط.</p>

      <Sec title="الألوان">
        <div className="ds-sw">{SWATCHES.map(([n, c]) => <div key={c}><i style={{ background: c }} /><b>{n}</b><code dir="ltr">{c}</code></div>)}</div>
        <p className="ds-sub">ألوان الرسوم البيانية (بترتيب ثابت لا يتغيّر)</p>
        <div className="ds-sw">{SERIES.map(([n, c]) => <div key={c}><i style={{ background: c }} /><b>{n}</b><code dir="ltr">{c}</code></div>)}</div>
        <p className="ds-sub">ألوان الحالة (محجوزة للحالة فقط، ودائماً مع أيقونة أو نص)</p>
        <div className="ds-sw">{STATUS.map(([n, c]) => <div key={c}><i style={{ background: c }} /><b>{n}</b><code dir="ltr">{c}</code></div>)}</div>
      </Sec>

      <Sec title="الخطوط والمقاسات">
        <div className="space-y-2">{TYPE.map(([v, l]) => (
          <div key={v} className="flex items-baseline gap-4 border-b border-neutral-100 pb-2 last:border-0">
            <code dir="ltr" className="w-28 shrink-0 text-xs text-neutral-500">{v}</code>
            <span style={{ fontSize: `var(${v})`, fontWeight: v.includes("small") || v.includes("micro") || v.includes("body") ? 500 : 800 }}>{l}</span>
          </div>
        ))}</div>
        <p className="ds-sub">المسافات: 4 · 8 · 12 · 16 · 20 · 24 · 32 بكسل</p>
        <div className="flex items-end gap-3">{[1, 2, 3, 4, 5, 6, 8].map((n) => <span key={n} className="ds-sp" style={{ width: `var(--sp-${n})`, height: `var(--sp-${n})` }} />)}</div>
      </Sec>

      <Sec title="الأزرار والشارات">
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-primary" type="button">زر أساسي</button>
          <button className="btn-secondary" type="button">زر ثانوي</button>
          <button className="btn-primary" type="button" disabled>معطّل</button>
          <a className="link" href="#">رابط نصي</a>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StageBadge name="قيد التنفيذ" kind="OPEN" />
          <StageBadge name="أُنجزت" kind="DONE" />
          <StageBadge name="ملغاة" kind="CANCELLED" />
          <Badge className="bg-amber-100 text-amber-800">عاجلة</Badge>
          <Badge className="bg-rose-100 text-rose-700">متأخرة</Badge>
          <kbd className="kb-key">Ctrl</kbd><kbd className="kb-key">K</kbd>
        </div>
      </Sec>

      <Sec title="المؤشرات">
        <div className="grid gap-3 sm:grid-cols-3">
          <Kpi label="معاملات جارية" value={42} icon={ClipboardList} />
          <Kpi label="أُنجزت هذا الشهر" value={18} icon={CheckCircle2} />
          <Kpi label="عملاء نشطون" value={120} icon={Users} />
        </div>
      </Sec>

      <Sec title="النماذج">
        <FormStepper formSelector="form.ds-form" steps={[{ label: "البيانات", fields: ["dsName"], required: true }, { label: "التفاصيل", fields: ["dsNote"] }, { label: "المرفقات", fields: ["dsFile"] }]} />
        <form className="ds-form">
          <FieldGrid>
            <Field label="الاسم *"><input name="dsName" className="input" placeholder="مثال: شركة الأمثلة التجريبية" /></Field>
            <Field label="القائمة"><select name="dsSel" className="input" defaultValue=""><option value="">اختر…</option><option>خيار أول</option></select></Field>
            <Field label="ملاحظة" wide><textarea name="dsNote" rows={2} className="input" /></Field>
          </FieldGrid>
          <div className="mt-4"><FilePicker name="dsFile" multiple accept="application/pdf,image/*" /></div>
        </form>
      </Sec>

      <Sec title="الرسوم البيانية">
        <div className="grid gap-6 lg:grid-cols-2">
          <TrendLines id="ds-tl" labels={["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو"]}
            series={[{ name: "جديدة", color: "#2a5bd7", values: [12, 18, 15, 22, 19, 25] }, { name: "أُنجزت", color: "#0e9f7e", values: [8, 14, 16, 17, 21, 20] }]} />
          <StageFunnel total={40} steps={[{ name: "استلام", reached: 40 }, { name: "تجهيز", reached: 33 }, { name: "تقديم", reached: 26 }, { name: "أُنجزت", reached: 21 }]} />
        </div>
        <div className="grid gap-6 md:grid-cols-3">
          <BulletBar label="المعاملات المنجزة" actual={21} target={30} pace={18} />
          <BulletBar label="العملاء الجدد" actual={9} target={8} pace={7} />
          <div className="flex justify-center"><RingStat pct={72} label="نسبة الإنجاز" color="#0e9f7e" /></div>
        </div>
      </Sec>

      <Sec title="الرسوم التوضيحية">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {(["welcome", "empty", "lost", "error"] as const).map((k) => <div key={k} className="text-center"><Illustration kind={k} className="mx-auto h-28 w-auto" /><code className="text-xs text-neutral-500">{k}</code></div>)}
        </div>
      </Sec>

      <Sec title="مبادئ">
        <ul className="list-disc space-y-1 pr-5 text-sm">
          <li>اللون لا يحمل المعنى وحده: كل حالة لها نص أو أيقونة.</li>
          <li>رسم بياني واحد = محور واحد. مقياسان مختلفان = رسمان.</li>
          <li>لا تظهر بيانات العملاء في الإشعارات العامة أو شاشة المكتب.</li>
          <li>كل نص للعميل بالفصحى، وبصيغة محايدة.</li>
        </ul>
      </Sec>
    </div>
  );
}
