import { MODULE_COLORS, SECTION_MODULE } from "@/lib/module-colors";
import { canDecideViolations, decisionQueueWhere } from "@/lib/discipline";
import { AnnouncementsStrip } from "@/components/announcements/AnnouncementParts";
import { userDepartment, visibleWhere } from "@/lib/announcements";
import { advanceQueueWhere } from "@/lib/advances";
import Link from "next/link";
import { ArrowLeft, BarChart3, CalendarClock, ClipboardList, Clock, FileBarChart2, FolderOpen, Handshake, Megaphone, Moon, Sun, Sunrise, Plus, Settings, Users, Wallet } from "lucide-react";
import { getClientAlerts } from "@/lib/client-alerts";
import { getHrAlerts } from "@/lib/hr-alerts";
import AttendanceWidget from "@/components/AttendanceWidget";
import OccasionsStrip from "@/components/OccasionsStrip";
import { getOccasions } from "@/lib/occasions";
import Image from "next/image";
import { riyadhToday } from "@/lib/time";
import { daysUntil, endOfToday } from "@/lib/clients";
import { can, canAccess, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { formatDateLong } from "@/lib/format";
import { countText } from "@/lib/hr";
import { pendingForWhere } from "@/lib/leave";
import { awaitingDeliveryWhere } from "@/lib/deliveries";
import { myQueueWhere } from "@/lib/letters";
import { purchaseQueueWhere } from "@/lib/purchases";
import { awaitingAcceptanceWhere, decidableExtensionsWhere } from "@/lib/transactions";
import { SECTIONS, findSection } from "@/lib/nav";
import HomeNx from "@/components/nx/HomeNx";
import DueDate from "@/components/ui/DueDate";
import MyDay from "@/components/ease/MyDay";
import HomeCustomizer from "@/components/vis/HomeCustomizer";
import { GREETING, dayPart, riyadhHour } from "@/lib/greeting";
import { canSeeExecutive } from "@/lib/executive";
import { sourcesFor } from "@/lib/report-builder";

const SECTION_ICONS = { users: Users, handshake: Handshake, clipboard: ClipboardList, folder: FolderOpen, wallet: Wallet, megaphone: Megaphone, clock: Clock };

export default async function HomePage({ searchParams }: { searchParams: Promise<{ p?: string; d?: string; g?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const occasions = await getOccasions(14);
  const open = { stage: { kind: "OPEN" as const } };
  const today = riyadhToday();
  const seeRequests = can(user, "requests");
  const showCenter = seeRequests || can(user, "clients"); // «مركز المتابعة» يعرض «تحتاج إجراء» بنفسه
  const manageHr = can(user, "employees", "MANAGE");

  const [overdueTx, clientAlerts, myFollowUps, hrAlerts, me,
    pendingApprovals, myUpcoming, draftPayroll, awaitingDelivery, toAccept, toDecide, lettersQueue, lettersAssigned, myCustodyAck, purchaseQueue, advanceQueue, myViolations, violationQueue, goalsToAgree, lowSurveys, contentReview, myContent] = await Promise.all([
    db.transaction.count({ where: { ...open, dueDate: { lt: new Date() }, waitingSince: null } }),
    getClientAlerts(),
    db.interaction.count({ where: { assigneeId: user.id, followUpDone: false, followUpAt: { not: null, lte: endOfToday() } } }),
    getHrAlerts(),
    user.employeeId ? db.employee.findUnique({ where: { id: user.employeeId }, select: { status: true } }) : null,
    db.leaveRequest.count({ where: pendingForWhere(user) }),
    seeRequests
      ? db.transaction.findMany({
          where: { ...open, assigneeId: user.id },
          orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { number: "asc" }],
          // معاملاتي: تظهر حتى لو كانت سرية لأنني المسؤول عنها
          take: 5,
          select: { id: true, number: true, title: true, dueDate: true, company: { select: { name: true } } },
        })
      : [],
    manageHr ? db.payrollRun.findFirst({ where: { status: "DRAFT" }, orderBy: { month: "desc" }, select: { month: true } }) : null,
    seeRequests ? db.transaction.count({ where: awaitingDeliveryWhere }) : 0,
    seeRequests ? db.transaction.count({ where: awaitingAcceptanceWhere(user.id) }) : 0,
    seeRequests ? db.extensionRequest.count({ where: decidableExtensionsWhere(user) }) : 0,
    can(user, "admin-affairs") ? db.letter.count({ where: myQueueWhere(user) }) : 0,
    can(user, "admin-affairs") ? db.letter.count({ where: { direction: "INCOMING", status: "RECEIVED", assigneeId: user.id, actionDone: false } }) : 0,
    user.employeeId ? db.custody.count({ where: { employeeId: user.employeeId, status: "PENDING" } }) : 0,
    db.purchaseRequest.count({ where: purchaseQueueWhere(user) }),
    db.salaryAdvance.count({ where: advanceQueueWhere(user) }),
    user.employeeId ? db.violation.count({ where: { employeeId: user.employeeId, status: "PENDING_REPLY" } }) : 0,
    canDecideViolations(user) ? db.violation.count({ where: decisionQueueWhere(today) }) : 0,
    user.employeeId ? db.goalPlan.count({ where: { employeeId: user.employeeId, status: "SENT" } }) : 0,
    // تقييمات العملاء المنخفضة بانتظار المعالجة: لمسؤول المتابعة، ولمسؤولي العلاقات العامة كلها
    db.survey.count({ where: { low: true, resolvedAt: null, status: "ANSWERED", ...(can(user, "pr", "MANAGE") ? {} : { followUp: { assigneeId: user.id } }) } }),
    // العلاقات العامة: مواد بانتظار الاعتماد (للمدير)، ومواد مسندة إليّ أُعيدت أو اعتُمدت أو اقترب موعدها
    can(user, "pr", "MANAGE") ? db.prContent.count({ where: { status: "IN_REVIEW" } }) : 0,
    db.prContent.findMany({
      where: { assigneeId: user.id, OR: [{ status: { in: ["RETURNED", "APPROVED"] } }, { status: { in: ["IDEA", "DRAFT"] }, publishAt: { lt: new Date(Date.now() + 3 * 86400000) } }] },
      select: { id: true }, take: 50,
    }),
  ]);

  // الأمور التي تحتاج إجراء — كل بند يظهر لصاحب الصلاحية وعند وجود عدد فقط
  const actions = [
    contentReview > 0 && { tone: "amber", title: `${countText(contentReview, ["مادة محتوى واحدة", "مادتا محتوى", "مواد محتوى", "مادة محتوى"])} بانتظار اعتمادك`, href: "/pr/campaigns?tab=content&f=review" },
    myContent.length > 0 && { tone: "sky", title: `${countText(myContent.length, ["مادة محتوى واحدة مسندة", "مادتا محتوى مسندتان", "مواد محتوى مسندة", "مادة محتوى مسندة"])} إليك تحتاج إجراء`, href: myContent.length === 1 || !can(user, "pr") ? `/pr/campaigns/content/${myContent[0].id}` : "/pr/campaigns?tab=content&f=mine" },
    lowSurveys > 0 && { tone: "rose", title: `${countText(lowSurveys, ["تقييم منخفض واحد من عميل", "تقييمان منخفضان من العملاء", "تقييمات منخفضة من العملاء", "تقييماً منخفضاً من العملاء"])} بانتظار المعالجة`, href: can(user, "pr") ? "/pr/surveys?f=low" : "/clients/communications" },
    seeRequests && overdueTx > 0 && { tone: "rose", title: `${countText(overdueTx, ["معاملة واحدة متأخرة", "معاملتان متأخرتان", "معاملات متأخرة", "معاملة متأخرة"])} عن موعدها`, href: "/requests/all?status=overdue" },
    seeRequests && toAccept > 0 && { tone: "amber", title: `${countText(toAccept, ["معاملة واحدة مسندة", "معاملتان مسندتان", "معاملات مسندة", "معاملة مسندة"])} إليك بانتظار استلامك بتعهد`, href: "/requests/all?status=accept" },
    seeRequests && toDecide > 0 && { tone: "sky", title: `${countText(toDecide, ["طلب تأجيل واحد", "طلبا تأجيل", "طلبات تأجيل", "طلب تأجيل"])} بانتظار قرارك`, href: "/requests/all?status=extension" },
    purchaseQueue > 0 && { tone: "amber", title: `${countText(purchaseQueue, ["طلب شراء واحد", "طلبا شراء", "طلبات شراء", "طلب شراء"])} بانتظار إجرائك`, href: can(user, "admin-affairs") ? "/admin-affairs/procurement?tab=queue" : "/admin-affairs/procurement/mine" },
    myCustodyAck > 0 && { tone: "amber", title: `${countText(myCustodyAck, ["عهدة واحدة", "عهدتان", "عُهد", "عهدة"])} بانتظار إقرارك بالاستلام`, href: "/me" },
    lettersQueue > 0 && { tone: "amber", title: `${countText(lettersQueue, ["خطاب واحد", "خطابان", "خطابات", "خطاباً"])} بانتظار مراجعتك أو اعتمادك`, href: "/admin-affairs/correspondence?tab=queue" },
    lettersAssigned > 0 && { tone: "sky", title: `${countText(lettersAssigned, ["خطاب وارد واحد محال", "خطابان واردان محالان", "خطابات واردة محالة", "خطاباً وارداً محالاً"])} إليك`, href: "/admin-affairs/correspondence?tab=in&status=assigned" },
    seeRequests && awaitingDelivery > 0 && { tone: "amber", title: `${countText(awaitingDelivery, ["معاملة واحدة", "معاملتان", "معاملات", "معاملة"])} بانتظار تسليم المخرجات للعميل`, href: "/requests/deliverables" },
    pendingApprovals > 0 && { tone: "amber", title: `${countText(pendingApprovals, ["طلب واحد", "طلبان", "طلبات", "طلباً"])} بانتظار موافقتك`, href: "/employees/leaves" },
    goalsToAgree > 0 && { tone: "sky", title: "أهدافك الشهرية بانتظار اطلاعك وموافقتك", href: `/employees/goals/${user.employeeId}` },
    myViolations > 0 && { tone: "rose", title: `${countText(myViolations, ["مخالفة واحدة", "مخالفتان", "مخالفات", "مخالفة"])} بانتظار إفادتك`, href: "/me" },
    violationQueue > 0 && { tone: "amber", title: `${countText(violationQueue, ["مخالفة واحدة", "مخالفتان", "مخالفات", "مخالفة"])} بانتظار قرار الجزاء`, href: "/employees/discipline?tab=queue" },
    advanceQueue > 0 && { tone: "amber", title: `${countText(advanceQueue, ["طلب سلفة واحد", "طلبا سلفة", "طلبات سلف", "طلب سلفة"])} بانتظار قرارك`, href: "/employees/advances?tab=queue" },
    draftPayroll && { tone: "amber", title: `مسير رواتب ${draftPayroll.month} بانتظار الاعتماد`, href: "/employees/payroll" },
    can(user, "clients") && myFollowUps > 0 && { tone: "sky", title: `${countText(myFollowUps, ["متابعة واحدة مستحقة", "متابعتان مستحقتان", "متابعات مستحقة", "متابعة مستحقة"])} مع العملاء`, href: "/clients/communications" },
    can(user, "clients") && clientAlerts.counts.expired > 0 && { tone: "rose", title: `${countText(clientAlerts.counts.expired, ["عنصر واحد منتهي الصلاحية", "عنصران منتهيا الصلاحية", "عناصر منتهية الصلاحية", "عنصراً منتهي الصلاحية"])} في تنبيهات العملاء`, href: "/clients/alerts" },
    canAccess(user, findSection("employees")!) && hrAlerts.length > 0 && { tone: "amber", title: `${countText(hrAlerts.length, ["تنبيه واحد", "تنبيهان", "تنبيهات", "تنبيهاً"])} على وثائق الموظفين وعقودهم`, href: "/employees/profiles" },
  ].filter(Boolean) as { tone: "rose" | "amber" | "sky"; title: string; href: string }[];
  const DOT = { rose: "bg-rose-400", amber: "bg-gold-400", sky: "bg-sky-400" };

  const quick = [
    can(user, "requests", "EDIT") && { label: "معاملة جديدة", href: "/requests/all/new", primary: true },
    can(user, "clients", "EDIT") && { label: "العملاء", href: "/clients/directory" },
    user.employeeId && { label: "طلب إجازة", href: "/me" },
  ].filter(Boolean) as { label: string; href: string; primary?: boolean }[];

  const sectionTiles = [
    ...SECTIONS.filter((s) => canAccess(user, s)).map((s) => ({ title: s.title, href: `/${s.slug}/${s.subs[0].slug}`, icon: SECTION_ICONS[s.icon], color: MODULE_COLORS[SECTION_MODULE[s.slug] ?? "requests"] })),
    { title: "لوحة الشرف", href: "/leaderboard", icon: Users, color: null },
    ...((await canSeeExecutive(user)) ? [{ title: "الإدارة التنفيذية", href: "/executive", icon: BarChart3, color: null }] : []),
    ...(sourcesFor(user).length ? [{ title: "منشئ التقارير", href: "/reports", icon: FileBarChart2, color: null }] : []),
    ...(user.isAdmin ? [{ title: "الإعدادات", href: "/settings", icon: Settings, color: null }] : []),
  ];

  // شريط الإعلانات: المثبتة السارية + غير المقروءة + ما ينتظر إقراري (حتى 4)
  const dept = await userDepartment(user);
  const now = new Date();
  const stripRows = await db.announcement.findMany({
    where: { AND: [visibleWhere(user, dept), { OR: [
      { pinned: true, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      { reads: { none: { userId: user.id } }, publishAt: { gte: new Date(now.getTime() - 14 * 86_400_000) } },
      { requireAck: true, reads: { none: { userId: user.id, ackAt: { not: null } } } },
    ] }] },
    orderBy: [{ urgent: "desc" }, { publishAt: "desc" }], take: 4,
    select: { id: true, title: true, body: true, category: true, urgent: true, requireAck: true, reads: { where: { userId: user.id }, select: { ackAt: true } } },
  });
  const strip = stripRows.map((a) => ({ ...a, unread: a.reads.length === 0, needsAck: a.requireAck && !a.reads[0]?.ackAt }));

  const part = dayPart(riyadhHour());
  return (
    <div className="space-y-6">
      {/* البانر الرئيسي */}
      <section className="shell-dark relative overflow-hidden rounded-3xl border border-white/10 shadow-2xl shadow-black/40">
        {/* خلفية كحلية متدرجة بإضاءة ذهبية، ومعالم المملكة بين النص وبطاقة الترحيب */}
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(520px_300px_at_42%_75%,rgba(212,165,72,0.22),transparent_70%),linear-gradient(to_left,var(--color-navy-800),var(--color-navy-900)_55%,var(--color-navy-950))]" />
        <div aria-hidden="true" className="pointer-events-none relative mx-auto -mb-6 hidden h-44 w-full max-w-sm sm:block sm:h-52 xl:absolute xl:inset-y-3 xl:left-[16%] xl:mb-0 xl:h-auto xl:w-[38%] xl:max-w-none">
          <Image src={BRAND.landmarks} alt="" fill priority sizes="(min-width: 1280px) 40vw, 384px" className="object-contain object-bottom drop-shadow-[0_16px_30px_rgba(0,0,0,0.5)]" />
        </div>
        <div className="relative flex flex-wrap items-end justify-between gap-4 p-5 sm:min-h-60 sm:gap-6 sm:p-8">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-gold-300">{formatDateLong(new Date())}</p>
            <h1 className="text-3xl font-extrabold leading-snug sm:text-5xl"><span className="slogan-live">{BRAND.slogan}</span></h1>
            <p className="text-navy-100">{BRAND.company} {BRAND.tagline}</p>
            {quick.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-3">
                {quick.map((q) => (
                  <Link key={q.href} href={q.href} className={q.primary ? "btn-primary" : "inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur hover:bg-white/20"}>
                    {q.primary && <Plus size={16} />} {q.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
          <div className="flex w-full items-center gap-3 rounded-2xl border border-white/15 bg-navy-900/60 p-3 backdrop-blur-md sm:w-auto sm:p-4">
            <span className={`hm-badge hm-${part} flex size-12 items-center justify-center rounded-xl bg-gradient-to-br from-gold-300 to-gold-600 text-navy-950`} aria-hidden="true">
              {part === "morning" ? <Sunrise size={24} className="hm-ic" /> : part === "day" ? <Sun size={24} className="hm-ic" /> : <Moon size={22} className="hm-ic" />}
            </span>
            <div>
              <p className="text-sm text-navy-100">{GREETING[part]}، أهلاً بعودتك</p>
              <p className="text-lg font-bold text-white">{user.name}</p>
              <p className="text-xs text-gold-300">
                {actions.length > 0 ? `${countText(actions.length, ["أمر واحد يحتاج", "أمران يحتاجان", "أمور تحتاج", "أمراً يحتاج"])} إجراءً اليوم` : "لا توجد أمور عاجلة اليوم"}
              </p>
            </div>
          </div>
        </div>
      </section>

      <HomeCustomizer />
      <div id="home-blocks" className="flex flex-col gap-6">
      {/* «يومك»: ملخص سريع لما يخص المستخدم اليوم */}
      <div data-hb="myday" data-hb-label="يومك"><MyDay userId={user.id} canTx={can(user, "requests")} /></div>
      {/* مركز المتابعة بالتصميم الجديد — يبدأ تحت البانر مباشرة */}
      <div data-hb="center" data-hb-label="مركز المتابعة"><HomeNx user={user} sp={sp} actions={actions} /></div>
      {strip.length > 0 && <div data-hb="ann" data-hb-label="الإعلانات"><AnnouncementsStrip items={strip} /></div>}
      {user.employeeId && me && me.status !== "TERMINATED" && <div data-hb="att" data-hb-label="الحضور"><AttendanceWidget employeeId={user.employeeId} /></div>}
      <div data-hb="occ" data-hb-label="المناسبات"><OccasionsStrip items={occasions} linkTo={canAccess(user, SECTIONS.find((s) => s.slug === "employees")!) ? "profile" : "none"} /></div>
      <div data-hb="lists" data-hb-label="معاملاتي وأقسام المنصة" className="grid grid-cols-1 gap-4 xl:grid-cols-12 [&>*]:min-w-0">
        {seeRequests && (
          <section className="card p-5 xl:col-span-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold">معاملاتي القادمة</h2>
              <Link href="/requests/all?assignee=me" className="link flex items-center gap-1 text-sm">عرض الكل <ArrowLeft size={14} /></Link>
            </div>
            {myUpcoming.length === 0 ? <p className="text-sm text-neutral-600">لا توجد معاملات مسندة إليك.</p> : (
              <ul className="divide-y divide-neutral-100">
                {myUpcoming.map((t) => {
                  const d = t.dueDate ? daysUntil(t.dueDate) : null;
                  return (
                    <li key={t.id}>
                      <Link href={`/requests/all/${t.id}`} className="flex items-center gap-3 py-3 hover:bg-neutral-50">
                        <CalendarClock size={18} className="shrink-0 text-navy-600" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{t.title}</span>
                          <span className="block truncate text-xs text-neutral-600">{t.company.name}</span>
                        </span>
                        <span className={`shrink-0 rounded-lg px-2 py-1 text-xs font-semibold ${d !== null && d < 0 ? "bg-rose-50 text-rose-700" : "bg-neutral-100 text-neutral-700"}`}>
                          <DueDate date={t.dueDate} />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {!showCenter && <section className="card-dark p-5 xl:col-span-6">
          <h2 className="mb-3 text-lg font-bold text-white">تحتاج إجراء</h2>
          {actions.length === 0 ? <p className="text-sm text-navy-100">لا توجد أمور عاجلة.</p> : (
            <ul className="space-y-2">
              {actions.map((a) => (
                <li key={a.title}>
                  <Link href={a.href} className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3 text-sm font-semibold text-white hover:bg-white/10">
                    <span className={`mt-1.5 size-2 shrink-0 rounded-full ${DOT[a.tone]}`} aria-hidden="true" />
                    {a.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>}

        <section className={"card-dark p-5 xl:col-span-6"}>
          <h2 className="mb-3 text-lg font-bold text-white">أقسام المنصة</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {sectionTiles.map(({ title, href, icon: Icon, color }) => (
              <Link key={href} href={href} className="flex flex-col items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-2 py-4 text-center font-display text-sm font-bold text-white hover:border-gold-500/50 hover:bg-white/10">
                <span className="glyph flex size-11 items-center justify-center rounded-xl text-white shadow-lg" style={{ background: color ? `linear-gradient(135deg, ${color.from}, ${color.to})` : "linear-gradient(135deg, #f0d08a, #b8862f)" }} aria-hidden="true"><Icon size={22} /></span>
                {title}
              </Link>
            ))}
          </div>
        </section>
      </div>
      </div>
    </div>
  );
}
