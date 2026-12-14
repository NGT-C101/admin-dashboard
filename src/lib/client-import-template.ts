import "server-only";
import { CLIENT_SOURCES, LEGAL_FORMS } from "@/lib/clients";
import { IMPORT_CITIES, IMPORT_GROUPS, IMPORT_NATIONALITIES, TEMPLATE_COLUMNS } from "@/lib/import-columns";
import { buildImportTemplate } from "@/lib/import-template";

// نموذج «تسجيل العملاء» للتعبئة ثم الاستيراد من صفحة العملاء ← استيراد
export function buildClientImportTemplate(userNames: string[]) {
  return buildImportTemplate({
    sheetName: "العملاء",
    columns: TEMPLATE_COLUMNS,
    groups: IMPORT_GROUPS,
    lists: {
      nationalities: IMPORT_NATIONALITIES, cities: IMPORT_CITIES, legalForms: LEGAL_FORMS,
      sources: CLIENT_SOURCES, users: userNames, statuses: ["نشط", "محتمل", "متوقف"],
    },
    title: "نموذج تسجيل العملاء",
    steps: [
      "كل صف في ورقة «العملاء» يمثل عميلاً واحداً مع شركة واحدة.",
      "إذا كان للعميل أكثر من شركة: كرّر اسمه ورقم هويته في صف جديد لكل شركة.",
      "«اسم العميل» إلزامي، وبقية الخانات تُعبّأ حسب المتوفر.",
      "عند الوقوف على أي خانة تظهر رسالة توضح المطلوب، وبعض الخانات لها قائمة اختيار.",
      "خانات الأرقام (الهوية، الجوال، السجل، الرقم الضريبي…) مهيأة لحفظ الصفر في البداية.",
      "التاريخ بالميلادي بالصيغة: 2027-03-15",
      "لا تغيّر عناوين الأعمدة في الصف الأول، ولا ترتيب الأوراق.",
      "«الموظف المسؤول» يُختار من القائمة، وإن تُرك فارغاً يصبح المسؤول هو من يستورد الملف.",
      "«مصدر العميل»: إن كتبت اسم عميل مسجّل في المنصة يُربط به كـ«أحاله إلينا».",
      "العميل المسجّل مسبقاً (برقم الهوية نفسه) لا يتكرر، وتُضاف شركاته الجديدة فقط. والشركة المسجّل سجلها مسبقاً تُتخطّى.",
    ],
  });
}
