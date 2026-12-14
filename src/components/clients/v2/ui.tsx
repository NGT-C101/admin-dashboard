// عناصر هوية قسم العملاء: عنوان القسم، البطاقة الزجاجية، مربع الأيقونة الذهبية، الشارات
import type { LucideIcon } from "lucide-react";

export function SectionHead({ icon: Icon, title, sub, actions }: { icon: LucideIcon; title: string; sub?: string; actions?: React.ReactNode }) {
  return (
    <div className="cl-head flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2.5"><Icon size={30} strokeWidth={1.7} className="cl-head-ic shrink-0" aria-hidden="true" />{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Glass({ className = "", children, as: Tag = "section" }: { className?: string; children: React.ReactNode; as?: "section" | "div" | "li" | "article" }) {
  return <Tag className={`cl-glass ${className}`}>{children}</Tag>;
}

export function Ico({ icon: Icon, size = 48, iconSize }: { icon: LucideIcon; size?: number; iconSize?: number }) {
  return (
    <span className="cl-ico shrink-0" style={{ width: size, height: size }} aria-hidden="true">
      <Icon size={iconSize ?? Math.round(size * 0.5)} strokeWidth={1.7} />
    </span>
  );
}

/** عنوان بطاقة زجاجية: أيقونة ذهبية + عنوان + وصف */
export function CardHead({ icon: Icon, title, sub, end }: { icon: LucideIcon; title: string; sub?: string; end?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <h3 className="cl-card-title flex items-center gap-2"><Icon size={26} strokeWidth={1.7} className="cl-gold-ic shrink-0" aria-hidden="true" />{title}</h3>
        {sub && <p className="cl-muted mt-1 text-[13px]">{sub}</p>}
      </div>
      {end}
    </div>
  );
}

export const TONE_CHIP = { ok: "cl-chip cl-chip-ok", warn: "cl-chip cl-chip-warn", bad: "cl-chip cl-chip-bad", info: "cl-chip cl-chip-info", muted: "cl-chip cl-chip-muted" } as const;
export function Chip({ tone, children }: { tone: keyof typeof TONE_CHIP; children: React.ReactNode }) {
  return <span className={TONE_CHIP[tone]}>{children}</span>;
}

/** إخفاء رقم مع إبقاء آخر 4 خانات */
export const mask = (v?: string | null) => (v ? `${"*".repeat(Math.max(2, Math.min(6, v.length - 4)))}${v.slice(-4)}` : "—");
