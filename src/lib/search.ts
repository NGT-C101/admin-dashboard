// البحث الشامل: يبحث في أقسام المنصة التي يملك المستخدم صلاحية عليها فقط
import "server-only";
import type { Prisma } from "@prisma/client";
import { type CurrentUser, can } from "./auth";
import { type ArTable, arIn, arLookup, latinDigits } from "./ar-search";
import { assetNumber } from "./assets";
import { db } from "./db";
import { DEAL_STAGE_LABELS, dealCode } from "./deals";
import { txNumber } from "./format";
import { SECTION as AA, letterNumber } from "./letters";
import { purchaseNumber } from "./purchases";
import { quoteNumber } from "./quotes";
import { visibleTxWhere } from "./transactions";
import { txRefWhere } from "@/lib/tx-number";

export type SearchHit = { id: string; title: string; sub?: string | null; href: string; tag?: string | null };
export type SearchGroup = { key: string; label: string; hits: SearchHit[]; more: string };

export const MIN_QUERY = 2;
const i = (q: string) => ({ contains: q, mode: "insensitive" as const });

// «TR-0042» أو «42» أو «PUR 7» → رقم ونوع اختياري
function parseNumber(q: string) {
  const m = q.match(/^([a-z]{2,3})?[\s-]*0*(\d{1,7})$/i);
  return m ? { prefix: m[1]?.toUpperCase() ?? null, n: Number(m[2]) } : null;
}
// «ص-2026-0003» / «و-2026-12»
function parseLetter(q: string) {
  const m = q.match(/^(ص|و)[\s-]*(\d{4})[\s-]*0*(\d{1,6})$/);
  return m ? { direction: m[1] === "ص" ? "OUTGOING" as const : "INCOMING" as const, year: Number(m[2]), seq: Number(m[3]) } : null;
}

export async function globalSearch(user: CurrentUser, raw: string, take = 5): Promise<SearchGroup[]> {
  const q = latinDigits(raw.trim().slice(0, 100));
  if (q.length < MIN_QUERY) return [];
  // البحث العربي المرن (أ/إ/ا، ة/ه، ى/ي، التشكيل): معرّفات مطابقة لكل جدول
  const TABLES: ArTable[] = ["Client", "Company", "Transaction", "Quote", "Employee", "Letter", "Asset", "PurchaseRequest", "PurchaseItem", "Announcement"];
  if (can(user, "pr")) TABLES.push("PrOrg", "PrEvent", "PrCampaign", "PrContent");
  if (can(user, "clients")) TABLES.push("CompanyWorker", "Deal", "ClientRepresentative");
  const A = await arLookup(q, TABLES);
  const ids = (t: ArTable) => arIn(A, t);
  const fk = <K extends string>(key: K, t: ArTable) => arIn(A, t, key);
  const num = parseNumber(q);
  const numFor = (prefix: string) => (num && (!num.prefix || num.prefix === prefix) ? num.n : null);
  const letter = parseLetter(q);
  const enc = encodeURIComponent(q);
  const jobs: Promise<SearchGroup | null>[] = [];

  if (can(user, "clients")) {
    jobs.push(db.client.findMany({
      where: { OR: [{ name: i(q) }, { nationalId: { contains: q } }, { phone: { contains: q } }, { phone2: { contains: q } }, { email: i(q) }, ...ids("Client")] },
      orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { vip: "desc" }, { createdAt: "desc" }], take,
      select: { id: true, name: true, phone: true, city: true, archivedAt: true },
    }).then((r) => ({
      key: "clients", label: "العملاء", more: `/clients/directory?q=${enc}`,
      hits: r.map((c) => ({ id: c.id, title: c.name, sub: [c.phone, c.city].filter(Boolean).join(" · "), href: `/clients/directory/${c.id}`, tag: c.archivedAt ? "مؤرشف" : null })),
    })));
    jobs.push(db.company.findMany({
      where: { OR: [{ name: i(q) }, { crNumber: { contains: q } }, { unifiedNumber: { contains: q } }, { vatNumber: { contains: q } }, ...ids("Company")] },
      orderBy: { createdAt: "desc" }, take,
      select: { id: true, name: true, crNumber: true, client: { select: { name: true } } },
    }).then((r) => ({
      key: "companies", label: "الشركات", more: `/clients/companies?q=${enc}`,
      hits: r.map((c) => ({ id: c.id, title: c.name, sub: [c.client.name, c.crNumber && `س.ت ${c.crNumber}`].filter(Boolean).join(" · "), href: `/clients/companies/${c.id}` })),
    })));
  }

  if (can(user, "clients")) {
    // عمالة الشركات: بالاسم أو رقم الإقامة
    jobs.push(db.companyWorker.findMany({
      where: { OR: [{ name: i(q) }, { iqamaNumber: { contains: q } }, ...ids("CompanyWorker")] }, orderBy: { name: "asc" }, take,
      select: { id: true, name: true, iqamaNumber: true, companyId: true, company: { select: { name: true } } },
    }).then((r) => ({
      key: "workers", label: "العمالة", more: `/clients/workers?f=all&q=${enc}`,
      hits: r.map((w) => ({ id: w.id, title: w.name, sub: [w.iqamaNumber, w.company.name].filter(Boolean).join(" · "), href: `/clients/companies/${w.companyId}?tab=workers` })),
    })));
    jobs.push(db.clientRepresentative.findMany({
      where: { OR: [{ name: i(q) }, { phone: { contains: q.replace(/\s/g, "") } }, { nationalId: { contains: q } }, ...ids("ClientRepresentative")] }, orderBy: { name: "asc" }, take,
      select: { id: true, name: true, role: true, phone: true, client: { select: { id: true, name: true } } },
    }).then((r) => ({
      key: "reps", label: "المفوّضون", more: `/clients/directory?q=${enc}`,
      hits: r.map((x) => ({ id: x.id, title: x.name, sub: [x.role, x.client.name, x.phone].filter(Boolean).join(" · "), href: `/clients/directory/${x.client.id}?tab=representatives` })),
    })));
    const dn = numFor("DL");
    jobs.push(db.deal.findMany({
      where: { OR: [{ title: i(q) }, { client: { name: i(q) } }, ...ids("Deal"), ...fk("clientId", "Client"), ...(dn ? [{ number: dn }] : [])] }, orderBy: { createdAt: "desc" }, take,
      select: { id: true, number: true, title: true, stage: true, client: { select: { name: true } } },
    }).then((r) => ({
      key: "deals", label: "الصفقات", more: `/clients/pipeline?tab=closed&p=365&q=${enc}`,
      hits: r.map((d) => ({ id: d.id, title: `${dealCode(d.number)} — ${d.title}`, sub: d.client.name, href: `/clients/pipeline/${d.id}`, tag: DEAL_STAGE_LABELS[d.stage] })),
    })));
  }

  if (can(user, "requests")) {
    const n = numFor("TR");
    const or: Prisma.TransactionWhereInput[] = [
      { title: i(q) }, { platformRef: { contains: q } }, { company: { name: i(q) } }, { company: { client: { name: i(q) } } },
      ...ids("Transaction"), ...fk("companyId", "Company"), ...fk("clientId", "Client").map((company) => ({ company })),
    ];
    const tw = txRefWhere(q);
    if (tw) or.push(tw); else if (n) or.push({ number: n });
    jobs.push(db.transaction.findMany({
      where: { AND: [visibleTxWhere(user), { OR: or }] }, orderBy: { createdAt: "desc" }, take,
      select: { id: true, number: true, title: true, company: { select: { name: true } }, stage: { select: { name: true } } },
    }).then((r) => ({
      key: "transactions", label: "المعاملات", more: `/requests/all?status=all&q=${enc}`,
      hits: r.map((t) => ({ id: t.id, title: `${txNumber(t.number)} — ${t.title}`, sub: t.company.name, href: `/requests/all/${t.id}`, tag: t.stage.name })),
    })));

    const qn = numFor("QT");
    const qor: Prisma.QuoteWhereInput[] = [
      { title: i(q) }, { client: { name: i(q) } }, { company: { name: i(q) } }, ...ids("Quote"), ...fk("clientId", "Client"), ...fk("companyId", "Company"),
    ];
    if (qn) qor.push({ number: qn });
    jobs.push(db.quote.findMany({
      where: { OR: qor }, orderBy: { createdAt: "desc" }, take,
      select: { id: true, number: true, title: true, client: { select: { name: true } } },
    }).then((r) => ({
      key: "quotes", label: "عروض الأسعار", more: `/requests/quotes?q=${enc}`,
      hits: r.map((x) => ({ id: x.id, title: `${quoteNumber(x.number)} — ${x.title}`, sub: x.client.name, href: `/requests/quotes/${x.id}` })),
    })));
  }

  if (can(user, "employees")) {
    const en = numFor("EMP");
    const eor: Prisma.EmployeeWhereInput[] = [{ fullName: i(q) }, { fullNameEn: i(q) }, { jobTitle: i(q) }, { orgDepartment: i(q) }, { phone: { contains: q } }, ...ids("Employee")];
    if (can(user, "employees", "MANAGE")) eor.push({ nationalId: { contains: q } });
    if (en) eor.push({ number: en });
    jobs.push(db.employee.findMany({
      where: { OR: eor }, orderBy: [{ status: "asc" }, { fullName: "asc" }], take,
      select: { id: true, fullName: true, jobTitle: true, orgDepartment: true, status: true },
    }).then((r) => ({
      key: "employees", label: "الموظفون", more: `/employees/profiles?q=${enc}`,
      hits: r.map((e) => ({
        id: e.id, title: e.fullName, sub: [e.jobTitle, e.orgDepartment].filter(Boolean).join(" · "), href: `/employees/profiles/${e.id}`,
        tag: e.status === "TERMINATED" ? "منتهية خدمته" : null,
      })),
    })));
  }

  if (can(user, AA)) {
    const lor: Prisma.LetterWhereInput[] = [{ subject: i(q) }, { party: i(q) }, { partyRef: { contains: q } }, ...ids("Letter")];
    if (letter) lor.push({ direction: letter.direction, year: letter.year, seq: letter.seq });
    jobs.push(db.letter.findMany({
      where: { OR: lor }, orderBy: { createdAt: "desc" }, take,
      select: { id: true, direction: true, year: true, seq: true, subject: true, party: true },
    }).then((r) => ({
      key: "letters", label: "الصادر والوارد", more: `/admin-affairs/correspondence?q=${enc}`,
      hits: r.map((l) => ({
        id: l.id, title: l.subject, sub: `${l.direction === "OUTGOING" ? "إلى" : "من"} ${l.party}`, href: `/admin-affairs/correspondence/${l.id}`,
        tag: letterNumber(l) ?? "مسودة",
      })),
    })));

    const an = numFor("AST");
    const aor: Prisma.AssetWhereInput[] = [{ name: i(q) }, { brand: i(q) }, { serialNumber: i(q) }, ...ids("Asset")];
    if (an) aor.push({ number: an });
    jobs.push(db.asset.findMany({
      where: { OR: aor }, orderBy: { createdAt: "desc" }, take,
      select: { id: true, number: true, name: true, brand: true, serialNumber: true },
    }).then((r) => ({
      key: "assets", label: "الأصول", more: `/admin-affairs/assets?q=${enc}`,
      hits: r.map((a) => ({ id: a.id, title: `${assetNumber(a.number)} — ${a.name}`, sub: [a.brand, a.serialNumber].filter(Boolean).join(" · "), href: `/admin-affairs/assets/${a.id}` })),
    })));
  }

  // طلبات الشراء: للشؤون الإدارية كلها، ولغيرهم طلباتهم فقط
  {
    const pn = numFor("PUR");
    const por: Prisma.PurchaseRequestWhereInput[] = [
      { title: i(q) }, { items: { some: { description: i(q) } } }, ...ids("PurchaseRequest"),
      ...ids("PurchaseItem").map((some) => ({ items: { some } })),
    ];
    if (pn) por.push({ number: pn });
    const all = can(user, AA);
    jobs.push(db.purchaseRequest.findMany({
      where: { AND: [all ? {} : { requestedById: user.id }, { OR: por }] }, orderBy: { createdAt: "desc" }, take,
      select: { id: true, number: true, title: true, requestedBy: { select: { name: true } } },
    }).then((r) => ({
      key: "purchases", label: "طلبات الشراء", more: all ? `/admin-affairs/procurement?q=${enc}` : "/admin-affairs/procurement/mine",
      hits: r.map((p) => ({ id: p.id, title: `${purchaseNumber(p.number)} — ${p.title}`, sub: p.requestedBy.name, href: `/admin-affairs/procurement/${p.id}` })),
    })));
  }

  // العلاقات العامة: الجهات، والفعاليات، والحملات ومواد المحتوى
  if (can(user, "pr")) {
    const { campaignNumber, contentNumber, eventNumber, orgNumber } = await import("./pr");
    const withNum = (prefix: string, or: object[]) => { const n = numFor(prefix); return n ? [...or, { number: n }] : or; };
    jobs.push(Promise.all([
      db.prOrg.findMany({ where: { OR: withNum("ORG", [{ name: i(q) }, ...ids("PrOrg")]) }, orderBy: { name: "asc" }, take, select: { id: true, number: true, name: true, city: true } }),
      db.prEvent.findMany({ where: { OR: withNum("EVT", [{ title: i(q) }, { location: i(q) }, ...ids("PrEvent")]) }, orderBy: { startAt: "desc" }, take, select: { id: true, number: true, title: true, startAt: true } }),
      db.prCampaign.findMany({ where: { OR: withNum("CMP", [{ name: i(q) }, ...ids("PrCampaign")]) }, orderBy: { startDate: "desc" }, take, select: { id: true, number: true, name: true } }),
      db.prContent.findMany({ where: { OR: withNum("CNT", [{ title: i(q) }, { occasion: i(q) }, ...ids("PrContent")]) }, orderBy: { createdAt: "desc" }, take, select: { id: true, number: true, title: true } }),
    ]).then(([orgs, events, campaigns, contents]) => ({
      key: "pr", label: "العلاقات العامة", more: `/pr/partnerships?q=${enc}`,
      hits: [
        ...orgs.map((o) => ({ id: o.id, title: o.name, sub: [orgNumber(o.number), o.city].filter(Boolean).join(" · "), href: `/pr/partnerships/${o.id}`, tag: "جهة" })),
        ...events.map((e) => ({ id: e.id, title: e.title, sub: eventNumber(e.number), href: `/pr/events/${e.id}`, tag: "فعالية" })),
        ...campaigns.map((c) => ({ id: c.id, title: c.name, sub: campaignNumber(c.number), href: `/pr/campaigns/${c.id}`, tag: "حملة" })),
        ...contents.map((c) => ({ id: c.id, title: c.title, sub: contentNumber(c.number), href: `/pr/campaigns/content/${c.id}`, tag: "محتوى" })),
      ].slice(0, take * 2),
    })));
  }

  // الإعلانات: لكل مستخدم ما يراه منها فقط
  {
    const { userDepartment, visibleWhere } = await import("./announcements");
    const vis = visibleWhere(user, await userDepartment(user));
    jobs.push(db.announcement.findMany({
      where: { AND: [vis, { OR: [{ title: i(q) }, { body: i(q) }, ...ids("Announcement")] }] }, orderBy: { publishAt: "desc" }, take,
      select: { id: true, title: true, publishAt: true },
    }).then((r) => ({
      key: "announcements", label: "الإعلانات", more: `/announcements?q=${enc}`,
      hits: r.map((a) => ({ id: a.id, title: a.title, sub: null, href: `/announcements/${a.id}` })),
    })));
  }

  // قاعدة المعرفة: المقالات المنشورة الموجّهة للمستخدم
  {
    const { kbPublishedWhere } = await import("./kb-server");
    const { kbNumber } = await import("./kb");
    const vis = await kbPublishedWhere(user);
    jobs.push(db.kbArticle.findMany({
      where: { AND: [vis, { OR: [{ title: i(q) }, { summary: i(q) }, { body: i(q) }, { tags: { has: q } }] }] }, orderBy: [{ pinned: "desc" }, { views: "desc" }], take,
      select: { id: true, number: true, title: true },
    }).then((r) => ({
      key: "kb", label: "قاعدة المعرفة", more: `/kb?q=${enc}`,
      hits: r.map((a) => ({ id: a.id, title: a.title, sub: kbNumber(a.number), href: `/kb/${a.id}` })),
    })));
  }

  const groups = await Promise.all(jobs);
  return groups.filter((g): g is SearchGroup => !!g && g.hits.length > 0);
}
