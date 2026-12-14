import Link from "next/link";
import { AlarmClock, Briefcase, CheckCircle2, ClipboardList, Handshake, HeartPulse, MessageSquareWarning, PhoneCall, Printer, UserPlus } from "lucide-react";
import FawziAskCard from "@/components/FawziAskCard";
import Kpi from "@/components/ui/Kpi";
import { weeklyNarrative } from "../fawzi-client-actions";
import { fawziOn } from "@/lib/fawzi-settings";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { weeklyReport } from "@/lib/client-weekly";
import { formatDate } from "@/lib/format";
import { DAY_MS, dateKey } from "@/lib/time";

export const metadata = { title: "التقرير الأسبوعي للعملاء" };
const int = (n: number) => Math.round(n).toLocaleString("en-US");

export default async function WeeklyPage({ searchParams }: { searchParams: Promise<{ end?: string }> }) {
  await requireSection("clients", "MANAGE");
  const { end } = await searchParams;
  const r = await weeklyReport(end);
  const prev = dateKey(new Date(r.end.getTime() - 7 * DAY_MS)), next = dateKey(new Date(r.end.getTime() + 7 * DAY_MS));
  const isCurrent = r.end.getTime() >= Date.now() - DAY_MS;

  return (
    <div className="space-y-6">
      <PageHeader title="التقرير الأسبوعي للعملاء" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "التقرير الأسبوعي" }]}
        actions={<div className="flex flex-wrap gap-2 print:hidden">
          <Link href={`/clients/weekly?end=${prev}`} className="btn-secondary !py-1.5">الأسبوع السابق</Link>
          {!isCurrent && <Link href={`/clients/weekly?end=${next}`} className="btn-secondary !py-1.5">الأسبوع التالي</Link>}
          <Link href="/clients/transfer" className="btn-secondary !py-1.5">نقل العملاء</Link>
        </div>} />
      <p className="text-sm text-navy-100">
        من {formatDate(r.start)} إلى {formatDate(new Date(r.end.getTime() - DAY_MS))}. يصل ملخّصه لأصحاب الإدارة الكاملة على العملاء صباح كل أحد.
        <span className="ms-2 inline-flex items-center gap-1 text-xs print:hidden"><Printer size={13} /> للطباعة استخدم طباعة المتصفح.</span>
      </p>

      {(await fawziOn()) && (
        <div className="print:hidden">
          <FawziAskCard title="قراءة التقرير" label="اقرأ لي التقرير وقارنه بالأسبوع السابق" busyText="فوزي يقرأ أرقام الأسبوع…"
            hint="يُرسل للمساعد الأعداد وأسماء مديري الحسابات فقط، بلا مبالغ ولا أسماء عملاء." run={weeklyNarrative.bind(null, end)} />
        </div>
      )}
      <section className="space-y-3">
        <h2 className="font-semibold text-white">النمو والمبيعات</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="عملاء جدد" value={r.newClients} icon={UserPlus} hint={`و${r.newLeads} عميل محتمل`} />
          <Kpi label="صفقات جديدة" value={r.dealsNew} icon={Handshake} />
          <Kpi label="صفقات مكسوبة" value={r.dealsWon} icon={CheckCircle2} tone="text-emerald-300" hint={`${int(r.wonValue)} ر.س · خسارة ${r.dealsLost}`} />
          <Kpi label="معاملات جديدة" value={r.txNew} icon={ClipboardList} hint={`أتعاب ${int(r.txFees)} ر.س · أُنجز ${r.txDone}`} />
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold text-white">الخدمة والعلاقة</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="تواصل مسجّل" value={r.contacts} icon={PhoneCall} />
          <Kpi label="متابعات متأخرة" value={r.followLate} icon={AlarmClock} tone={r.followLate ? "text-rose-300" : "text-white"} />
          <Kpi label="شكاوى الأسبوع" value={r.compOpened} icon={MessageSquareWarning} hint={`حُلّ ${r.compResolved} · مفتوحة ${r.compOpen} (متأخرة ${r.compLate})`} />
          <Kpi label="معرّضون للفقد" value={r.atRisk} icon={HeartPulse} tone={r.atRisk ? "text-rose-300" : "text-white"} hint={`و${r.watch} يحتاجون متابعة`} />
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold text-white">خلال الأسبوعين القادمين</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="سجلات تجارية تنتهي" value={r.crSoon} icon={Briefcase} />
          <Kpi label="عقود تنتهي دون تجديد تلقائي" value={r.contractsSoon} icon={ClipboardList} />
        </div>
      </section>

      <section className="card overflow-x-auto p-0">
        <h2 className="p-5 pb-2 font-semibold">أداء مديري الحسابات</h2>
        <table className="table min-w-[640px]">
          <thead><tr><th>الموظف</th><th>العملاء</th><th>تواصل الأسبوع</th><th>متابعات متأخرة</th><th>معاملات جديدة</th><th>صفقات مكسوبة</th><th>معرّضون للفقد</th></tr></thead>
          <tbody>
            {r.perManager.map((m) => (
              <tr key={m.id || "none"}>
                <td>{m.id ? <Link href={`/clients/directory?manager=${m.id}`} className="link">{m.name}</Link> : <span className="text-neutral-500">{m.name}</span>}</td>
                <td className="tabular-nums">{m.clients}</td>
                <td className="tabular-nums">{m.id ? m.contacts : "—"}</td>
                <td className={`tabular-nums ${m.followLate ? "font-semibold text-rose-600" : ""}`}>{m.id ? m.followLate : "—"}</td>
                <td className="tabular-nums">{m.txNew}</td>
                <td className="tabular-nums">{m.id ? m.won : "—"}</td>
                <td className={`tabular-nums ${m.risk ? "font-semibold text-rose-600" : ""}`}>{m.risk ? <Link href={`/clients/directory?manager=${m.id || "none"}&health=risk`} className="hover:underline">{m.risk}</Link> : 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
