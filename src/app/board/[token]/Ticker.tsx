// شريط الأخبار المتحرك أسفل الشاشة (CSS فقط)
export default function Ticker({ items }: { items: { text: string; tone?: "urgent" | "good" | "gold" }[] }) {
  if (items.length === 0) return null;
  const row = items.map((x, k) => (
    <span key={k} className={`mx-10 whitespace-nowrap ${x.tone === "urgent" ? "text-rose-300" : x.tone === "good" ? "text-emerald-300" : x.tone === "gold" ? "text-gold-300" : "text-white/85"}`}>{x.text}</span>
  ));
  const dur = Math.max(30, items.reduce((s, x) => s + x.text.length, 0) / 6);
  return (
    <div className="mt-4 flex items-center overflow-hidden rounded-2xl bg-white/[0.06] ring-1 ring-white/10">
      <div className="z-10 shrink-0 bg-gold-300 px-5 py-3 text-lg font-bold text-[#0b1f33]">أخبار</div>
      <div className="relative flex-1 overflow-hidden py-3 text-xl" dir="rtl">
        <div className="flex w-max" style={{ animation: `board-ticker ${dur}s linear infinite` }}>{row}{row}</div>
      </div>
    </div>
  );
}
