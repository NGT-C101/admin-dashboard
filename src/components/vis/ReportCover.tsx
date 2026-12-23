import Image from "next/image";
import { BRAND } from "@/lib/brand";

// غلاف احترافي للتقرير الشهري (صفحة أولى مستقلة في الطباعة/PDF): الشعار، اسم العميل، الشهر، ومؤشرات بالرسوم
type Stat = { label: string; value: number };
function Ring({ pct, label, color }: { pct: number | null; label: string; color: string }) {
  const r = 34, c = 2 * Math.PI * r, p = pct === null ? 0 : Math.max(0, Math.min(100, pct));
  return (
    <figure className="rc-ring">
      <svg viewBox="0 0 84 84" width="96" height="96" aria-hidden="true">
        <circle cx="42" cy="42" r={r} fill="none" stroke="#e8ebf2" strokeWidth="8" />
        <circle cx="42" cy="42" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(p / 100) * c} ${c}`} transform="rotate(-90 42 42)" />
        <text x="42" y="47" textAnchor="middle" fontSize="17" fontWeight="800" fill="#0e1a33">{pct === null ? "—" : `${Math.round(p)}%`}</text>
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

export default function ReportCover({ client, month, stats, donePct, compliancePct, stages }: {
  client: string; month: string; stats: Stat[]; donePct: number | null; compliancePct: number | null;
  stages: { name: string; n: number; color: string }[];
}) {
  const total = stages.reduce((a, s) => a + s.n, 0);
  return (
    <section className="rc" aria-label="غلاف التقرير">
      <div className="rc-band">
        <Image src={BRAND.logoOnDark} alt={BRAND.short} width={180} height={100} className="rc-logo" />
        <p className="rc-kicker">التقرير الشهري</p>
        <h1 className="rc-client">{client}</h1>
        <p className="rc-month">{month}</p>
      </div>
      <div className="rc-body">
        <div className="rc-stats">
          {stats.map((s) => <div key={s.label}><b>{s.value}</b><span>{s.label}</span></div>)}
        </div>
        <div className="rc-rings">
          <Ring pct={donePct} label="نسبة الإنجاز من معاملات الشهر" color="#0e9f7e" />
          <Ring pct={compliancePct} label="متوسط الامتثال النظامي للشركات" color="#2a5bd7" />
        </div>
        {total > 0 && (
          <div className="rc-stages">
            <p>توزيع المعاملات حسب الحالة</p>
            <div className="rc-stack">{stages.filter((s) => s.n).map((s) => <i key={s.name} style={{ flex: s.n, background: s.color }} title={`${s.name}: ${s.n}`} />)}</div>
            <ul>{stages.filter((s) => s.n).map((s) => <li key={s.name}><i style={{ background: s.color }} />{s.name} <b>{s.n}</b></li>)}</ul>
          </div>
        )}
      </div>
      <footer className="rc-foot">{BRAND.company} · {BRAND.slogan}</footer>
    </section>
  );
}
