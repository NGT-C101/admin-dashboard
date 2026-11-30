// التدريب خلال فترة التقييم — للعرض فقط ولا يغيّر الدرجة (قرار المالك)
import { trainingSummary, hoursText } from "@/lib/training";

export default async function TrainingInReview({ employeeId, start, end }: { employeeId: string; start: Date; end: Date }) {
  const t = await trainingSummary(employeeId, start, end);
  return (
    <section className="card p-5 space-y-2 print:break-inside-avoid">
      <h2 className="font-semibold">التدريب والتطوير في الفترة</h2>
      {t.courses || t.certificates ? (
        <>
          <p className="text-sm">
            أتمّ {t.courses === 1 ? <b>دورة واحدة</b> : <><b>{t.courses}</b> {t.courses <= 10 ? "دورات" : "دورة"}</>} بإجمالي <b>{hoursText(t.hours)}</b> تدريب
            {t.avgScore !== null && <> · متوسط الدرجات <b>{t.avgScore}</b> من 100</>}
            {t.certificates > 0 && <> · حصل على {t.certificates === 1 ? <b>شهادة واحدة</b> : <><b>{t.certificates}</b> {t.certificates <= 10 ? "شهادات" : "شهادة"}</>}</>}
          </p>
          {t.titles.length > 0 && <p className="text-xs text-neutral-500">{t.titles.join(" · ")}</p>}
        </>
      ) : <p className="text-sm text-neutral-500">لا يوجد تدريب مكتمل أو شهادات صادرة في هذه الفترة.</p>}
      <p className="text-xs text-neutral-400">للاطلاع فقط — لا يدخل في حساب الدرجة.</p>
    </section>
  );
}
