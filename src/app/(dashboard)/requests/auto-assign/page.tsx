import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { WEIGHTS, getAssignSettings, rankCandidates } from "@/lib/assign";
import { db } from "@/lib/db";
import { saveAssignSettings } from "../assign-actions";

export const dynamic = "force-dynamic";

// التوزيع التلقائي حسب المهارة: الإعدادات ومعاينة ترتيب المرشحين لكل خدمة
export default async function AutoAssignPage({ searchParams }: { searchParams: Promise<{ service?: string }> }) {
  const user = await requireSection("requests");
  const manage = can(user, "requests", "MANAGE");
  const sp = await searchParams;
  const [s, services, members] = await Promise.all([
    getAssignSettings(db),
    db.serviceType.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.user.count({ where: { active: true, autoAssign: true } }),
  ]);
  const service = services.find((x) => x.id === sp.service) ?? null;
  const ranked = await rankCandidates(db, service?.id ?? null, s);
  const pick = ranked.find((c) => !c.onLeave && !c.full);

  return (
    <div className="space-y-6">
      <PageHeader title="التوزيع التلقائي" crumbs={[{ label: "المعاملات" }, { label: "التوزيع التلقائي" }]}
        actions={user.isAdmin ? <Link href="/settings/users" className="btn-secondary">الموظفون المدرجون ({members})</Link> : undefined} />
      <p className="text-sm text-neutral-600">عند إنشاء معاملة بخيار «توزيع تلقائي» (أو من عرض سعر مقبول، أو معاملة دورية، أو تجديد) تُسند لأنسب موظف من المدرجين في التوزيع ممن يتولّون الخدمة (يُحدَّد ذلك لكل مستخدم من الإعدادات ← المستخدمون). سبب الاختيار يُكتب في سجل المعاملة.</p>

      {manage && (
        <div className="card p-4">
          <ActionForm action={saveAssignSettings} submitLabel="حفظ" resetOnSuccess={false}>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-sm"><span className="mb-1 block text-neutral-600">طريقة الاختيار</span>
                <select name="mode" defaultValue={s.mode} className="input"><option value="skill">حسب المهارة (التخصص، الخبرة، التقييم، الانشغال)</option><option value="load">الأقل انشغالاً فقط</option></select>
              </label>
              <label className="block text-sm"><span className="mb-1 block text-neutral-600">الحد الأعلى للمعاملات الجارية للموظف (0 = بلا حد)</span><input name="maxOpen" defaultValue={s.maxOpen} inputMode="numeric" dir="ltr" className="input" /></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="skipOnLeave" defaultChecked={s.skipOnLeave} /> استبعاد من في إجازة اليوم</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="skipAbsent" defaultChecked={s.skipAbsent} /> استبعاد من لم يسجّل حضوره بعد ساعة من بداية الدوام</label>
            </div>
          </ActionForm>
          <p className="mt-3 text-xs text-neutral-500">نقاط المهارة: متخصص في الخدمة +{WEIGHTS.specialist}، كل معاملة منجزة منها خلال 6 أشهر +{WEIGHTS.perDone} (حتى {WEIGHTS.maxDone})، تقييم العملاء عليها (من 3 تقييمات): +{WEIGHTS.perRatingPoint} لكل نقطة فوق 3، كل معاملة جارية −{WEIGHTS.perOpen}، كل معاملة متأخرة −{WEIGHTS.perOverdue}.</p>
        </div>
      )}

      <form className="card flex flex-wrap items-end gap-3 p-4 text-sm">
        <label className="space-y-1"><span className="block text-xs text-neutral-500">معاينة الترتيب لخدمة</span>
          <select name="service" defaultValue={service?.id ?? ""} className="input"><option value="">بدون خدمة محددة</option>{services.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </label>
        <button className="btn-primary">معاينة</button>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[760px] text-sm">
          <thead><tr><th>#</th><th>الموظف</th><th>التخصص</th><th>منجزة منها (6 أشهر)</th><th>التقييم</th><th>جارية</th><th>متأخرة</th><th>النقاط</th><th>الحالة</th></tr></thead>
          <tbody>
            {ranked.length === 0 && <tr><td colSpan={9} className="p-6 text-center text-neutral-500">لا يوجد موظفون مدرجون في التوزيع لهذه الخدمة.</td></tr>}
            {ranked.map((c, i) => (
              <tr key={c.id} className={pick?.id === c.id ? "bg-emerald-50" : c.onLeave || c.full ? "opacity-60" : ""}>
                <td>{i + 1}</td><td className="font-semibold">{c.name}</td>
                <td>{c.specialist ? "متخصص" : "كل الخدمات"}</td><td>{c.done}</td>
                <td>{c.rating === null ? "—" : `${c.rating} (${c.ratings})`}</td><td>{c.open}</td><td className={c.overdue ? "text-rose-700" : ""}>{c.overdue}</td>
                <td className="font-mono">{c.score}</td>
                <td className="text-xs">{pick?.id === c.id ? <span className="text-emerald-700">سيُختار الآن</span> : c.absent ? "غائب اليوم" : c.onLeave ? "في إجازة" : c.full ? "بلغ الحد" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
