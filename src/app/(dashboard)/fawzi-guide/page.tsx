// دليل «متى أستخدم فوزي؟»: أين يساعد فوزي في عمل كل يوم، وما الذي لا يُرسل له، وحدوده
import Link from "next/link";
import { Bot, ShieldCheck, TriangleAlert } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { FAWZI_DISCLOSURE } from "@/lib/fawzi-labels";
import { fawziOn, getFawziSettings } from "@/lib/fawzi-settings";

export const metadata = { title: "متى أستخدم فوزي؟" };

const USES: { when: string; where: string; href?: string; what: string }[] = [
  { when: "استلمت معاملة جديدة أو عدت لمعاملة بعد مدة", where: "صفحة المعاملة ← «لخّص المعاملة»", what: "ملخص في نقاط: المطلوب، أين وصلت، العائق، والخطوة التالية." },
  { when: "قبل تقديم المعاملة للجهة الحكومية", where: "صفحة المعاملة ← «قبل ما تقدّم»", what: "قائمة بما رفضته الجهات سابقاً في الخدمة نفسها لدى مكتبنا، وما يبدو ناقصاً في هذه المعاملة." },
  { when: "الجهة أعادت المعاملة بملاحظة غير واضحة", where: "صفحة المعاملة ← «اشرح ملاحظة الجهة»", what: "شرح الملاحظة والمستندات أو التصحيحات المحتملة لإعادة التقديم." },
  { when: "المعاملة متأخرة وتريد أن تعرف السبب", where: "صفحة المعاملة ← «لماذا تأخرت؟»", what: "تحليل للمراحل التي طالت والرجوع للخلف والتأجيلات." },
  { when: "العميل يسأل عن معاملته", where: "صفحة المعاملة ← «اقترح رداً للعميل»", what: "مسودة رد مطمئنة تراجعها وتعدّلها قبل نشرها." },
  { when: "عملاء لم يرسلوا المطلوب منهم", where: "المعاملات ← متابعة المنتظرين", href: "/requests/followups", what: "رسالة تذكير مختلفة لكل عميل حسب المطلوب ومدة الانتظار، ترسلها بواتساب." },
  { when: "قبل مكالمة العميل أو زيارته", where: "ملف العميل ← «ملخص قبل المكالمة»", href: "/clients/directory", what: "معاملاته المفتوحة، التجديدات القريبة، الشكاوى، وآخر تواصل — في دقيقة." },
  { when: "بعد اجتماع أو مكالمة", where: "تسجيل تواصل ← «نظّم المحضر» (كتابة أو بالصوت)", what: "ملخص ومحضر وبنود عمل بمسؤول وموعد، تراجعها ثم تحفظ." },
  { when: "تحتاج خطاباً رسمياً", where: "الصادر والوارد ← خطاب جديد ← «اكتب نص الخطاب»", href: "/admin-affairs/correspondence", what: "نص خطاب رسمي من نقاط مختصرة، أو تحسين صياغة نص موجود." },
  { when: "وصل خطاب وارد ولا تعرف لمن يُحال", where: "صفحة الخطاب الوارد ← «اقترح الإحالة»", what: "اقتراح الموظف المختص والمطلوب ودرجة الاستعجال، تعتمده أو تغيّره." },
  { when: "شكوى من عميل", where: "صفحة الشكوى", href: "/clients/complaints", what: "تحليل السبب ومسودة رد على العميل." },
  { when: "التقرير الأسبوعي للعملاء", where: "العملاء ← التقرير الأسبوعي ← «اقرأ لي التقرير»", href: "/clients/weekly", what: "الصورة العامة مقارنة بالأسبوع السابق، وما يستحق الانتباه، واقتراحات." },
  { when: "سؤال سريع عن بياناتك أو عملك", where: "زر فوزي العائم أسفل الشاشة", what: "يبحث في المنصة بصلاحياتك أنت فقط: معاملاتك، عملاؤك، يومك، إجازاتك." },
];

export default async function FawziGuidePage() {
  await requireUser();
  const [on, s] = await Promise.all([fawziOn(), getFawziSettings()]);
  return (
    <div className="space-y-6">
      <PageHeader title="متى أستخدم فوزي؟" />
      {!on && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 ring-1 ring-amber-200">فوزي غير متاح حالياً؛ يفعّله مدير النظام من الإعدادات.</p>}
      <p className="max-w-3xl text-sm text-neutral-600">
        فوزي مساعد يقترح ولا يقرر: لا يغيّر شيئاً في المنصة بنفسه، وكل ما يكتبه مسودة تراجعها. حدّك اليومي {s.dailyLimit} طلباً، فاستخدمه حيث يوفّر عليك وقتاً فعلاً:
      </p>

      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[720px]">
          <thead><tr><th>متى؟</th><th>أين؟</th><th>ماذا تحصل عليه؟</th></tr></thead>
          <tbody>
            {USES.map((u) => (
              <tr key={u.when}>
                <td className="font-medium">{u.when}</td>
                <td className="text-sm">{u.href ? <Link href={u.href} className="link">{u.where}</Link> : u.where}</td>
                <td className="text-sm text-neutral-600">{u.what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="card p-5">
          <h2 className="flex items-center gap-2 font-semibold"><ShieldCheck size={17} className="text-emerald-600" /> ما لا يُرسل لفوزي</h2>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-neutral-700">
            <li>أرقام الجوالات والهويات والإقامات والآيبان: تُحذف تلقائياً حتى لو كتبتها في طلبك.</li>
            <li>الرواتب والمبالغ في التقارير، وأسماء العمال في ملخص العميل.</li>
            <li>المعاملات السرية.</li>
            <li>لا يُحفظ نص أسئلتك أو ردود فوزي؛ يُسجَّل نوع الطلب وعدده فقط.</li>
          </ul>
        </div>
        <div className="card p-5">
          <h2 className="flex items-center gap-2 font-semibold"><TriangleAlert size={17} className="text-amber-600" /> قبل أن تعتمد على ردّه</h2>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-neutral-700">
            <li>قد يخطئ: تحقّق من أي معلومة نظامية أو متطلب حكومي من مصدره الرسمي.</li>
            <li>كل ما يصل للعميل تراجعه أنت أولاً، ويُختم بعبارة: «{FAWZI_DISCLOSURE}»</li>
            <li>قيّم الرد بـ «مفيد / غير مفيد» ليعرف المدير أين يساعد فوزي فعلاً.</li>
            <li>لا تستخدمه لقرار نهائي في شكوى أو مبلغ أو إجراء على موظف؛ هو رأي ثانٍ لا أكثر.</li>
          </ul>
        </div>
      </div>
      <p className="flex items-center gap-2 text-xs text-neutral-500"><Bot size={14} /> اقتراحات لاستخدامات جديدة؟ أرسلها لمدير النظام.</p>
    </div>
  );
}
