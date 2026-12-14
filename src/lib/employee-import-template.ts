import "server-only";
import { EMPLOYEE_IMPORT_COLUMNS, EMPLOYEE_IMPORT_GROUPS, SAUDI_BANKS } from "@/lib/employee-import-columns";
import { EMPLOYMENT_TYPE_LABELS, MARITAL_STATUSES, ORG_DEPARTMENTS } from "@/lib/hr";
import { IMPORT_CITIES, IMPORT_NATIONALITIES } from "@/lib/import-columns";
import { buildImportTemplate } from "@/lib/import-template";

// نموذج «تسجيل الموظفين» للتعبئة ثم الاستيراد من الموظفين ← استيراد
export function buildEmployeeImportTemplate(employeeNames: string[]) {
  return buildImportTemplate({
    sheetName: "الموظفين",
    columns: EMPLOYEE_IMPORT_COLUMNS,
    groups: EMPLOYEE_IMPORT_GROUPS,
    lists: {
      genders: ["ذكر", "أنثى"], marital: MARITAL_STATUSES, nationalities: IMPORT_NATIONALITIES, cities: IMPORT_CITIES,
      departments: ORG_DEPARTMENTS, managers: employeeNames, employmentTypes: Object.values(EMPLOYMENT_TYPE_LABELS),
      banks: SAUDI_BANKS, yesNo: ["نعم", "لا"],
    },
    title: "نموذج تسجيل الموظفين",
    steps: [
      "كل صف في ورقة «الموظفين» يمثل موظفاً واحداً.",
      "الخانات الإلزامية: الاسم الكامل، المسمى الوظيفي، تاريخ الالتحاق. وبقية الخانات تُعبّأ حسب المتوفر.",
      "عند الوقوف على أي خانة تظهر رسالة توضح المطلوب، وبعض الخانات لها قائمة اختيار.",
      "خانات الأرقام (الهوية، الجوال، الآيبان…) مهيأة لحفظ الصفر في البداية.",
      "التاريخ بالميلادي بالصيغة: 2027-03-15",
      "«المدير المباشر»: اختر من القائمة (الموظفون المسجّلون)، أو اكتب اسم موظف موجود في الملف نفسه.",
      "رواتب الموظفين وأرقام الآيبان بيانات سرية: احفظ الملف في مكان آمن واحذفه بعد الاستيراد.",
      "لا تغيّر عناوين الأعمدة في الصف الأول، ولا ترتيب الأوراق.",
      "الموظف المسجّل مسبقاً (برقم الهوية نفسه) لا يتكرر.",
    ],
  });
}
