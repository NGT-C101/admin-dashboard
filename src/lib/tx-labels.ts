// أدوات نصية للمعاملات تعمل في المتصفح والخادم

// متغيرات الردود الجاهزة ورسائل تغيير المرحلة للعميل
export const TX_REPLY_VARS = [
  { key: "اسم_العميل", hint: "اسم العميل" },
  { key: "الشركة", hint: "اسم الشركة" },
  { key: "رقم_المعاملة", hint: "NGT2026-00001" },
  { key: "عنوان_المعاملة", hint: "عنوان المعاملة" },
  { key: "المرحلة", hint: "المرحلة الحالية" },
  { key: "الموعد", hint: "الموعد المستهدف" },
  { key: "رابط_المتابعة", hint: "رابط تابع معاملتك" },
  { key: "الموظف", hint: "الموظف المسؤول" },
] as const;
export const fillVars = (body: string, vars: Record<string, string | null | undefined>) =>
  body.replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (m, k: string) => (k in vars ? vars[k] || "—" : m));

