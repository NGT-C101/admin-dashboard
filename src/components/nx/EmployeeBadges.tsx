// غلاف الإنجازات في ملف الموظف: نقاط الشهر وترتيبه وشاراته (من لوحة الشرف)
import Link from "next/link";
import { Trophy } from "lucide-react";
import { BADGES, leaderboard } from "@/lib/points";
import { currentMonthKey } from "@/lib/time";

export default async function EmployeeBadges({ userId, firstName }: { userId: string | null; firstName: string }) {
  if (!userId) return null;
  const rows = await leaderboard(currentMonthKey());
  const me = rows.find((r) => r.userId === userId);
  if (!me) return null;
  const earned = new Set(me.badges.map((b) => b.key));
  // الشارات المكتسبة أولاً ثم المتاحة (باهتة) لتحفيز الموظف
  const all = Object.values(BADGES).filter((b) => !/^m\d+$/.test(b.key) || earned.has(b.key));
  const next = !earned.has("m10") && !earned.has("m50") && !earned.has("m100") && !earned.has("m500") ? BADGES.m10 : null;
  const list = [...me.badges, ...all.filter((b) => !earned.has(b.key)), ...(next ? [next] : [])];

  return (
    <section className="emp-cover" aria-label="إنجازات الموظف هذا الشهر">
      <div className="emp-cover-stats">
        <span className="emp-cover-ic" aria-hidden="true"><Trophy size={20} /></span>
        <div>
          <div className="emp-cover-title">إنجازات {firstName} هذا الشهر</div>
          <div className="emp-cover-sub">
            <b>{me.points.toLocaleString("en")}</b> نقطة · الترتيب <b>{me.rank}</b> من {rows.length} · {me.done} {me.done === 1 ? "معاملة منجزة" : "معاملات منجزة"}
          </div>
        </div>
        <Link href="/leaderboard" className="emp-cover-link">لوحة الشرف</Link>
      </div>
      <ul className="emp-badges">
        {list.map((b) => {
          const on = earned.has(b.key);
          return (
            <li key={b.key} className="emp-badge" data-on={on} title={`${b.label}: ${b.hint}${on ? "" : " (لم تُكتسب بعد)"}`}>
              <span className="emp-badge-medal" aria-hidden="true">{b.icon}</span>
              <span className="emp-badge-label">{b.label}</span>
              {!on && <span className="sr-only">لم تُكتسب بعد</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
