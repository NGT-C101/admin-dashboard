import { headers } from "next/headers";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { MonthField } from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import CopyLink from "@/components/pr/CopyLink";
import { requireUser } from "@/lib/auth";
import { boardPath, getBoardSettings } from "@/lib/board";
import { formatDate } from "@/lib/format";
import { BADGES, POINTS, leaderboard } from "@/lib/points";
import { currentMonthKey } from "@/lib/time";
import { saveBoardOptions, setBoardLink } from "./actions";

export const dynamic = "force-dynamic";

// لوحة الشرف: نقاط الموظفين وشاراتهم للشهر (من العمل الفعلي)
export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : currentMonthKey();
  const rows = await leaderboard(month);
  const board = user.isAdmin ? await getBoardSettings() : null;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const me = rows.find((r) => r.userId === user.id);

  return (
    <div className="space-y-6">
      <PageHeader title="لوحة الشرف" crumbs={[{ label: "الرئيسية", href: "/" }, { label: "لوحة الشرف" }]} />
      <form className="card flex flex-wrap items-end gap-3 p-4 text-sm">
        <label className="space-y-1"><span className="block text-xs text-neutral-500">الشهر</span><MonthField name="month" defaultValue={month} /></label>
        <button className="btn-primary">عرض</button>
        {me && <span className="text-sm">نقاطك: <b>{me.points}</b> — المركز <b>{me.rank}</b> من {rows.length}</span>}
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[860px] text-sm">
          <thead><tr><th>المركز</th><th>الموظف</th><th>النقاط</th><th>منجزة (في موعدها)</th><th>التقييم</th><th>رضا العملاء</th><th>حضور منضبط</th><th>الشارات</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-neutral-500">لا يوجد موظفون.</td></tr>}
            {rows.map((r) => (
              <tr key={r.userId} className={r.userId === user.id ? "bg-sky-50" : ""}>
                <td className="text-lg font-bold">{r.rank <= 3 && r.points > 0 ? ["🥇", "🥈", "🥉"][r.rank - 1] : r.rank}</td>
                <td className="font-semibold">{r.name}</td>
                <td className="text-lg font-bold">{r.points}</td>
                <td>{r.done} ({r.onTime}){r.late > 0 && <span className="text-xs text-rose-700"> · {r.late} متأخرة</span>}</td>
                <td>{r.ratingAvg ?? "—"}{r.ratings > 0 && <span className="text-xs text-neutral-500"> ({r.ratings})</span>}</td>
                <td>{r.csatPts ? `+${r.csatPts}` : "—"}</td>
                <td>{r.onTimeDays}/{r.presentDays}</td>
                <td>{r.badges.map((b) => <span key={b.key} title={`${b.label} — ${b.hint}`} className="me-1 cursor-help text-lg">{b.icon}</span>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card space-y-2 p-4 text-sm">
        <h2 className="font-semibold">كيف تُحتسب النقاط؟</h2>
        <p className="text-neutral-600">معاملة منجزة +{POINTS.done}، وفي موعدها +{POINTS.onTime} إضافية · تقييم 5 من العميل +{POINTS.rating5}، تقييم 4 +{POINTS.rating4}، تقييم 2 أو أقل {POINTS.ratingLow} · استبيان رضا بـ 5/5 +{POINTS.csat5} · كل يوم حضور بلا تأخير +{POINTS.onTimeDay}.</p>
        <div className="flex flex-wrap gap-3">{Object.values(BADGES).map((b) => <span key={b.key} className="rounded-lg bg-neutral-50 px-2 py-1 ring-1 ring-neutral-200">{b.icon} <b>{b.label}</b> <span className="text-xs text-neutral-500">— {b.hint}</span></span>)}</div>
      </div>

      {board && (
        <div id="board" className="card scroll-mt-24 space-y-3 p-4">
          <h2 className="font-semibold">شاشة المكتب (تلفزيون)</h2>
          <p className="text-sm text-neutral-600">رابط يُفتح على شاشة المكتب بلا تسجيل دخول ويتحدث كل دقيقة. شرائح تتبدّل تلقائياً: نظرة عامة وهدف الشهر، الأداء (آخر 14 يوماً، أكثر الخدمات طلباً، الإنجاز في الموعد)، الجودة والنشاط (رضا العملاء وأوقات الذروة)، الفريق وموظف الأسبوع، لوحة الشرف، المناسبات وآخر الإنجازات — مع شريط أخبار، ومواقيت الصلاة، واحتفال عند كل إنجاز. تتكيّف مع الشاشة الطولية تلقائياً. لا يعرض أسماء العملاء ولا مبالغ مالية.</p>
          {board.token ? (
            <>
              <CopyLink url={`${origin}${boardPath(board.token)}`} />
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <a href={boardPath(board.token)} target="_blank" rel="noopener noreferrer" className="link">فتح الشاشة</a>
                <ConfirmForm action={setBoardLink} fields={{ op: "renew" }} confirm="تجديد الرابط؟ يتوقف الرابط الحالي." label="تجديد الرابط" className="text-xs text-sky-700 hover:underline" />
                <ConfirmForm action={setBoardLink} fields={{ op: "stop" }} confirm="إيقاف شاشة المكتب؟" label="إيقاف" className="text-xs text-rose-700 hover:underline" />
                {board.since && <span className="text-xs text-neutral-500">منذ {formatDate(new Date(board.since))}</span>}
              </div>
            </>
          ) : <ConfirmForm action={setBoardLink} fields={{ op: "new" }} confirm="إنشاء رابط شاشة المكتب؟" label="إنشاء الرابط" className="btn-primary" />}
          <Collapsible label="خيارات الشاشة">
            <ActionForm action={saveBoardOptions} submitLabel="حفظ" resetOnSuccess={false}>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm"><span className="mb-1 block text-neutral-600">مدة كل شريحة (ثانية، 5–120)</span><input name="slideSeconds" defaultValue={board.slideSeconds} inputMode="numeric" dir="ltr" className="input" /></label>
                <label className="block text-sm"><span className="mb-1 block text-neutral-600">هدف المعاملات المنجزة في الشهر (0 = إنجاز الشهر الماضي)</span><input name="monthlyTarget" defaultValue={board.monthlyTarget} inputMode="numeric" dir="ltr" className="input" /></label>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="showLeaderboard" defaultChecked={board.showLeaderboard} /> عرض لوحة الشرف</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="showDue" defaultChecked={board.showDue} /> عرض المعاملات المستحقة اليوم (رقم المعاملة والخدمة واسم الموظف الأول فقط)</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="showPhotos" defaultChecked={board.showPhotos} /> عرض صور الموظفين</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="showOccasions" defaultChecked={board.showOccasions} /> مناسبات الفريق (أعياد الميلاد بلا العمر، ذكرى التعيين، الموظفون الجدد)</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="showComments" defaultChecked={board.showComments} /> آخر تعليق إيجابي من استبيانات الرضا (بلا اسم العميل)</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="showPrayer" defaultChecked={board.showPrayer} /> مواقيت الصلاة في الرياض وعدّاد الصلاة القادمة</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="showCollection" defaultChecked={board.showCollection} /> نسبة تحصيل فواتير الشهر (نسبة مئوية فقط بلا مبالغ)</label>
            </ActionForm>
          </Collapsible>
        </div>
      )}
    </div>
  );
}
