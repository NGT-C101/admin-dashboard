import { formatHijri } from "@/lib/format";
import { currentOccasion } from "@/lib/occasion";
import { CalendarDays, Moon, Sparkles } from "lucide-react";

const greg = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Riyadh" });

// التاريخ الهجري بجانب الميلادي في الشريط العلوي، وشارة المناسبة إن وُجدت
export default function HeaderDate() {
  const now = new Date();
  const occ = currentOccasion(now);
  return (
    <div className="hdr-date" title="التاريخ بتوقيت الرياض">
      {occ ? (
        <span className={`hdr-occ occ-${occ.key}`}>
          {occ.key === "ramadan" ? <Moon size={14} aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
          {occ.label}
        </span>
      ) : <CalendarDays size={15} className="hdr-date-ic" aria-hidden="true" />}
      <span className="hdr-date-txt">
        <b>{formatHijri(now)}</b>
        <span>{greg.format(now)}</span>
      </span>
    </div>
  );
}
