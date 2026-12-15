import Link from "next/link";

// تبويبات بتتغيّر من الرابط (?tab=...) — بتصميم تبويبات ملف العميل: النشط ذهبي بتوهّج سفلي
export default function Tabs({ base, current, tabs }: {
  base: string;
  current: string;
  tabs: { key: string; label: string; count?: number }[];
}) {
  return (
    <nav className="ng-tabs" aria-label="التبويبات">
      {tabs.map((t) => {
        const active = t.key === current;
        return (
          <Link key={t.key} href={t.key === tabs[0].key ? base : `${base}?tab=${t.key}`} scroll={false}
            aria-current={active ? "page" : undefined} className={`ng-tab ${active ? "is-on" : ""}`}>
            {t.label}
            {t.count !== undefined && <span className="ng-count">{t.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
