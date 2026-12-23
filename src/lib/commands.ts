// أوامر Ctrl K: تنفّذ مش بس تبحث. الصفحات نفسها تتحقق من الصلاحية، والأوامر فقط تختصر الطريق.
export type Command = { id: string; label: string; hint?: string; words: string; href?: string; focus?: string; tab?: string; event?: string };

export const GLOBAL_COMMANDS: Command[] = [
  { id: "new-tx", label: "معاملة جديدة", words: "انشاء فتح معامله جديده", href: "/requests/all/new" },
  { id: "new-quote", label: "عرض سعر جديد", words: "عرض سعر جديد تسعير", href: "/requests/quotes/new" },
  { id: "new-invoice", label: "فاتورة جديدة", words: "فاتوره جديده اصدار", href: "/accounts/invoices/new" },
  { id: "new-client", label: "عميل جديد", words: "اضافه عميل جديد", href: "/clients/directory#new-client" },
  { id: "today", label: "افتح «يومي»", words: "يومي مهامي اليوم", href: "/requests/today" },
  { id: "board", label: "لوحة المتابعة (Kanban)", words: "لوحه متابعه كانبان", href: "/requests/tracking?view=board" },
  { id: "workload", label: "ضغط العمل على الفريق", words: "ضغط عمل فريق جدول", href: "/requests/workload" },
  { id: "notifs", label: "الإشعارات", words: "اشعارات تنبيهات", href: "/notifications" },
  { id: "appearance", label: "المظهر: الثيم وحجم الخط والكثافة", words: "مظهر ثيم خط داكن فاتح كثافه", href: "/account#appearance" },
  { id: "dark", label: "تبديل الوضع الداكن/الفاتح", words: "داكن فاتح ليلي وضع", event: "ngt:toggle-theme" },
  { id: "design", label: "نظام التصميم (الألوان والمكوّنات)", words: "نظام تصميم الوان مكونات", href: "/design" },
  { id: "whatsnew", label: "ما الجديد في المنصة", words: "جديد تحديث تحديثات اخبار", event: "ngt:whatsnew" },
  { id: "tour", label: "جولة تعريفية بالمنصة", words: "جوله تعريف شرح مساعده", event: "ngt:tour" },
  { id: "focus", label: "وضع التركيز (إخفاء القائمة)", words: "تركيز اخفاء القائمه ملء الشاشه", event: "ngt:focus" },
  { id: "shortcuts", label: "اختصارات لوحة المفاتيح", words: "اختصارات كيبورد", event: "ngt:shortcuts" },
];

// أوامر حسب الصفحة الحالية
export function contextCommands(pathname: string): Command[] {
  if (/^\/requests\/all\/[a-z0-9]{20,40}$/.test(pathname)) return [
    { id: "tx-comment", label: "أضف تعليقاً على المعاملة", hint: "هذه المعاملة", words: "تعليق اضافه ملاحظه", tab: "overview", focus: 'textarea[name="note"]' },
    { id: "tx-stage", label: "غيّر المرحلة", hint: "هذه المعاملة", words: "مرحله تغيير نقل", tab: "overview", focus: 'select[name="stageId"]' },
    { id: "tx-assign", label: "أسند لموظف آخر", hint: "هذه المعاملة", words: "اسناد موظف تحويل", tab: "overview", focus: 'select[name="assigneeId"]' },
    { id: "tx-docs", label: "افتح المستندات", hint: "هذه المعاملة", words: "مستندات ملفات مرفقات", tab: "docs" },
    { id: "tx-path", label: "افتح مسار التنفيذ", hint: "هذه المعاملة", words: "مسار خطوات تنفيذ", tab: "path" },
    { id: "tx-quality", label: "الجودة والمالية", hint: "هذه المعاملة", words: "جوده ماليه فاتوره رسوم", tab: "quality" },
    { id: "tx-log", label: "سجل الإجراءات", hint: "هذه المعاملة", words: "سجل اجراءات تصعيد", tab: "log" },
    { id: "tx-print", label: "اطبع الصفحة", hint: "هذه المعاملة", words: "طباعه", event: "ngt:print" },
  ];
  if (/^\/clients\/directory\/[a-z0-9]{20,40}$/.test(pathname)) return [
    { id: "cl-report", label: "التقرير الشهري للعميل", hint: "هذا العميل", words: "تقرير شهري", href: `${pathname}/report` },
    { id: "cl-print", label: "اطبع الصفحة", hint: "هذا العميل", words: "طباعه", event: "ngt:print" },
  ];
  return [];
}

// مطابقة مرنة: تتجاهل الهمزات والتاء المربوطة والألف المقصورة
export const norm = (s: string) => s.toLowerCase().replace(/[إأآا]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ًٌٍَُِّْـ]/g, "").trim();
export function matchCommands(q: string, list: Command[]) {
  const t = norm(q.replace(/^>\s*/, ""));
  if (!t) return q.trim().startsWith(">") ? list : [];
  const parts = t.split(/\s+/);
  return list.filter((c) => { const hay = norm(`${c.label} ${c.words}`); return parts.every((p) => hay.includes(p)); }).slice(0, 6);
}
