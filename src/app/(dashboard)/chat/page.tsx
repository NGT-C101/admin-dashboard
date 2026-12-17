// المحادثة الداخلية للفريق: قائمة المحادثات، ومحادثة مفتوحة، وبدء محادثة أو مجموعة جديدة
import Link from "next/link";
import { ArrowRight, BellOff, BellRing, LogOut, MessageSquarePlus, Users, UsersRound } from "lucide-react";
import ChatThread from "@/components/chat/ChatThread";
import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { CHAT_PAGE, membership, myRooms, toMsg } from "@/lib/chat";
import { db } from "@/lib/db";
import { DEPARTMENT_LABELS } from "@/lib/nav";
import { addGroupMembers, createGroup, leaveGroup, startDirect, toggleChatMute } from "./actions";

export const metadata = { title: "المحادثة" };
export const dynamic = "force-dynamic";
const WHEN = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { day: "numeric", month: "short", timeZone: "Asia/Riyadh" });
const HM = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Riyadh" });

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const me = await requireUser();
  const { r } = await searchParams;
  const [rooms, people] = await Promise.all([
    myRooms(me.id),
    db.user.findMany({ where: { active: true, id: { not: me.id } }, orderBy: { name: "asc" }, select: { id: true, name: true, department: true } }),
  ]);
  const mem = r ? await membership(r, me.id) : null;
  const room = mem
    ? await db.chatRoom.findUnique({
        where: { id: r! },
        select: {
          id: true, kind: true, name: true,
          members: { orderBy: { joinedAt: "asc" }, select: { userId: true, user: { select: { name: true, active: true } } } },
          messages: { orderBy: { createdAt: "desc" }, take: CHAT_PAGE, include: { user: { select: { name: true } } } },
        },
      })
    : null;
  if (room) await db.chatMember.update({ where: { roomId_userId: { roomId: room.id, userId: me.id } }, data: { lastReadAt: new Date() } });
  const others = room?.members.filter((m) => m.userId !== me.id) ?? [];
  const title = room ? (room.kind === "GROUP" ? room.name ?? "مجموعة" : others[0]?.user.name ?? "محادثة") : null;
  const notIn = room ? people.filter((p) => !room.members.some((m) => m.userId === p.id)) : [];
  const today = new Date().toDateString();
  const dept = (d: keyof typeof DEPARTMENT_LABELS | null) => (d ? DEPARTMENT_LABELS[d] : "");

  const People = ({ name }: { name: string }) => (
    <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-neutral-200 p-2">
      {people.map((p) => (
        <label key={p.id} className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-neutral-50">
          <input type="checkbox" name={name} value={p.id} className="size-4 accent-brand-600" /> {p.name}
          {p.department && <span className="text-xs text-neutral-400">{dept(p.department)}</span>}
        </label>
      ))}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className={room ? "hidden lg:block" : ""}><PageHeader title="المحادثة" /></div>
      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        {/* القائمة (تختفي على الجوال عند فتح محادثة) */}
        <aside className={`space-y-3 ${room ? "hidden lg:block" : ""}`} aria-label="المحادثات">
          <details className="card group">
            <summary className="flex cursor-pointer items-center gap-2 p-4 font-semibold"><MessageSquarePlus size={18} aria-hidden="true" /> محادثة جديدة</summary>
            <div className="space-y-4 border-t border-neutral-100 p-4">
              <form action={startDirect} className="space-y-2">
                <label className="block text-sm"><span className="mb-1 block text-xs text-neutral-500">مع زميل</span>
                  <select name="userId" required defaultValue="" className="input">
                    <option value="" disabled>اختر الزميل</option>
                    {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.department ? ` — ${dept(p.department)}` : ""}</option>)}
                  </select>
                </label>
                <button className="btn-primary w-full">بدء المحادثة</button>
              </form>
              <div className="border-t border-neutral-100 pt-4">
                <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><UsersRound size={16} aria-hidden="true" /> مجموعة جديدة</p>
                <ActionForm action={createGroup} submitLabel="إنشاء المجموعة" className="space-y-2">
                  <input name="name" required minLength={2} maxLength={80} placeholder="اسم المجموعة (مثل: فريق التأسيس)" aria-label="اسم المجموعة" className="input" />
                  <People name="members" />
                </ActionForm>
              </div>
            </div>
          </details>

          <nav className="card overflow-hidden">
            {rooms.length === 0 ? <p className="p-5 text-sm text-neutral-500">لا توجد محادثات بعد — ابدأ محادثة مع زميل أو أنشئ مجموعة.</p> : (
              <ul className="divide-y divide-neutral-100">
                {rooms.map((x) => (
                  <li key={x.id}>
                    <Link href={`/chat?r=${x.id}`} prefetch={false} aria-current={x.id === room?.id ? "page" : undefined}
                      className={`flex items-start gap-3 p-3 transition hover:bg-neutral-50 ${x.id === room?.id ? "bg-[#fbf5e6]" : ""}`}>
                      <span className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${x.kind === "GROUP" ? "bg-[#0d1a3d] text-[#e7cf95]" : "bg-neutral-200 text-neutral-700"}`} aria-hidden="true">
                        {x.kind === "GROUP" ? <Users size={16} /> : x.title.trim().charAt(0)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <b className={`truncate text-sm ${x.inactive ? "text-neutral-400" : ""}`}>{x.title}</b>
                          <span className="shrink-0 text-[11px] text-neutral-400">{x.lastMessageAt.toDateString() === today ? HM.format(x.lastMessageAt) : WHEN.format(x.lastMessageAt)}</span>
                        </span>
                        <span className="flex items-center justify-between gap-2">
                          <span className={`truncate text-xs ${x.unread ? "font-semibold text-neutral-800" : "text-neutral-500"}`}>{x.preview}</span>
                          {x.unread > 0 && <span className="shrink-0 rounded-full bg-emerald-600 px-1.5 text-[11px] leading-5 text-white">{x.unread}</span>}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </nav>
          <p className="px-1 text-xs text-navy-100">المحادثة للتنسيق الداخلي بين الفريق. لا تُرسل فيها كلمات مرور أو بيانات دخول العملاء — مكانها خزنة العميل.</p>
        </aside>

        {/* المحادثة المفتوحة */}
        {room ? (
          <section className="card flex h-[calc(100dvh-12rem)] min-h-[24rem] flex-col overflow-hidden lg:h-[calc(100dvh-18rem)]" aria-label={`محادثة ${title}`}>
            <header className="flex flex-wrap items-center gap-2 border-b border-neutral-100 p-3">
              <Link href="/chat" prefetch={false} className="rounded-lg p-1.5 hover:bg-neutral-100 lg:hidden" aria-label="كل المحادثات"><ArrowRight size={18} aria-hidden="true" /></Link>
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-semibold">{title}</h2>
                <p className="truncate text-xs text-neutral-500">
                  {room.kind === "GROUP" ? `${room.members.length} أعضاء: ${room.members.map((m) => (m.userId === me.id ? "أنت" : m.user.name)).join("، ")}` : others[0] && !others[0].user.active ? "حساب موقوف" : "محادثة خاصة"}
                </p>
              </div>
              <form action={toggleChatMute}>
                <input type="hidden" name="roomId" value={room.id} />
                <button className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-neutral-600 hover:bg-neutral-100" aria-label={mem!.muted ? "تفعيل إشعارات هذه المحادثة" : "كتم إشعارات هذه المحادثة"}>
                  {mem!.muted ? <><BellOff size={15} aria-hidden="true" /> مكتومة</> : <><BellRing size={15} aria-hidden="true" /> كتم</>}
                </button>
              </form>
              {room.kind === "GROUP" && (
                <>
                  {notIn.length > 0 && (
                    <details className="relative">
                      <summary className="cursor-pointer rounded-lg px-2 py-1.5 text-xs text-neutral-600 hover:bg-neutral-100">+ إضافة أعضاء</summary>
                      <form action={addGroupMembers} className="absolute end-0 z-20 mt-1 w-64 space-y-2 rounded-xl bg-white p-3 shadow-xl ring-1 ring-neutral-200">
                        <input type="hidden" name="roomId" value={room.id} />
                        <div className="max-h-56 space-y-1 overflow-y-auto">
                          {notIn.map((p) => <label key={p.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="members" value={p.id} className="size-4 accent-brand-600" /> {p.name}</label>)}
                        </div>
                        <button className="btn-primary w-full !py-1.5 text-sm">إضافة</button>
                      </form>
                    </details>
                  )}
                  <form action={leaveGroup} >
                    <input type="hidden" name="roomId" value={room.id} />
                    <button className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-rose-700 hover:bg-rose-50"><LogOut size={14} aria-hidden="true" /> مغادرة</button>
                  </form>
                </>
              )}
            </header>
            <ChatThread key={room.id} roomId={room.id} group={room.kind === "GROUP"} initial={[...room.messages].reverse().map((m) => toMsg(m, me.id))} />
          </section>
        ) : (
          <div className="card hidden items-center justify-center p-10 text-center text-sm text-neutral-500 lg:flex">
            {r ? "المحادثة غير موجودة أو لست عضواً فيها." : "اختر محادثة من القائمة، أو ابدأ محادثة جديدة."}
          </div>
        )}
      </div>
    </div>
  );
}
