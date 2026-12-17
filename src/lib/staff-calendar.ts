// تقويم الموظف (iCal): مواعيده من المنصة في تقويم جواله (آيفون / جوجل / أوتلوك) عبر رابط سري للاشتراك
// التقويم يُقرأ من خوادم شركات التقويم، لذا العناوين عامة دائماً: لا أسماء عملاء ولا مبالغ ولا أرقام هوية،
// والتفاصيل تُفتح من الرابط داخل المنصة (بتسجيل الدخول).
import { taskNumber } from "./tasks";
import "server-only";
import { randomBytes } from "node:crypto";
import { BRAND } from "@/lib/brand";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import { DAY_MS, dateKey, riyadhHM, riyadhToday } from "@/lib/time";

export const newCalendarToken = () => randomBytes(24).toString("base64url");
export const validCalendarToken = (t: string) => /^[A-Za-z0-9_-]{32}$/.test(t);

type Ev = { uid: string; title: string; start: Date; minutes?: number; allDay?: boolean; endDay?: Date; path: string };

const pad = (n: number) => String(n).padStart(2, "0");
const utc = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
const day = (d: Date) => dateKey(d).replaceAll("-", "");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
// طيّ الأسطر الطويلة عند 75 بايت (RFC 5545) دون قطع حرف عربي
function fold(line: string) {
  const out: string[] = [];
  let cur = "", bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/** أحداث الموظف من 30 يوماً مضت إلى 6 أشهر قادمة */
export async function staffEvents(user: { id: string; employeeId: string | null }, now = new Date()): Promise<Ev[]> {
  const today = riyadhToday(now);
  const from = new Date(today.getTime() - 30 * DAY_MS), to = new Date(today.getTime() + 183 * DAY_MS);
  const range = { gte: from, lt: to };
  const [follows, meetings, actions, txs, deals, complaints, leaves, holidays, rooms, tasks] = await Promise.all([
    db.interaction.findMany({ where: { followUpAt: range, followUpDone: false, client: { archivedAt: null }, OR: [{ assigneeId: user.id }, { assigneeId: null, createdById: user.id }] }, select: { id: true, clientId: true, followUpAt: true } }),
    db.interaction.findMany({ where: { type: { in: ["MEETING", "VISIT", "CALL"] }, occurredAt: { gte: from, lt: to }, client: { archivedAt: null }, OR: [{ createdById: user.id }, { assigneeId: user.id }] }, select: { id: true, clientId: true, type: true, occurredAt: true, summary: true } }),
    db.meetingAction.findMany({ where: { assigneeId: user.id, dueAt: range, doneAt: null }, select: { id: true, dueAt: true, interaction: { select: { clientId: true } } } }),
    db.transaction.findMany({ where: { assigneeId: user.id, dueDate: range, stage: { kind: "OPEN" } }, select: { id: true, number: true, dueDate: true } }),
    db.deal.findMany({ where: { ownerId: user.id, nextStepAt: range, stage: { notIn: ["WON", "LOST"] } }, select: { id: true, nextStepAt: true } }),
    db.clientComplaint.findMany({ where: { assigneeId: user.id, dueAt: range, status: { not: "RESOLVED" } }, select: { id: true, dueAt: true } }),
    user.employeeId ? db.leaveRequest.findMany({ where: { employeeId: user.employeeId, status: "APPROVED", endDate: { gte: from }, startDate: { lt: to } }, select: { id: true, kind: true, startDate: true, endDate: true } }) : Promise.resolve([]),
    db.holiday.findMany({ where: { endDate: { gte: from }, startDate: { lt: to } }, select: { id: true, name: true, startDate: true, endDate: true } }),
    db.roomBooking.findMany({ where: { cancelledAt: null, startsAt: range, OR: [{ organizerId: user.id }, { attendees: { some: { id: user.id } } }] }, select: { id: true, startsAt: true, endsAt: true, room: { select: { name: true } } } }),
    db.task.findMany({ where: { assigneeId: user.id, status: "OPEN", dueAt: range }, select: { id: true, number: true, dueAt: true } }),
  ]);
  // متابعة بلا وقت محدد (منتصف الليل بتوقيت السعودية) تظهر طوال اليوم
  const timedOrDay = (d: Date) => (riyadhHM(d) === "00:00" ? { start: riyadhToday(d), allDay: true } : { start: d, minutes: 30 });
  const MEET = { MEETING: "اجتماع مع عميل", VISIT: "زيارة عميل", CALL: "مكالمة عميل" } as const;
  return [
    ...follows.map((f) => ({ uid: `fu-${f.id}`, title: "متابعة عميل", ...timedOrDay(f.followUpAt!), path: `/clients/directory/${f.clientId}?tab=communications` })),
    ...meetings.map((m) => ({
      uid: `mt-${m.id}`, title: m.summary.startsWith("موعد محجوز من البوابة") ? "موعد عميل محجوز من البوابة" : MEET[m.type as keyof typeof MEET],
      start: m.occurredAt, minutes: 45, path: `/clients/directory/${m.clientId}?tab=communications`,
    })),
    ...actions.map((a) => ({ uid: `ma-${a.id}`, title: "بند عمل من محضر اجتماع", start: a.dueAt!, allDay: true, path: `/clients/directory/${a.interaction.clientId}?tab=communications` })),
    ...txs.map((t) => ({ uid: `tx-${t.id}`, title: `موعد إنجاز المعاملة ${txNumber(t.number)}`, start: t.dueDate!, allDay: true, path: `/requests/all/${t.id}` })),
    ...deals.map((d) => ({ uid: `dl-${d.id}`, title: "الخطوة التالية في صفقة", start: d.nextStepAt!, allDay: true, path: `/clients/pipeline/${d.id}` })),
    ...complaints.map((c) => ({ uid: `cp-${c.id}`, title: "موعد حل شكوى", start: c.dueAt!, allDay: true, path: `/clients/complaints/${c.id}` })),
    ...leaves.map((l) => ({ uid: `lv-${l.id}`, title: l.kind === "LEAVE" ? "إجازة" : "طلب معتمد", start: l.startDate, endDay: l.endDate, allDay: true, path: "/me" })),
    ...rooms.map((r) => ({ uid: `rb-${r.id}`, title: `اجتماع في ${r.room.name}`, start: r.startsAt, minutes: Math.round((r.endsAt.getTime() - r.startsAt.getTime()) / 60000), path: `/me/rooms?d=${dateKey(riyadhToday(r.startsAt))}` })),
    // عنوان عام برقم المهمة فقط: نصها قد يحوي اسم عميل
    ...tasks.map((t) => ({ uid: `tk-${t.id}`, title: `مهمة مستحقة ${taskNumber(t.number)}`, start: t.dueAt!, allDay: true, path: `/tasks/${t.id}` })),
    ...holidays.map((h) => ({ uid: `hd-${h.id}`, title: `عطلة رسمية: ${h.name}`, start: h.startDate, endDay: h.endDate, allDay: true, path: "/" })),
  ];
}

/** ملف iCalendar كامل */
export function toIcs(events: Ev[], base: string, name: string, now = new Date()) {
  const L = [
    "BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${BRAND.short}//Platform//AR`, "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(name)}`, "X-WR-TIMEZONE:Asia/Riyadh", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H",
  ];
  const host = new URL(base).host;
  for (const e of events) {
    L.push("BEGIN:VEVENT", `UID:${e.uid}@${host}`, `DTSTAMP:${utc(now)}`, `SUMMARY:${esc(e.title)}`, `URL:${base}${e.path}`, `DESCRIPTION:${esc(`التفاصيل في المنصة: ${base}${e.path}`)}`);
    if (e.allDay) {
      const last = e.endDay ?? e.start;
      L.push(`DTSTART;VALUE=DATE:${day(e.start)}`, `DTEND;VALUE=DATE:${day(new Date(last.getTime() + DAY_MS))}`, "TRANSP:TRANSPARENT");
    } else {
      L.push(`DTSTART:${utc(e.start)}`, `DTEND:${utc(new Date(e.start.getTime() + (e.minutes ?? 30) * 60_000))}`);
      L.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:تذكير", "TRIGGER:-PT15M", "END:VALARM");
    }
    L.push("END:VEVENT");
  }
  L.push("END:VCALENDAR");
  return L.map(fold).join("\r\n") + "\r\n";
}
