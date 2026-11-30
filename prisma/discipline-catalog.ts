// لائحة المخالفات والجزاءات المبدئية — مبنية على نمط النموذج الاسترشادي لوزارة الموارد البشرية
// (جزاء المرة الأولى / الثانية / الثالثة / الرابعة خلال 180 يوماً). يجب مراجعتها على لائحة تنظيم العمل المعتمدة للمنشأة،
// وتُعدَّل من المنصة: الموظفين ← المخالفات والجزاءات ← اللائحة.
// النسب من الأجر اليومي. لا تُحذف ولا تُعدَّل البنود الموجودة عند إعادة التشغيل (تُضاف مرة واحدة فقط).

export type Step = { kind: "NOTE" | "WARNING" | "DEDUCT_PERCENT" | "DEDUCT_DAYS" | "DEPRIVE" | "SUSPEND_DAYS" | "DISMISS_EOS" | "DISMISS"; value?: number };
const W: Step = { kind: "WARNING" };
const P = (value: number): Step => ({ kind: "DEDUCT_PERCENT", value });
const D = (value: number): Step => ({ kind: "DEDUCT_DAYS", value });
const EOS: Step = { kind: "DISMISS_EOS" };

export const DISCIPLINE_CATALOG: { category: "ATTENDANCE" | "WORK" | "CONDUCT"; name: string; steps: Step[] }[] = [
  // مواعيد العمل
  { category: "ATTENDANCE", name: "التأخر عن موعد الحضور حتى 15 دقيقة دون إذن أو عذر مقبول", steps: [W, P(5), P(10), P(20)] },
  { category: "ATTENDANCE", name: "التأخر عن موعد الحضور أكثر من 15 دقيقة حتى 30 دقيقة دون إذن أو عذر مقبول", steps: [P(10), P(15), P(25), P(50)] },
  { category: "ATTENDANCE", name: "التأخر عن موعد الحضور أكثر من 30 دقيقة حتى 60 دقيقة دون إذن أو عذر مقبول", steps: [P(25), P(50), P(75), D(1)] },
  { category: "ATTENDANCE", name: "التأخر عن موعد الحضور أكثر من ساعة دون إذن أو عذر مقبول", steps: [W, D(1), D(2), D(3)] },
  { category: "ATTENDANCE", name: "ترك العمل أو الانصراف قبل الموعد دون إذن أو عذر مقبول بما لا يتجاوز 15 دقيقة", steps: [W, P(10), P(15), P(25)] },
  { category: "ATTENDANCE", name: "ترك العمل أو الانصراف قبل الموعد دون إذن أو عذر مقبول بما يتجاوز 15 دقيقة", steps: [P(10), P(25), P(50), D(1)] },
  { category: "ATTENDANCE", name: "الغياب يوماً دون إذن كتابي أو عذر مقبول (إضافة إلى حسم أجر يوم الغياب)", steps: [D(2), D(3), D(4), EOS] },
  { category: "ATTENDANCE", name: "البقاء في أماكن العمل أو العودة إليها بعد انتهاء الدوام دون إذن", steps: [W, P(10), P(25), P(50)] },
  // تنظيم العمل
  { category: "WORK", name: "التواجد دون مبرر في غير مكان العمل المخصص أثناء الدوام", steps: [P(10), P(25), P(50), D(1)] },
  { category: "WORK", name: "التدخين في الأماكن المحظورة", steps: [P(25), P(50), P(75), D(1)] },
  { category: "WORK", name: "الإهمال في استعمال أجهزة العمل ومعداته أو العبث بها", steps: [W, P(25), P(50), D(1)] },
  { category: "WORK", name: "عدم تنفيذ التعليمات أو الإهمال في العمل بما لا يترتب عليه ضرر", steps: [W, P(10), P(25), D(1)] },
  { category: "WORK", name: "الإهمال في العمل بما يترتب عليه ضرر أو تأخير في معاملات العملاء", steps: [P(50), D(1), D(2), D(3)] },
  { category: "WORK", name: "إفشاء معلومات أو بيانات العملاء أو الشركة أو استخدامها لغير أغراض العمل", steps: [D(3), D(5), EOS, EOS] },
  // سلوك العامل
  { category: "CONDUCT", name: "التشاجر أو التلفظ بألفاظ غير لائقة مع الزملاء", steps: [P(25), P(50), D(1), D(2)] },
  { category: "CONDUCT", name: "التعامل غير اللائق مع العملاء أو المراجعين", steps: [P(50), D(1), D(2), D(3)] },
  { category: "CONDUCT", name: "التمارض أو تقديم عذر غير صحيح", steps: [P(50), D(1), D(2), D(3)] },
  { category: "CONDUCT", name: "عدم الالتزام بالمظهر اللائق أو تعليمات الزي", steps: [W, P(10), P(25), P(50)] },
  { category: "CONDUCT", name: "الاعتداء على الزملاء أو الرؤساء بالقول أو الفعل (يُرجع للمادة 80 من نظام العمل)", steps: [{ kind: "DISMISS" }, { kind: "DISMISS" }, { kind: "DISMISS" }, { kind: "DISMISS" }] },
];
