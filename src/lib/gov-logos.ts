// شعارات الجهات الحكومية الثابتة (ملفات في public/logos/gov) — وإن لم يوجد ملف تظهر أيقونة بديلة
export type GovKey = "moc" | "balady" | "civil" | "zatca" | "gosi" | "hrsd" | "qiwa" | "chamber" | "spl" | "misa" | "mim" | "absher" | "muqeem" | "nafath" | "sbc" | "mudad";

export const GOV: Record<GovKey, { name: string; short: string }> = {
  moc: { name: "وزارة التجارة", short: "التجارة" },
  balady: { name: "منصة بلدي", short: "بلدي" },
  civil: { name: "المديرية العامة للدفاع المدني", short: "الدفاع المدني" },
  zatca: { name: "هيئة الزكاة والضريبة والجمارك", short: "الزكاة والضريبة" },
  gosi: { name: "المؤسسة العامة للتأمينات الاجتماعية", short: "التأمينات" },
  hrsd: { name: "وزارة الموارد البشرية والتنمية الاجتماعية", short: "الموارد البشرية" },
  qiwa: { name: "منصة قوى", short: "قوى" },
  chamber: { name: "الغرفة التجارية", short: "الغرفة" },
  spl: { name: "سبل — العنوان الوطني", short: "العنوان الوطني" },
  misa: { name: "وزارة الاستثمار", short: "الاستثمار" },
  mim: { name: "وزارة الصناعة والثروة المعدنية", short: "الصناعة" },
  absher: { name: "أبشر", short: "أبشر" },
  muqeem: { name: "مقيم", short: "مقيم" },
  nafath: { name: "النفاذ الوطني الموحد", short: "نفاذ" },
  sbc: { name: "المركز السعودي للأعمال", short: "المركز السعودي للأعمال" },
  mudad: { name: "منصة مُدد — حماية الأجور", short: "مُدد" },
};

/** الشعارات الموجودة فعلاً في public/logos/gov (يُحدَّث عند إضافة ملف) */
export const GOV_LOGO_FILES: Partial<Record<GovKey, string>> = {
  misa: "misa.svg",
  zatca: "zatca.svg",
  hrsd: "hrsd.svg",
  qiwa: "qiwa.png",
  spl: "spl.svg",
  gosi: "gosi.svg",
  nafath: "nafath.svg",
  balady: "balady.png",
  absher: "absher.png",
  muqeem: "muqeem.png",
  civil: "civil.png",
  chamber: "chamber.png",
  moc: "moc.png",
  mim: "mim.png",
  mudad: "mudad.png",
  sbc: "sbc.png",
};

/** شعارات عريضة (نص بجانب الرمز) تُعرض في مربع أعرض */
export const GOV_LOGO_WIDE: ReadonlySet<GovKey> = new Set(["misa", "zatca", "hrsd", "nafath", "balady", "absher", "muqeem", "chamber", "mim", "mudad", "sbc"]);

export const govLogoUrl = (k: GovKey) => (GOV_LOGO_FILES[k] ? `/logos/gov/${GOV_LOGO_FILES[k]}` : null);

/** الجهة المصدرة لبند الالتزامات/الترخيص */
export function licenseGov(key: string, title: string): GovKey | null {
  const byKind: Record<string, GovKey> = {
    CR: "moc", MUNICIPAL: "balady", CIVIL_DEFENSE: "civil", ZAKAT: "zatca", VAT: "zatca", GOSI: "gosi",
    SAUDIZATION: "qiwa", CHAMBER: "chamber", NATIONAL_ADDRESS: "spl", WAGE_PROTECTION: "mudad",
  };
  if (byKind[key]) return byKind[key];
  const t = title;
  if (/استثمار/.test(t)) return "misa";
  if (/صناع/.test(t)) return "mim";
  if (/بلدي|بلدية/.test(t)) return "balady";
  if (/دفاع/.test(t)) return "civil";
  if (/زكاة|ضريب/.test(t)) return "zatca";
  if (/تأمينات/.test(t)) return "gosi";
  if (/تجار|سجل/.test(t)) return "moc";
  return null;
}

/** شعار الجهة الحكومية من اسمها في قائمة الجهات (لبطاقات المعاملات) */
export function entityGov(name: string | null | undefined): GovKey | null {
  const t = name ?? "";
  const rules: [RegExp, GovKey][] = [
    [/المركز السعودي للأعمال/, "sbc"], [/قوى/, "qiwa"], [/مُ?دد|حماية الأجور/, "mudad"], [/التأمينات/, "gosi"],
    [/الموارد البشرية/, "hrsd"], [/الاستثمار/, "misa"], [/الصناعة/, "mim"], [/بلدي|البلدي/, "balady"],
    [/الدفاع المدني/, "civil"], [/الغرفة/, "chamber"], [/الزكاة|الضريبة/, "zatca"], [/سبل|العنوان الوطني|البريد/, "spl"],
    [/مقيم/, "muqeem"], [/أبشر/, "absher"], [/نفاذ/, "nafath"], [/وزارة التجارة/, "moc"],
  ];
  return rules.find(([re]) => re.test(t))?.[1] ?? null;
}
