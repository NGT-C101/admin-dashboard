# PROJECT HANDOFF — NGT Admin Dashboard (منصة NGT للاستشارات الإدارية)

> Repository: `NGT-C101/admin-dashboard` (GitHub — currently **public**; owner advised to make it private) · Branch: `main`
> Production: **https://platform.ngt.sa**
> Owner company: legal name per VAT certificate **«شركة إن جي تي سي»**; brand/trade name **شركة نصار جروب التجارية للاستشارات الإدارية** (Nassar Group Trading — NGT), Riyadh, Saudi Arabia
> Product: internal Arabic (RTL) management platform for a Saudi administrative-consulting firm
> (government-platform transactions, company formation, licenses, HR, etc.)
> Last update: **2026-11-30 (session 5)** — session 5 added the **«quick wins» security/productivity batch** (§2.20): Arabic-normalised search, login lockout + session revocation, automatic audit log, daily reminders in the bell; then (day 2) **salary advances with automatic payroll deduction** (§2.21) and **internal announcements** (§2.22). Previous: **2026-11-29 (session 4)** — session 4 added **global search + in-app notifications bell** (§2.15), the **Jehat-style transactions upgrade** (§2.16), a **separate Attendance module** (§2.17), the **Employees/HR upgrade** (§2.18), the **Clients/Companies identity upgrade** (§2.19) and **self-hosted fonts** (§8). Everything is pushed; see §9. Session 3 built: deliverables, transaction actions, the whole Administrative Affairs module (correspondence, archive, assets & custody, procurement), a Saudi-landmarks login/home image, and server-disk housekeeping. A visual redesign was tried and **reverted** (§2.12). Read §0, §9, §10 and §11 first.

---

## 0. TL;DR for the next developer

- **Stack:** Next.js 15 (App Router, Server Components + Server Actions) · React 19 · TypeScript · Tailwind CSS v4 · PostgreSQL 16 · Prisma 6 · Zod 4 · jose (JWT sessions) · bcryptjs · ExcelJS · lucide-react.
- **Runs in production** at **https://platform.ngt.sa** on one Hetzner VPS via Docker Compose (`db` Postgres + `app` Next.js standalone + `caddy` auto-HTTPS).
- **Visual identity:** dark **navy** shell + **gold** accents + NGT **red** primary buttons; light (white) cards on the dark background; **Saudi-landmarks illustration** (`public/brand/saudi-landmarks.webp`) on the login page and the home banner (§2.13). The owner likes this look — do **not** restyle without showing mockups first (§2.12, §11).
- **UI language:** formal Modern Standard Arabic (فصحى), RTL, Gregorian dates, Saudi time zone (`Asia/Riyadh`), SAR currency, Latin digits.
- **Done:** auth & granular permissions · Clients (full CRM) · Transactions (list, tracking board, quotes, **deliverables**, **transaction actions**: pledge-acceptance, assignment, extensions, warnings, priority, confidentiality, auto-distribution, internal/external comments) · **Administrative Affairs** (correspondence with approval cycle + QR verification, archive, assets & custody, procurement & suppliers) · Employees/HR (profiles, leadership positions, org chart, leaves, attendance, payroll, performance) · self-service ("خدماتي") · settings (users, lists, company profile) · branding · Excel import/export · printable reports · **global search (Ctrl+K) + notifications bell** (session 4, §2.15).
- **Not built yet (placeholder "قيد التطوير" pages):** **Public Relations** (العلاقات العامة) and **Accounts** (الحسابات, deliberately last).
- **Owner decision (2026-11-26):** **Accounts is postponed until every other module is finished.** When it is built, the platform itself must issue ZATCA Phase-2 e-invoices (native Fatoora integration — not via Daftra).
- **Competitor analysis «تحليل منصة جهات»** (Jehat platform: 20 tutorial videos + presentation + user guide + 4 recent screen recordings) is a private artifact in the owner's claude.ai account: https://claude.ai/artifact/5hxxKfeh22KNajVxmY1TwE — its §«كيف ندمجها في خطتنا» **is the agreed roadmap** (see §6 Pending).
- **Session 5 (2026-11-30):** the owner chose «تحسينات سريعة مهمة» → built §2.20 (Arabic search, login protection 5 tries → 15-min lock, session revocation, audit log for every add/edit/delete + logins, daily 08:00 reminders). Committed locally; see §9 for push/deploy state. Day 2: the owner asked for the HR ideas «بالترتيب»: ~~1 salary advances~~ (§2.21) and ~~5 announcements~~ (§2.22) done; **next in the agreed order: 2 disciplinary register (الجزاءات) then 4 goals/KPIs**, then training & certificates, employee e-signature, Mudad/WPS salary file (see §10 item 2 for the explanation given to the owner). Owner was also told (estimate) that Accounts + ZATCA Phase 2 is the largest remaining piece (6–8 sessions) and that the ZATCA integration deadline in §8 (2027-02-01) means Accounts should probably start soon — owner to confirm the date from the ZATCA letter.
- **Session 4 (2026-11-29):** the owner chose **global search + notifications bell** (built, §2.15), then asked to make the transactions section «زي ما هو موجود في جهات» (built, §2.16), then a separate attendance module «بكل شيء يخصه» (built, §2.17), then the employees section with photos and «everything global companies use» (built, §2.18), then clients/companies with logos and the same identity, all lists as **big square tiles, 4 per row** (built, §2.19). **Next task: ask the owner** — remaining options: Public Relations (parked earlier), client portal, accessibility fixes, off-site backups to an office NAS (waiting for the device) (§10).
- **Claude-side skills (not in the repo):** the owner asked to install `find-skills` (vercel-labs/skills) and `web-design-guidelines` (vercel-labs/agent-skills, snapshot SHA-256 `d246b026…0234`) into `~/.claude/skills` of the cloud container — they vanish when the container is recycled; reinstall by cloning those public repos and copying the skill folders (read them first). skills.sh is blocked by this environment's network, so `npx skills find` returns nothing; browse the GitHub repos instead. The owner declined `react-best-practices`. Never install further skills without the owner's approval.
- The owner is **non-technical**, uses a Mac, and communicates in **Egyptian Arabic**; explain steps in simple Arabic, give one copy-paste command per code block, and tell them exactly what to run on the server after each push.
- **Pushing to GitHub in this cloud environment requires an explicit approval message from the owner for each push** (the owner sends: «موافق، ارفع التعديلات الجديدة على GitHub»). Never put server IPs, secrets or personal data in the repo (it is public; the push classifier blocks it).

---

## 1. Architecture & folder structure

### 1.1 Runtime architecture

```
Browser ──HTTPS──► Caddy (ports 80/443, Let's Encrypt, domain from $DOMAIN = platform.ngt.sa)
                     │ reverse_proxy app:3000
                     ▼
                 Next.js standalone server (node server.js, TZ=Asia/Riyadh)
                   ├─ middleware.ts  → session-cookie gate (redirect to /login)
                   ├─ Server Components (pages)  → Prisma → PostgreSQL
                   ├─ Server Actions ("use server" files) → Prisma
                   ├─ Route handlers /api/*  (file download, Excel export, health)
                   └─ ./uploads (bind-mounted volume) ← uploaded documents
                 PostgreSQL 16 (named volume db-data, database `admin_dashboard`)
```

- No separate backend: all business logic is in Server Components / Server Actions / `src/lib/*`.
- Container start command (Dockerfile): `npx prisma migrate deploy && node node_modules/tsx/dist/cli.mjs prisma/seed.ts && node server.js`
  → **migrations and the idempotent seed run on every start/update.**

### 1.2 Folder structure

```
admin-dashboard/
├─ Dockerfile                 # 3-stage node:22-alpine build (deps → build → run), output: standalone, TZ=Asia/Riyadh
├─ docker-compose.yml         # db (postgres:16-alpine, POSTGRES_DB=admin_dashboard), app (build .), caddy (caddy:2-alpine); ./uploads bind mount
├─ Caddyfile                  # {$DOMAIN} { reverse_proxy app:3000 }
├─ deploy.env.example         # server .env template (DOMAIN, POSTGRES_*, SESSION_SECRET, ADMIN_*)
├─ .env.example               # local dev env template
├─ next.config.ts             # output standalone (unless STANDALONE=0), serverActions.bodySizeLimit = "11mb"
├─ PROJECT_HANDOFF.md         # this document
├─ scripts/
│  ├─ install.sh              # first-time server setup (apt upgrade, Docker, ufw, swap, .env generation, compose up, daily backup cron)
│  ├─ update.sh               # backup → git pull → docker compose up -d --build → image prune  (prints «تم التحديث»)
│  ├─ backup.sh               # pg_dump → /root/backups/db-STAMP.sql.gz + tar uploads → files-STAMP.tar.gz (keeps 14 each)
│  └─ restore.sh              # restore db (+ matching files archive), asks "yes"
├─ prisma/
│  ├─ schema.prisma           # full data model (see §3)
│  ├─ migrations/             # 11 migrations (see §3.4)
│  ├─ seed.ts                 # idempotent seed + one-time data migrations guarded by AppMeta keys
│  └─ catalog.ts              # service catalog per government entity (from company profile PDF)
├─ public/
│  ├─ brand/logo-silver.png   # logo for dark backgrounds (sidebar, login welcome side)
│  ├─ brand/logo-red.png      # logo for light backgrounds (login card, printed quotes/reports/payslips, quote watermark)
│  ├─ brand/riyadh-skyline.webp # Riyadh night skyline photo (750×335, 25 KB) — login background + home banner
│  └─ robots.txt              # Disallow: /  (internal system)
└─ src/
   ├─ middleware.ts           # auth gate; excludes _next, icons, /brand/, robots.txt, /api/health, **/verify/** (public letter verification)
   ├─ app/
   │  ├─ layout.tsx           # <html lang="ar" dir="rtl">, IBM Plex Sans Arabic (--font-plex) + Noto Kufi Arabic (--font-kufi), metadata from BRAND, robots noindex; fonts self-hosted via @fontsource CSS imports (see §8)
   │  ├─ globals.css          # Tailwind v4 @theme (navy/gold/brand/chart palette), dark-shell variable inversion, component classes, print rules
   │  ├─ icon.png / apple-icon.png  # favicon / touch icon (generated from red logo)
   │  ├─ login/               # page.tsx (skyline photo background + glass card + welcome side), actions.ts (login/logout)
   │  ├─ api/
   │  │  ├─ health/route.ts           # {ok:true}
   │  │  ├─ files/[id]/route.ts       # authorized document download/inline view
   │  │  └─ export/[kind]/route.ts    # Excel: clients | contracts | template | attendance | payroll
   │  └─ (dashboard)/                 # everything behind login; layout = .app-shell (navy) + Sidebar + header
   │     ├─ layout.tsx                # requireUser({allowPasswordChange}), sidebar sections by permission, approvals badge, header with initials avatar
   │     ├─ page.tsx                  # home dashboard (banner, stats, recent tx, monthly chart, completion donut, upcoming, actions, section tiles)
   │     ├─ [section]/[sub]/page.tsx  # generic "قيد التطوير" placeholder for unbuilt sub-sections
   │     ├─ account/                  # حسابي: profile summary + change password (forced on first login)
   │     ├─ me/                       # خدماتي (employee self-service)
   │     ├─ clients/                  # CRM (directory, companies, contracts, communications, alerts, import, report)
   │     ├─ requests/                 # المعاملات
   │     │  ├─ actions.ts             #   transaction create/update/events
   │     │  ├─ quote-actions.ts       #   quote create/update/status/convert/duplicate/delete
   │     │  ├─ tx-actions.ts          #   assignTransaction, acceptTransaction (pledge), requestExtension, decideExtension, warnAssignee
   │     │  ├─ delivery-actions.ts    #   recordDelivery (optionally closes the tx to the first DONE stage), deleteDelivery (MANAGE)
   │     │  ├─ deliverables/          #   تسليم المخرجات: page (awaiting list + delivery log + KPIs), [id]/receipt/ (A4 delivery receipt)
   │     │  ├─ fields.tsx             #   transaction form fields
   │     │  ├─ all/ (list, new, [id]) #   transactions
   │     │  ├─ tracking/              #   Kanban board
   │     │  └─ quotes/                #   عروض الأسعار: page (list+KPIs), new/, [id]/ (detail+actions+edit), [id]/print/ (A4), QuoteFields.tsx (client form), options.ts
   │     ├─ employees/                # HR (management, profiles, org-chart, attendance, leaves, performance, payroll)
   │     └─ settings/                 # users (accounts & permissions), lists (stages, services, entities), company (بيانات المنشأة)
   ├─ components/             # shared UI (see §5): Sidebar, MonthlyChart, AttendanceWidget, ClientCompanyPicker, ServicePicker, tables, etc.
   │  └─ ui/                  # primitives: ActionForm, Field, PageHeader, Tabs, Badge, Collapsible, SearchBox, StageBadge, DateField/MonthField, Skyline (SVG)
   └─ lib/                    # domain logic & helpers (see below)
```

### 1.3 `src/lib` modules

| File | Purpose |
|---|---|
| `db.ts` | Prisma client singleton |
| `session.ts` | JWT (HS256, jose) encrypt/decrypt, cookie `session`, 8h max-age; `SESSION_SECRET` ≥ 32 chars; `INSECURE_COOKIES=1` disables `secure` |
| `auth.ts` | `getCurrentUser` (cached per request; loads permissions + employeeId), `requireUser`, `requireAdmin`, `can(user, section, level)`, `canAccess`, `requireSection(slug, level)` |
| `permissions.ts` | parse permission matrix from FormData (`perm_<DEPT>`, `isAdmin`), `savePermissions` (replace all), `PERMISSION_SECTIONS` |
| `nav.ts` | `SECTIONS` (6 departments + sub-sections → sidebar & routing), `DEPARTMENT_LABELS`, `findSection` |
| `brand.ts` | BRAND name, short, tagline, slogan, company, `logoOnDark`, `logoOnLight`, **`skyline`** — **single place to rename/rebrand** |
| `company.ts` | **company profile** (AppMeta `company-profile`): `getCompanyProfile`, `saveCompanyProfile`, `DEFAULT_PROFILE` (validity 10 days, default terms) |
| `quotes.ts` | `quoteNumber` (QT-0001), `quoteView` (derived EXPIRED), status labels/styles, `isEditable`, `PAYMENT_TERMS`, `lineTotal`/`quoteTotals` (halala arithmetic, VAT 15%) |
| `format.ts` | `formatSAR`, `formatDate`, **`formatDateLong`** (weekday), `formatDateTime` (locale `ar-SA-u-nu-latn-ca-gregory`, TZ Asia/Riyadh), `txNumber` (TR-0001), `dateInputValue` |
| `forms.ts` | Zod helpers: `optionalText`, `tenDigits`, `optionalMoney`, `optionalInt`, `optionalDate`, `firstError`, `uniqueError` (Prisma P2002 → Arabic), `FormState` type |
| `time.ts` | Riyadh date helpers (UTC+3 fixed): `riyadhToday`, `dateKey`, `parseDateKey`, `riyadhHM`, `riyadhDateTime`, `isWeekend` (Fri/Sat), `monthBounds`, `currentMonthKey`, `minutesText`, `GREGORIAN_MONTHS`, `monthLabel`, `DAY_MS` |
| `clients.ts` | client/contract/interaction labels & styles, `contractState`, `saudizationRate`, `whatsappLink`, `daysUntil`, `inDays`, `endOfToday`, **`daysText` (Arabic number agreement for days)** |
| `client-alerts.ts` | `getClientAlerts(scope)` — follow-ups, expiring documents & CRs (60d), ending contracts (30d) |
| `documents.ts` | doc type labels, limits (10 per client/company/employee/**transaction**, 5 per contract) via `maxDocsFor`, `docTypesFor(owner)` (transaction-only types CERTIFICATE/LETTER/PAYMENT_RECEIPT), `documentOwner` |
| `purchases.ts` | `purchaseNumber` (PUR-0001), status labels/styles, `estimateTotal` (halalas), `firstStatus` (PENDING_MANAGER if the requester's direct manager has a login, else PENDING_APPROVAL), `canManagerDecide`, `canApprovePurchase`, `canViewPurchase`, `purchaseQueueWhere` |
| `assets.ts` | `assetNumber` (AST-0001), asset/custody status labels & styles, `OPEN_CUSTODY`, `custodyPledge` (saved pledge text), `WARRANTY_SOON_DAYS` (60) |
| `archive.ts` | `archiveWhere(user, filters)` — union of documents the user may open (clients VIEW → client/company/contract docs; employees MANAGE → all employee docs, else own; requests VIEW → transaction outputs respecting confidentiality; admin-affairs VIEW → letter docs) + search/type/owner/expiry filters; `ARCHIVE_INCLUDE`, `ownerOf` (kind, name, link, sub-line) |
| `letters.ts` | `letterNumber` (ص-YYYY-0001 / و-YYYY-0001), status labels/styles, `canReview` (author's direct manager or ADMIN_AFFAIRS MANAGE), `canApprove` (ADMIN_AFFAIRS MANAGE/admin), `canEditLetter`, `myQueueWhere`, `nextSeq`, `verifyUrl` (from request host), `qrSvg` (npm `qrcode`) |
| `transactions.ts` | priority labels/styles, **`visibleTxWhere(user)` / `canSeeTx`** (confidential = assignee + admin only — apply to EVERY new transaction query), `awaitingAcceptance(Where)`, `canAssign`, `isManagerOf` (direct manager via Employee.managerId, or REQUESTS MANAGE; never self), `decidableExtensionsWhere`, **`pickAssignee`** (auto-distribution), `pledgeText`, `externalCommentWhatsapp` |
| `deliveries.ts` | `deliveryNumber` (DL-0001), channel labels/styles, `awaitingDeliveryWhere` (stage.readyForDelivery), `itemLines`, `deliveryWhatsapp` (wa.me link with prefilled MSA message) |
| `storage.ts` | file save/read/delete in `UPLOAD_DIR` (default `./uploads`), magic-byte type detection (PDF/JPG/PNG/WEBP), 10 MB max, random hex keys |
| `excel.ts` | ExcelJS helpers: RTL sheet with brand header style, `xlsxResponse`, `cellText` |
| `import-columns.ts` | client import template columns & report type |
| `hr.ts` | HR labels, `serviceText`/`serviceParts`, **`countText(n, [one, two, few, many])`**, **end-of-service benefit** (Saudi Labor Law art. 84/85), Saudi **IBAN mod-97** (`isValidSaudiIban`, `normalizeIban`, `formatIban`), `totalWage`, `initials`, `PERM_LEVEL_LABELS` |
| `hr-alerts.ts` | ID/iqama, passport, contract, probation, employee-document expiry alerts (60d) |
| `leave.ts` | leave labels, `holidaySet`, `workingDays`, **`annualBalance`** (21/30 days, pro-rated + carryover), `canDecide`, `pendingForWhere` |
| `attendance.ts` | `dayState` (present/late/leave/absent/holiday/weekend…), `attendanceData`, `monthSummary`, `lateMinutes`; respects `trackingStart` |
| `schedule.ts` | work schedule in AppMeta `work-schedule` (default 08:00–17:00, grace 15) |
| `payroll.ts` | payroll settings (AppMeta `payroll-settings`), `computeSlip`, `totals`, `eligibleWhere`, `isSaudi`, status labels |
| `performance.ts` | 7 criteria, rating bands, periods (Qn/Hn/year), `computeMetrics`, `canReview` |
| `positions.ts` | position level labels & styles |
| `leaders.ts` | `loadLeaders()` — leadership positions + holders for the "direct manager" dropdown |

---

## 2. Implemented features & modules

### 2.1 Platform foundation
- **Login page:** full-screen Riyadh skyline photo with navy overlays; light glass card (red logo, tagline, «تسجيل الدخول», email + password fields with icons, **show/hide password** toggle, red gradient button, "forgot password → contact the system admin" note, «بياناتك آمنة ومحمية»); welcome side on desktop («مرحباً بك في / منصة NGT» in gold gradient, slogan «نطور شركات الغد», 4 glass feature tiles: شريكك الدائم، تسهيل أعمالك، الالتزام بالأنظمة، نمو أكبر). On mobile only the card + slogan show.
- Login (email + password), logout, 8-hour JWT session cookie (httpOnly, sameSite lax, secure in prod).
- Forced password change on first login for accounts created with a temporary password (`mustChangePassword`); user is redirected to `/account?first=1` until changed.
- "حسابي" page: profile summary, permissions summary, change password.
- **Sidebar** (navy glass, silver logo, gold divider; active item = gold gradient pill with navy text; skyline SVG + gold slogan at the bottom): Home, **خدماتي** (if user has an employee profile), **تقييم أداء فريقي** (line managers without HR permission), **طلبات بانتظار موافقتي** (with count), the 6 department sections filtered by permission (expandable), Settings (admin only: المستخدمون والصلاحيات، **بيانات المنشأة**، القوائم والمراحل). Mobile drawer.
- **Header:** user initials avatar (navy + gold ring), name, role/job title, حسابي, خروج.
- **Home dashboard** (all numbers from real data, permission-filtered):
  - Banner: skyline photo, today's long date, slogan in gold, company name, quick actions (معاملة جديدة / العملاء / طلب إجازة per permission), welcome glass box with the count of items needing action.
  - Attendance widget (employees).
  - Stat tiles (dark glass, colored gradient icon tiles): open, overdue, my open transactions, clients, companies, client alerts, my due follow-ups, current staff, HR alerts, on leave today.
  - (requests permission) **المعاملات الحديثة** (last 5 updated) · **حركة المعاملات** (`MonthlyChart`: bars = new transactions, line = transactions that reached a DONE stage, per month, last 12 months, RTL time axis, hover `<title>` per month, "عرض البيانات كجدول") · **نظرة عامة** donut (completion rate = DONE / (DONE + OPEN); cancelled excluded) with open/done/overdue/cancelled counts.
  - **معاملاتي القادمة** (my 5 nearest due) · **تحتاج إجراء** (overdue tx, pending leave approvals, draft payroll run, my due follow-ups, expired client items, HR alerts) · **أقسام المنصة** tiles (first sub-page of each permitted section + settings for admins).
- Generic placeholder page for any sub-section not yet built.

### 2.2 Clients (العملاء) — CRM
- **Clients:** name, national ID/iqama (unique, 10 digits starting 1/2), phone(s) + WhatsApp link, email, nationality, city, status (LEAD/ACTIVE/INACTIVE), VIP, source, **account manager** (user), notes, archive (soft, managers only). Quick-create first company (name + CR) in the add-client form.
- **Client page (tabs):** overview (stats, info, edit, client alerts) · companies · documents · contracts · communications · transactions. Buttons: WhatsApp, **عرض سعر** (new quote), new contract, new transaction, monthly report, archive.
- **Companies:** CR number (unique, 10 digits) + expiry, unified number 700 (unique), VAT number (15 digits, starts/ends with 3), short national address (AAAA9999), MOL file no., GOSI no., legal form, city, activity, **Nitaqat** band, Saudi/non-Saudi headcount → **Saudization %**. Company page with tabs.
- **Documents:** up to 10 per client/company (5 per contract), typed, optional expiry with red/orange highlighting; PDF/images ≤10 MB; view/download/delete.
- **Contracts:** C-0001 numbering, one-time / monthly package / annual, value, start/end, auto-renew, terms, attachments; states active/ending(≤30d)/expired/cancelled/upcoming; renew (+1 month / +1 year) and cancel (MANAGE). Contracts list with KPIs (active, ending in 30d, monthly package revenue).
- **Communications log:** call/WhatsApp/meeting/visit/email/other, summary, follow-up date/time + assignee + note; overdue/today highlighting; "تمت المتابعة" toggle; views: my follow-ups, due, full log.
- **Alerts page (التنبيهات والمواعيد):** follow-ups (overdue + 7 days), contracts ending/ended, documents expiring (60d), CRs expiring (60d); "my clients only" filter.
- **Excel import** (template download → "check" pass with per-row errors → "import"); de-duplication by national ID, or name+phone; skips existing CR/unified numbers; up to 2000 rows, 5 MB.
- **Excel export:** clients + companies (2 sheets), contracts.
- **Monthly client report** (printable A4 / save as PDF with logo): month summary, transactions & last notes, companies status (CR expiry, Nitaqat, Saudization), documents needing renewal, contracts, communications.

### 2.3 Transactions (المعاملات)
- Transaction (TR-0001) per company: title, description, **government entity → filtered service** (ServicePicker), assignee, platform reference no., office fee + government fees (SAR), due date.
- Stages (configurable, 13 default) with kind OPEN/DONE/CANCELLED; event timeline (stage changes + notes, user & time).
- List with filters (status open/overdue/closed/all, stage, entity, service grouped by entity, assignee incl. "mine", free search incl. TR number/CR/platform ref).
- Tracking board (Kanban columns per OPEN stage, overdue highlighted, "mine only").
- **Service catalog:** ~84 services under 18 government entities seeded from the company profile + 6 general services; retired old generic services deactivated (not deleted).
- **Quotes (عروض الأسعار)** `/requests/quotes` — built 2026-11-26, deployed and verified by the owner:
  - QT-0001 numbering; client (required) + company (optional, must belong to the client); title; line items (optional catalog service — picking one pre-fills the description; description; quantity up to 2 decimals; unit price) — max 50 items; **live totals** in the form.
  - Amounts computed in **halalas** (`lib/quotes.ts`): `lineTotal = round(qty × price)`, VAT = round(subtotal × 15%); stored `subtotal`, `vatAmount`, `total`, `vatRate` per quote.
  - **Government fees estimate** (optional) is stored separately and printed in a separate box: paid to government bodies, **not part of the quote total, not taxed** (owner decision: government fees are billed outside the invoice).
  - Payment terms (free text + datalist: دفعة واحدة مقدماً، دفعة واحدة عند التسليم، 50% مقدماً و50% عند التسليم، أقساط، اشتراك شهري); notes/terms (pre-filled from company profile default terms).
  - Validity: `validUntil` defaults to today + company setting (**10 days**); cannot be in the past.
  - Status: DRAFT → SENT (sentAt) → ACCEPTED / REJECTED (optional reason) / CANCELLED (decidedAt). **EXPIRED is derived** (`quoteView`): DRAFT/SENT with `validUntil` < today. Editing allowed only while DRAFT/SENT (items are replaced on save).
  - Actions: تسجيل الإرسال، قبول، رفض (reason), إلغاء، **نسخ كعرض جديد** (fresh dates), حذف المسودة (MANAGE, DRAFT only), إعادة فتح كمسودة (MANAGE, from REJECTED/CANCELLED).
  - **Convert accepted quote → transaction** (once; `Quote.transactionId` unique): title = quote title, description = bullet list of items, fee = subtotal (pre-VAT), govFees = estimate, service/entity = first item with a catalog service, first active OPEN stage, event note «تم إنشاء المعاملة من عرض السعر QT-xxxx». Asks for the company if the quote has none.
  - List: KPIs (open quotes count + value, accepted this month count + value, expired without reply), status filter (السارية/منتهية الصلاحية/المقبولة/المرفوضة-الملغاة/الكل), search (number, title, client, company), days-left hint.
  - **Printable A4 quote / PDF** (`/requests/quotes/[id]/print`): title «عرض سعر / Quotation», number, dates; seller block from company profile (legal name, VAT no., **«الرقم الموحد»**, address, phone/email); buyer block (company or client, client name, company VAT, unified/CR number, city/address, phone); items table (navy header); totals; gov-fees box; payment terms, notes, validity sentence, bank + IBAN; footer; **NGT logo watermark** (red logo, ~6% opacity, rotated, centered, repeats per printed page). Warning on screen if the company profile is incomplete. **This is a quote, not a tax invoice.**
- **Transaction actions** — built in session 3 (owner decisions 2026-11-26), pushed `d505353`, deployed:
  - **Priority** (عادية / مهمة / عاجلة) on create/edit; badge in list, board, detail; list filter.
  - **Confidential** checkbox: visible only to the **assignee and admins** (owner's choice — not even REQUESTS MANAGE or the creator). Enforced via `visibleTxWhere`/`canSeeTx` in: list, tracking board, detail (404), home "recent", client page (transactions + deliveries), company page, client monthly report, deliverables (pending + log), delivery receipt, file download, document upload, delivery recording, all tx actions. Aggregate counts (home tiles, client stats, performance metrics) still include them (numbers only).
  - **Auto-distribution** (owner: least busy): create form defaults to «توزيع تلقائي»; `pickAssignee` = active users with `autoAssign` whose `assignableServices` is empty (= all services) or contains the tx service; fewest OPEN transactions, then name. Also used when converting a quote. Configured per user in **Settings → Users → [user] → التوزيع التلقائي** (badge «مدرج في التوزيع» in the users list). No candidates → unassigned.
  - **Acceptance with pledge (استلام المعاملة بتعهد)** — owner: **mandatory**: while `assigneeId` set and `acceptedAt` null on an OPEN tx, the stage cannot change (select disabled + server check). The assignee sees a pledge panel (job title prefilled from the employee profile, committed completion date ≥ today → becomes `dueDate`, documents/originals received, 2 required pledges); stored in `TxAcceptance` with the exact `pledgeText`; shown as a fixed green record at the top. Reassignment resets `acceptedAt` → new assignee must accept. Home item «… مسندة إليك بانتظار استلامك بتعهد»; list filter «بانتظار استلامي»; "بانتظار الاستلام" hint in list/board. One-time seed `tx-acceptance-v1` marks all pre-existing assigned transactions as accepted so production work does not stop.
  - **Assignment with history** («إجراءات المعاملة» card): REQUESTS MANAGE, or an EDIT user who is the current assignee (transfer to a colleague) or when unassigned. Timeline event ASSIGN «أُسندت من X إلى Y». The assignee field was removed from the edit form.
  - **Extension request** (assignee only, after acceptance, one pending at a time, new date after the current one): approved/rejected by the requester's **direct manager or REQUESTS MANAGE** (owner's choice), never self. Approval updates `dueDate`. Home item «طلب تأجيل … بانتظار قرارك»; list filter «طلبات تأجيل بانتظار قراري». The due date in the edit form is now MANAGE-only (others must request an extension).
  - **Warning (لفت نظر)** to the assignee by their direct manager or REQUESTS MANAGE → red WARNING event.
  - **Internal vs external comments:** «تحديث المعاملة» has a «تعليق خارجي موجّه للعميل» checkbox; external comments get a green badge + «إرسال للعميل على واتساب» link. **The client monthly report now shows only external comments** (internal notes stay internal; old notes were all internal, so earlier months' report rows show «—»).
  - Timeline shows typed events (`TxEventType`: NOTE, ASSIGN, ACCEPT, EXTENSION, WARNING, DELIVERY) with colored dots/labels.
- **Deliverables (تسليم المخرجات)** `/requests/deliverables` — built in session 3 (2026-11-26), **deployed** (owner ran update.sh and tested):
  - **Outputs (المخرجات):** files uploaded on the transaction page (reuses `Document` with `transactionId`; same storage, 10 MB, PDF/images; max 10 per transaction; extra types شهادة / خطاب-إفادة / إيصال سداد). Upload = REQUESTS EDIT; delete = MANAGE or uploader; **a file included in a delivery cannot be deleted** (badge «سُلِّم للعميل»). Download via `/api/files/[id]` with REQUESTS VIEW.
  - **Delivery record (Delivery, DL-0001):** chosen output files + free-text paper originals (one per line, e.g. أصل السجل، ختم الشركة), date/time (Riyadh), channel (باليد / واتساب / البريد / مندوب / المنصة الحكومية / أخرى), recipient name (default = client), recipient ID (optional, 10 digits), phone (default = client phone), message to the client (external note). Several deliveries per transaction allowed (partial delivery). Saving adds a timeline event and, if the box is ticked (default), **moves the transaction to the first active DONE stage («مكتملة ومسلّمة»)**. Delete record = MANAGE (logged in the timeline).
  - **«جاهزة للتسليم» stage flag** (`Stage.readyForDelivery`, editable in Settings → Lists): seeded once ON for «صدرت / معتمدة» (AppMeta `deliveries-v1`). Awaiting-delivery list = transactions in a flagged, non-cancelled stage. Reason: in the default stage list the only DONE stage is «مكتملة ومسلّمة» (= already delivered), so «صدرت / معتمدة» is the real "ready, not delivered" state; old DONE transactions are intentionally **not** flagged as undelivered.
  - Page: KPIs (ready awaiting delivery, deliveries this month, waiting > 3 days), tabs «بانتظار التسليم» (oldest first, "ready since", partial-delivery hint) / «سجل التسليمات», search + "mine only".
  - **WhatsApp:** «إرسال على واتساب» opens wa.me with a formal message (greeting, tx title + TR number + company, the note, list of outputs, signature «فريق شركة نصار جروب التجارية»). Files must be attached manually in WhatsApp (no public file links by design).
  - **Printable receipt (إيصال تسليم مخرجات)** `/requests/deliverables/[id]/receipt`: A4 with watermark, seller/client blocks, transaction, items table (electronic copy vs original/paper, expiry), notes, acknowledgement sentence, signature lines for recipient and deliverer + stamp.
  - Shown on: transaction page (sections «المخرجات» + «سجل التسليم» + form), client page → المعاملات tab («سجل تسليم المخرجات»), home «تحتاج إجراء» (count awaiting delivery).

### 2.8 Administrative Affairs → الصادر والوارد `/admin-affairs/correspondence` (session 3, owner decisions 2026-11-26; pushed `e0de162`, deployed)
- **Outgoing letters:** written from a template (fills subject + body; placeholders in [ ]) or free text; recipient party, optional reference, optional client link, "print without logo" option, attachments (Document owner `letter`).
- **Cycle (owner: review then approve):** DRAFT → «إرسال للمراجعة» → IN_REVIEW → **review (تصديق)** by the author's **direct manager** (Employee.managerId) or ADMIN_AFFAIRS MANAGE → REVIEWED → **approval (اعتماد)** by ADMIN_AFFAIRS MANAGE or admin → APPROVED. Either step can «إعادة للتعديل» (note required) → RETURNED (author edits and resubmits). Nobody reviews/approves their own letter **except admins** (so a single-admin company is not blocked).
- **Numbering (owner: yearly):** outgoing **ص-YYYY-0001** assigned **only at approval** (drafts consume no numbers); incoming **و-YYYY-0001** at registration; `@@unique([direction, year, seq])` + retry on collision. Displayed in natural RTL with `<bdi>` (no `dir=ltr`).
- **Print** `/admin-affairs/correspondence/[id]/print`: A4 letterhead (red logo + legal name unless hidden), number, **Hijri (Umm al-Qura) + Gregorian date** (owner choice; `formatHijri`, `formatDateFull` in format.ts — needs full ICU, which Node 22 official images have), attachments count, «السادة / … المحترمين», subject, body, approver name + job title, footer with company profile data, **QR code**. Unapproved letters print with a «مسودة» watermark and no number/QR.
- **Public verification page** `/verify/[token]` (no login; 32-hex random token; noindex): shows **only letter metadata** (owner choice): valid/cancelled, number, dates, subject, recipient, approver, issuer — never the body. Cancelling an approved letter (ADMIN_AFFAIRS MANAGE, reason required) makes the page say «هذا الخطاب ملغى».
- **Incoming:** register sender, their number, their date, received date, subject, summary, optional client, optional referral to an employee; upload the scanned letter on its page; referral/re-referral with note; «تم الإجراء» by the assignee or MANAGE.
- **List page:** KPIs (my review/approval queue, approved outgoing this year, incoming this month, my drafts/returned), tabs الصادر / الوارد / بانتظار إجرائي / قوالب الخطابات (MANAGE: add/edit/deactivate), search + status + year filters. Home «تحتاج إجراء»: letters awaiting my review/approval, incoming referred to me.
- Default templates seeded once (AppMeta `letters-v1`): خطاب عام، خطاب تفويض مراجعة جهة حكومية، خطاب تعريف بموظف.
- Permissions: section ADMIN_AFFAIRS (`admin-affairs`): VIEW read; EDIT write/submit/register incoming/upload; MANAGE approve, review any, cancel approved/incoming, templates.

### 2.9 Administrative Affairs → الأرشيف والمستندات `/admin-affairs/archive` (session 3; pushed `68a5cf1`, deployed)
- One searchable list of **every uploaded document** (clients, companies, contracts, employees, transaction outputs, letter attachments), each row showing type/title, the owner (colored badge + link to its page + sub-line), file, expiry (red expired / amber ≤ 60 days), uploader, view/download.
- **Visibility = same rules as opening the file** (`/api/files/[id]`), see `lib/archive.ts`; page requires ADMIN_AFFAIRS VIEW.
- Search across document title/file name/type label, client name/ID, company name/CR, contract title/number, employee name, transaction title/number/company, letter subject/party; filters: owner kind, document type, expiry (expired / ≤ 60 days / valid / none). KPIs: total, expired, expiring ≤ 60 days, uploaded this month (clickable). Shows newest 200; **Excel export** `/api/archive/export` (same filters + permissions, up to 5000 rows).
- Prisma gotcha found here: an **empty relation filter `{ transaction: {} }` behaves inconsistently inside `OR`** (dropped) vs top level (matches all). `visibleTxWhere(admin)` returns `{}`, so never nest it as a relation filter inside OR — use `transactionId: { not: null }` for admins (done in archive.ts; deliverables log now skips the filter for admins).

### 2.10 Administrative Affairs → الأصول والعُهد `/admin-affairs/assets` (session 3; owner accepted the proposed defaults; pushed `dcced02`, deployed)
- **Assets (AST-0001):** name, category (editable list, seeded once `assets-v1`: أجهزة حاسب، جوالات وأجهزة لوحية، طابعات ومعدات مكتبية، أثاث، سيارات، أخرى), brand/model, serial/plate (unique check), location, supplier, purchase date/price, warranty end, notes, attachments (Document owner `asset` — invoice, warranty, photos; also in the archive). Status AVAILABLE / IN_CUSTODY / MAINTENANCE / RETIRED / LOST; status changes (MANAGE, confirmation, reason appended to notes) only when not in custody.
- **Custody:** hand an AVAILABLE asset to a non-terminated employee (EDIT) with condition + note → status PENDING; the **employee acknowledges in «خدماتي»** (pledge text shown, checkbox, saved verbatim in `ackText`, method PLATFORM) — or ADMIN_AFFAIRS MANAGE records a **paper-signed form** (method PAPER) for employees without a login. Return (EDIT, confirmation): condition in, next asset status (AVAILABLE / MAINTENANCE / RETIRED / LOST; non-available requires a note), received by.
- **Printable custody form** `/admin-affairs/assets/custody/[id]` (A4: employee & asset blocks, pledge, ack line, signature lines, return/clearance box) — visible to ADMIN_AFFAIRS and to the employee who holds it.
- **Owner rule: an employee's service cannot be ended while they hold PENDING/ACTIVE custody** (`terminateEmployee` returns an error listing the items).
- Employee profile tab **«العُهد»** (HR EDIT or ADMIN_AFFAIRS) with open-count warning; «خدماتي» shows pending acknowledgements + «عُهدي»; home «تحتاج إجراء»: custody awaiting my acknowledgement.
- List page: KPIs (active assets + purchase value, in custody, awaiting acknowledgement, warranty ending ≤ 60 days — clickable), tabs الأصول / العُهد / التصنيفات (MANAGE), search incl. holder name, status/category filters. Purchase value only — **depreciation is deferred to the Accounts module** (owner default).
- `ActionForm` gained an optional `confirm` prop (window.confirm before submit) and an `aria-live` message region (per web-design-guidelines); existing forms unchanged.

### 2.11 Administrative Affairs → المشتريات والموردين `/admin-affairs/procurement` (session 3, owner decisions; pushed `e8cc40d`, deployed)
- **Purchase requests (PUR-0001)** can be created by **any logged-in user** (`/admin-affairs/procurement/new`, linked from «خدماتي»): title, justification, needed-by date, up to 30 items (description, quantity, estimated unit price, "is an asset" + asset category) with a live estimated total.
- **Cycle (owner: direct manager then Administrative Affairs):** PENDING_MANAGER (requester's direct manager via Employee.managerId — skipped if none with a login) → PENDING_APPROVAL (ADMIN_AFFAIRS MANAGE; not own request except admins) → APPROVED → RECEIVED; REJECTED (reason required) / CANCELLED (requester before approval, or MANAGE before receipt). History in `PurchaseEvent`.
- **Supplier quotes (owner: optional):** ADMIN_AFFAIRS EDIT adds quotes (supplier + total incl. VAT + notes) before purchase; cheapest is flagged and pre-selected; files go in the request's attachments (Document owner `purchase`, also in the archive; requester can open them).
- **Receipt:** supplier, actual total incl. VAT, invoice number, received date, actual unit price per asset item → **items marked as assets are created automatically in the asset register** (one Asset per unit, max 50 per item, `Asset.purchaseId` back-link, supplier/price/date filled) — owner choice.
- **Suppliers:** register (name unique, category, contact, phone, email, city, CR/unified 10 digits, VAT 15 digits 3…3, IBAN mod-97, notes, active), supplier page with purchase history, total spent and quotes.
- Pages: list (KPIs: awaiting my action, approved awaiting purchase, purchases this month; tabs طلبات الشراء / بانتظار إجرائي / الموردون), request detail, supplier detail, `/admin-affairs/procurement/mine` (queue for line managers without ADMIN_AFFAIRS access). Request detail visible to ADMIN_AFFAIRS, the requester, and the requester's direct manager. Home «تحتاج إجراء» item for the queue; «خدماتي» shows my last 10 requests.
- No printable purchase order yet; no budget limits; Accounts integration (expenses) comes with the Accounts module.

### 2.12 Visual redesign attempt — rejected by the owner (session 3)
- A creative proposal artifact «الملف والختم» exists (private): https://claude.ai/artifact/Tv3Gr5Jyf2EVpRVFC6qm31 (metro-line transaction tracks, stamps for final statuses, "today's desk" home, folder pages, Ctrl+K search, public «تابع معاملتك», office-language copy, plus 8 accessibility findings from the web-design-guidelines review).
- Then, on request ("premium SaaS like Stripe/Linear/Ramp"), the home page was rebuilt in a Linear-style dark idiom (`ae2753a`) and a design system «ds» was added (`8555a77`: ds- tokens, Readex Pro headings, `src/components/ds`). A sidebar/top-bar version was built but never pushed. **The owner disliked both the new home page and the shell**, so the shell commit was dropped and the two pushed commits were **reverted**; the code is identical to `e8cc40d` again (old home with banner + coloured tiles, Noto Kufi headings).
- Lesson: before restyling, show the owner 2 visual directions as mockups and let them choose (the owner prefers the existing navy/gold look with richer colour over a muted Linear-style dark UI). The accessibility fixes from the review are still worth doing independently of styling.

### 2.13 Saudi landmarks illustration (session 3, owner request)
- The owner supplied a 360×360 transparent illustration of Saudi landmarks (Abraj Al-Bait clock tower, Kingdom Centre, minarets, domes, palms) to replace the skyline photo on the login page and home banner. Source/rights unknown (supplied by the owner, like the earlier photo).
- Processed into **`public/brand/saudi-landmarks.webp`** (1080×705, alpha): the white mist at the bottom turned into translucent haze (colour-to-alpha on near-white pixels in the lower band only, so the white Kingdom Tower stays opaque), softened/faded bottom and side edges, 3× Lanczos upscale + unsharp mask. `BRAND.landmarks`; `BRAND.skyline` kept but unused.
- **Login:** photo background replaced by a navy gradient with gold/blue radial light; the illustration (with a blurred gold glow) replaces the duplicated silver logo above «مرحباً بك في منصة NGT»; on mobile it sits small at the top of the login card.
- **Home banner:** same layout the owner prefers (text + buttons + welcome glass box); the photo is replaced by a navy gradient with a gold glow, and the illustration sits between the text and the welcome box on `xl` screens (≥1280px) and above the text on narrower screens.

### 2.14 Server disk (session 3, 2026-11-26)
- Owner checked the server: disk 75 GB, **58 GB used (80%)**, but uploads only 4.3 MB and backups 56 MB. `docker system df` showed **Docker build cache = 55 GB (199 entries, 53 GB reclaimable)** accumulated by every `update.sh` (`docker compose up -d --build`); images 2.2 GB, volumes 68 MB. The owner ran `docker builder prune -af` (safe: never touches volumes/DB).
- `scripts/update.sh` now runs `docker builder prune -af || true` after each update (session 5: the old `--filter "until=24h"` let several same-day updates pile up 38 GB again; the owner cleaned it on 2026-11-30 → 6.5 GB used / 66 GB free) and prints disk usage at the end. **Never** run `docker system prune --volumes` or `docker volume prune` on the server (db-data volume).
- Storage outlook: data and files are tiny; object storage is not needed yet. Priority instead: **off-server backups** (backups still live on the same server) and, medium term, moving server + DB + files to a Saudi region (PDPL) — then use that provider's object storage for uploads (`lib/storage.ts` is the single place to change).

### 2.15 Global search + notifications bell (session 4, owner decisions 2026-11-29)
Owner choices (all the recommended options): search = **instant dropdown + full results page**; bell = **stored notifications with read/unread**; events = **all four groups** (transactions, correspondence, purchases & custody, leaves).
- **Header** (`(dashboard)/layout.tsx`): search bar on the right (start), bell + avatar + حسابي + خروج on the left. Header is now `relative z-30` (otherwise the home banner covered the dropdowns); the mobile hamburger in `Sidebar.tsx` moved to `z-40` so it stays clickable. On phones (<640px) the user name and the «حسابي/خروج» labels are hidden (icons with `aria-label`), and search is a magnifier button that opens a full-width bar.
- **Search** — `lib/search.ts` `globalSearch(user, q, take)` (min 2 chars, max 100): one query per group, **permission-filtered**: clients & companies (CLIENTS VIEW), transactions (REQUESTS VIEW, respects `visibleTxWhere` confidentiality) & quotes, employees (EMPLOYEES VIEW; national-ID search only with MANAGE), letters & assets (ADMIN_AFFAIRS VIEW), purchase requests (ADMIN_AFFAIRS VIEW = all, otherwise own only). Number queries: `TR-0042`, `42`, `QT 7`, `AST-3`, `PUR-1`, `EMP 5`; letters `ص-2026-0003` / `و-2026-12`. `GET /api/search?q=` (4 per group) feeds `components/GlobalSearch.tsx` (debounced 220 ms, abortable, combobox/listbox ARIA, ↑/↓/Enter/Esc, **Ctrl+K / ⌘K** from any page); Enter without a highlighted row opens **`/search?q=`** (20 per group, each group links to its section list pre-filtered with `?q=`).
- **Notifications** — model `Notification` (+ enum `NotificationKind`: TRANSACTION, LETTER, PURCHASE, CUSTODY, LEAVE), migration `*_notifications` (additive). `lib/notifications.ts`: `notify({to, actorId, kind, title, body, href})` (dedupes, never notifies the actor, clips text, **swallows errors** so an action never fails because of a notification), `sectionUsers(slug, level)` (active users with that level + admins), `managerUserOf`, `approversOf(userId, slug)` (direct manager's login if any, else the section's MANAGE holders). `components/NotificationBell.tsx` polls `GET /api/notifications` (unread count + latest 8) on every navigation, on window focus and every 60 s while visible; click = mark read + navigate; «تحديد الكل كمقروء»; «عرض كل الإشعارات» → **`/notifications`** (filters all/unread + by kind, 30 per page). Server actions in `(dashboard)/notifications/actions.ts`. Read notifications older than **180 days** are deleted by the seed at each start (they are alerts, not business records).
- **Events → recipients:**
  - Transactions: assignment (manual, on create, auto-distribution, from quote conversion) → assignee · pledge-acceptance → whoever made the last assignment (else creator) · extension request → approvers (direct manager / REQUESTS MANAGE; **admins only for confidential transactions**) · extension decision → requester · warning → assignee · stage change or comment by someone else → assignee.
  - Correspondence: sent to review → author's direct manager (else ADMIN_AFFAIRS MANAGE) · reviewed → ADMIN_AFFAIRS MANAGE (approvers) · returned / approved → author · incoming letter referred (on register or later) → assignee.
  - Purchases: new request → direct manager (PENDING_MANAGER) or ADMIN_AFFAIRS MANAGE · manager OK → MANAGE holders; manager reject → requester · approval/reject → requester (+ on approval, ADMIN_AFFAIRS EDIT holders «جاهز للشراء») · received → requester.
  - Custody: assigned → the employee's login (link to «خدماتي» where the pledge is) · acknowledged on the platform → the person who assigned it.
  - Leaves/permissions: submitted → employee's direct manager login (else EMPLOYEES MANAGE) · decided → the employee (and the submitter if filed on behalf).
- Verified locally with Playwright (desktop 1440 + mobile 390, no horizontal scroll): assign → bell on the assignee; acceptance → admin; extension → manager; decision → requester; purchase without manager → admin; search dropdown, keyboard navigation, `/search`, `/notifications`, Sara (no HR permission) gets no employee results.

### 2.16 Transactions upgrade «زي جهات» (session 4, owner choices 2026-11-29)
Owner picked (multi-select): transfer an employee's transactions · employee review · Excel export + more filters · **PDF export of a transaction** · **comments in the middle of the page as the largest area** (owner's own wording) · employee rating on the transaction · sharing with colleagues · comment attachments · external assignment to another office/entity. (Not picked: printable pledge receipt — the PDF covers the pledge text.)
- **Transaction page layout** (`requests/all/[id]/page.tsx`): 3 columns on `xl` — details card on the right (empty fields hidden), **comment composer + timeline in the centre (widest)**, actions on the left (assign/extension/warning, participants, external, rating); `lg` = details + comments with the action cards in a 2-column row below; phones show the comments first (`order-first`). Edit form, outputs and deliveries are full width below. Opening the page marks that transaction's notifications read.
- **Comment look (owner chose option «ج · بطاقات الهوية» from 3 mockups):** each timeline entry is a rounded card filled with an NGT-identity gradient by type — internal comment navy (white text), external-to-client gold, stage change maroon, assign ivory, acceptance deep green-teal, extension sand, warning NGT red, delivery green, share light navy, external assignment copper, rating dark gold; text 17px bold (`EVENT_STYLE` / `tone()` in the page). Rejected alternatives: «أ · الكحلي والذهبي» (ivory cards + side stripe) and «ب · نقشة السدو» (Sadu-pattern band + seal).
- **Delete a comment:** trash icon on plain comments only (type NOTE without a stage change — system events like assignment, acceptance, warnings and stage changes stay as an audit trail); allowed for the comment's author or REQUESTS MANAGE, with a confirm dialog; its attachments are deleted from disk too (`deleteComment` in `tx-extra-actions.ts`).
- **Comments:** composer = text + stage (EDIT only) + `FilePicker` (new `components/ui/FilePicker.tsx`, Arabic labels) for up to **3 PDF/image files, 10 MB total** (`serverActions.bodySizeLimit` is 11 MB) + external flag. Attachments are `Document` rows with **`eventId`** (no `transactionId`, so they don't count toward the 10 outputs and never appear as deliverables); served by `/api/files/[id]` with the transaction's visibility rule. Participants (even with REQUESTS VIEW only) may comment; stage changes still need EDIT. Comment/stage notifications go to the assignee **and participants**.
- **Sharing (المشاركة):** `TxParticipant` (unique tx+user). Added by the assignee or REQUESTS MANAGE; removed by them or by the participant (leave). Participants see the transaction **even if confidential** — `visibleTxWhere` includes `participants.some`, and `canSeeTx(user, tx)` accepts an optional `participants` list (pass it wherever confidential access matters: tx page, actions, file route, document upload). Event type `SHARE`.
- **External assignment (الإسناد الخارجي):** `TxExternal` (party, contact, task, cost, dueDate, status OPEN/DONE/CANCELLED, result). Add while the tx is OPEN (EDIT); close with result («أُنجز» / «إلغاء» + reason). Overdue reply date flagged in red. Event type `EXTERNAL`; assignee + participants notified. List filter «بانتظار جهة خارجية».
- **Rating (تقييم الموظف):** `TxRating` (1–5 + note, unique per tx + rated user, editable). Only when the stage kind is **DONE**, by the assignee's direct manager or REQUESTS MANAGE (`isManagerOf`). Visible to the rated employee, their managers and MANAGE. Event `RATING`, assignee notified. Ratings and warnings now also appear in the periodic performance review metrics (`computeMetrics` → `txRatingAvg`, `txRatingCount`, `warnings`; older saved reviews simply don't show them).
- **PDF / print:** `/requests/all/[id]/print` — A4 with logo + watermark; **«النسخة الداخلية»** (all events incl. internal comments, pledge text, fees, priority) and **«نسخة العميل»** (`?v=client`: external comments only, no fees/priority/internal notes). «طباعة / حفظ PDF» uses the browser's Save-as-PDF.
- **List** (`requests/all`): filters moved to `lib/tx-list.ts` (`txListWhere`, shared with the export) — new: client, «بدون مسؤول», created-date range (from/to `DateField`), statuses «معاملات عليها لفت نظر», «بانتظار جهة خارجية», «مشاركة معي». Buttons: **تصدير Excel** (`/api/export/transactions?<same filters>`, up to 5000 rows; fee columns only for EDIT+), طباعة, نقل معاملات موظف (MANAGE), مراجعة معاملات الموظفين. Red **«جديد»** badge = the user has unread notifications for that transaction.
- **Transfer (نقل المعاملات):** `/requests/transfer` (REQUESTS MANAGE): pick the employee → their open transactions (pre-ticked) → target + reason → each tx reassigned, `acceptedAt` reset (new pledge required), ASSIGN event per tx, one summary notification to each side.
- **Employee review (مراجعة معاملات موظف):** `/requests/review` — per employee: open, overdue, awaiting acceptance, completed, warnings, extension requests, average rating, for 30/90/365 days. REQUESTS MANAGE sees everyone; a line manager sees their direct team. `/requests/review/[userId]` details (open list, warnings with notes, extension requests and decisions, ratings, completed). Access = `isManagerOf`.
- Migration `*_transactions_jehat` (enum values SHARE/EXTERNAL/RATING, enum ExternalStatus, tables TxParticipant/TxRating/TxExternal, `Document.eventId`; additive only).
- Verified with Playwright: assign → accept → comment with PDF (file served 200) → share (Khaled sees it under «مشاركة معي» with «جديد») → external assignment → move to «مكتملة ومسلّمة» → rate 5 → both print versions → Excel 200 → transfer 9 open tx Sara→Khaled (Khaled notified) → review pages; desktop 1440/1100 and mobile 390 without horizontal scroll.

### 2.17 الحضور والانصراف — separate module (session 4, owner decisions 2026-11-29)
Owner choices: verification = **plain button only** (no GPS/QR/selfie) · **one schedule for everyone + a Ramadan schedule** · **separate permission** (new `Department.ATTENDANCE`; seed step `attendance-perms-v1` copied every existing EMPLOYEES permission level to ATTENDANCE once) · extras = **fingerprint-correction requests, missions & remote work, overtime, fingerprint-device import** (all four).
- **Navigation:** new sidebar section «الحضور والانصراف» (`/attendance/*`, icon clock) with: لوحة اليوم `today` · السجل الشهري `calendar` · التقارير `report` · الطلبات والموافقات `requests` · استيراد جهاز البصمة `import` · المواعيد والإعدادات `settings`. Self-service `/attendance/mine` («حضوري وطلباتي» in the sidebar for every user with an employee file, and linked from خدماتي). Line managers without the permission get «طلبات حضور بانتظار موافقتي» in the sidebar when something waits (`pendingAttCount`). The old `/employees/attendance` redirects to `/attendance/today`; the «الحضور والانصراف» sub-item was removed from الموظفين.
- **Logic (`lib/attendance.ts`, `lib/schedule.ts`):** settings in AppMeta `work-schedule` now = `{start, end, grace, earlyGrace, overtimeMinMinutes, ramadan: {start, end, periods: [{from,to}]}}` (old JSON still reads fine). `scheduleOn(day)` picks the Ramadan hours inside a Ramadan period. `attendanceData()` now also loads approved missions and approved overtime and exposes `state(employee, day)` (use it instead of calling `dayState` by hand). New day state **`mission`** (approved full-day mission/remote = not absent); present days carry `late`, **`early`** (early leave), **`worked`** minutes and the mission if any — a partial-day mission (times) cancels lateness/early leave it covers. `monthSummary` adds mission, earlyCount/Minutes, workedMinutes, missingOut (days without checkout), overtimeMinutes; `commitmentRate` = (present + leave + mission) ÷ workdays.
- **Pages:** *today* — auto-refresh every 60 s, NGT ring for attendance %, KPI tiles, **arrival-time histogram** (15-min buckets, grace band, start line; SVG), filter chips (present/late/early/mission/leave/absent/not-yet/no checkout), table with worked hours, late, early, source tag (المنصة / تعديل يدوي / تصحيح معتمد / جهاز البصمة) and inline manual edit (EDIT). *calendar* — **month matrix** employees × days with coloured letter cells (ح ت غ إ م ر), tooltip per day, commitment % per row; click a name → that employee's calendar (`MonthAttendance`, now also shows early leave, mission and approved overtime). *report* — KPIs, **6-month commitment trend** (SVG line), «الأكثر تأخيراً» bars, full table, Excel (`/api/export/attendance?month=`, now gated by the ATTENDANCE section and with mission/early/worked/missing-out/overtime + source columns), print. *requests* — tabs corrections / missions / overtime, pending or all, decide inline (overtime can be approved for fewer minutes), «تقديم طلب نيابةً عن موظف» for EDIT. *import* — see below. *settings* — schedule (+ early-leave grace), Ramadan hours and periods, official holidays, **attendance-device codes per employee** (`Employee.attendanceCode`, unique).
- **Attendance card (`AttendanceWidget` + client `AttendanceButtons`, owner requests):** one-click buttons, no typing — **تسجيل الحضور green**, **تسجيل الانصراف NGT red**, **إذن مؤقت amber** = «خروج بإذن ثم عودة»: first click creates a PERMISSION leave request for today with `startTime` = now and `endTime` null (the button turns into «عودة من الإذن» and check-out is disabled meanwhile); the second click fills `endTime`/`minutes` and notifies the approvers (`leaveApprovers`, now in `lib/leave.ts`); `decideRequest` refuses an open permission. **طلب إجازة blue** (with a confirm dialog naming the day) = one-day ANNUAL leave for today if the employee hasn't checked in and the working day isn't over, otherwise the next working day (`quickLeaveDay` in `lib/attendance.ts`, skips weekends/holidays), balance and overlap checked; shows «طُلبت الإجازة» once requested. The card uses the Ramadan hours when applicable. Shown on the home page, خدماتي, لوحة اليوم and حضوري وطلباتي.
- **Accounts without an employee file** (e.g. the owner's «مدير النظام» admin account) can't check in, so the card is hidden for them. On «لوحة اليوم» they now see an explanation, and an **admin** gets a form `linkMyEmployee` to link the account to an existing employee file without a login, or to create a new employee file in their own name (job title + hire date). After that the buttons appear everywhere.
- **Requests:** models `AttendanceCorrection`, `AttendanceMission` (kind MISSION/REMOTE, date range, optional times for a single day, place, purpose), `OvertimeRequest` (minutes, approvedMinutes), shared enum `AttRequestStatus`. Decided by the employee's direct manager (login) or ATTENDANCE EDIT, never by the employee (`canDecideAtt`); the employee can cancel while pending. Approving a correction writes the attendance row with `source = "CORRECTION"`. Notifications kind **ATTENDANCE** (new enum value) to approvers on submit and to the employee on decision.
- **Overtime → payroll:** `computeSlip` adds approved overtime for the month: hours × (total wage ÷ 30 ÷ daily hours + 50 % of basic ÷ 30 ÷ daily hours) — Labor Law art. 107, daily hours from the schedule. New payroll setting «احتساب العمل الإضافي المعتمد» (`payOvertime`, default on). `Payslip.overtimeMinutes` stores the minutes; on recalculation the overtime amount is refreshed from approved requests when there are any, otherwise the previous manual amount is kept.
- **Device import (`lib/punch-import.ts`):** accepts ZKTeco-style Excel/CSV (header detection: AC-No / User ID / رقم + Date/Time, or separate Date and Time columns) and headerless `attlog.txt`; dates `YYYY-MM-DD`, `YYYY/MM/DD`, `DD/MM/YYYY`, AM/PM or ص/م, Excel date cells; Arabic digits OK. First punch of the day = in, last = out; merged with existing rows (earliest in / latest out); rows edited manually or by an approved correction are never touched; idempotent. «معاينة فقط» (dry run) is ticked by default. Each real import is logged in `AttendanceImport` (file, punches, days updated, unmatched codes).
- Migration `*_attendance_module` (enum values Department.ATTENDANCE + NotificationKind.ATTENDANCE, enums AttRequestStatus/MissionKind, tables AttendanceCorrection/AttendanceMission/OvertimeRequest/AttendanceImport, `Employee.attendanceCode`, `Payslip.overtimeMinutes`; additive only).
- Verified with Playwright on fictional data (6 employees, November): Sara submits correction + mission + overtime → Khaled (manager, no attendance permission) sees the sidebar link, approves all (overtime 2 h → 1 h 30) → correction written with source CORRECTION, notifications both ways; admin pages today/calendar/report/import (dry run then real: 4 punches, unknown code 999 reported)/settings; Excel 200; all pages 390 px wide without horizontal scroll.

### 2.18 Employees / HR upgrade (session 4, owner decisions 2026-11-29)
Owner choices: employee card design **«ج · البطاقة الفاخرة»** (from 3 mockups: navy card with gold border, big photo on one side, gold EMP-number badge) · photos uploaded **by HR only** (EMPLOYEES EDIT) · all extras: new profile header, printable ID card with QR, staff directory for everyone, occasions, plus «كل ما تستخدمه الشركات العالمية في مداولات الموظفين» → implemented as **HR self-service requests with auto-generated letters** and **onboarding/offboarding checklists** (the two most common HRIS workflows); ideas not built yet are listed in §10.
- **Photo:** `Employee.photoKey/photoUpdatedAt`. `PhotoUploader` (client) crops to a square (slightly above centre) and downsizes to ≤600 px JPEG in the browser, then `uploadEmployeePhoto` validates magic bytes and stores it via `lib/storage` (old file deleted). Served by `/api/employees/[id]/photo` to any logged-in user (needed by the directory), `Cache-Control: private, max-age=86400` with `?v=<photoUpdatedAt>` busting. `EmployeeAvatar` now takes `photo` (and `square`, size `xl`); `photoUrl(e)` builds the URL.
- **List `/employees/profiles`:** now **square tiles, 4 per row** like clients/companies (owner request) using `OrgSquare` with `cover` (photo fills the top 60 %, gold-tan initials tile otherwise), EMP badge, position / alerts / open-checklist chips, name, title · department, status + service. (`EmployeeCard` — the wide option ج card — is no longer used in the list; `empNo` is still exported from it.) Previously: KPI tiles in the unified `card-dark` style (`components/ui/Kpi.tsx`), gold status chips like the transactions/attendance pages, occasions strip, alert count and open-checklist count per card, buttons to the directory and HR requests.
- **Profile header:** navy/gold hero with 144 px photo (change/remove for EDIT), gold EMP badge, name, title, status, position, direct manager; bottom stats: hire date, service, **annual-leave balance, attendance commitment this month, last performance score** (EDIT only). Button «بطاقة الموظف». New tabs «التهيئة وإنهاء الخدمة» and «طلبات الموارد البشرية» (EDIT).
- **ID card `/employees/profiles/[id]/card`** (EDIT): CR80 size (85.6 × 54 mm) front (photo, name AR/EN, title, department, EMP number, silver logo, gold edge) and back (company, hire date, return notice, phone, **QR**). `Employee.cardToken` (24 hex) is created on first view; «إعادة إصدار الرمز» invalidates printed cards. Public verify page **`/verify/emp/[token]`** (outside the auth middleware like letter verification) shows only photo, name, title, EMP number and whether the holder is still employed; photo via `/verify/emp/[token]/photo`.
- **Directory `/directory`** (every logged-in user; sidebar «دليل الموظفين»): grouped by department, photo, title, EMP number, **today's status from attendance** (present / mission / leave / not arrived), call / WhatsApp / email buttons; no IDs, salaries or other sensitive fields. Names link to profiles only for EMPLOYEES VIEW.
- **Occasions (`lib/occasions.ts`):** birthdays (from `birthDate`), work anniversaries (≥1 year) and new hires within 30 days (14 on the home page); shown on the employee list, the directory and the home page.
- **HR requests (`HrRequest`, `HrRequestType`, `HrRequestStatus`; number HR-0001):** تعريف بالراتب، تعريف بدون راتب، شهادة خبرة، سلفة (amount + 1–24 instalments)، تحديث بيانات، أخرى. Employees submit from «خدماتي» (HR can submit on behalf); EMPLOYEES EDIT holders get an **HR** notification (new `NotificationKind.HR`) and process them at **`/employees/requests`** (sub-item «طلبات الموظفين»): in progress / complete / reject with note → employee notified. Completing a letter type produces a **printable letter** `/employees/requests/[id]/letter` (A4, letterhead + watermark, HR-number, Gregorian + Hijri date, addressee, masculine/feminine wording from `gender`, salary breakdown for تعريف بالراتب, signature and stamp areas) available to HR and the employee; a salary certificate cannot be completed when no salary is recorded. Salary advances are recorded only (not yet deducted in payroll automatically — add as «خصم آخر» on the payslip).
- **Onboarding / offboarding (`EmployeeTask`, `LifecycleKind`):** «بدء القائمة» creates a Saudi-practice checklist (`DEFAULT_TASKS` in `lib/hr-requests.ts`: Qiwa contract, GOSI, Mudad/WPS, documents, photo + ID card, platform account, manager + device code, custody, policies, probation review / resignation letter, custody clearance, transaction transfer, account deactivation, end-of-service, GOSI exit, Qiwa exit, experience certificate, exit interview); tick, add or delete tasks; progress bar; who/when recorded.
- Migration `*_hr_upgrade` (NotificationKind.HR, Employee.photoKey/photoUpdatedAt/cardToken, enums HrRequestType/HrRequestStatus/LifecycleKind, tables HrRequest/EmployeeTask; additive only).
- Verified with Playwright on fictional data: photos uploaded for 4 employees, list/profile/ID card/verify page (200, public, photo served), directory as Sara, Sara's salary-certificate request → HR completes → letter printed; the no-salary guard; checklist start/tick; all pages 390 px wide without horizontal scroll.

### 2.19 Clients & companies — same identity as employees (session 4, owner request 2026-11-29)
Owner: «نفس الهوية… الصورة تبقى لوجو العميل، والشركات تاخد مربعات بألوان إبداعية… استعين بكل شيء عالمي». Built directly in the already-chosen «البطاقة الفاخرة» style (no new mockups needed).
- **Codes & logos:** `Client.number` → **CL-0001**, `Company.number` → **CO-0001** (SERIAL columns, existing rows numbered by the migration), searchable in the lists («CL-12», «12»). `logoKey/logoUpdatedAt` on both; uploaded by CLIENTS EDIT from the profile header through the generic **`components/ImageUploader.tsx`** (`mode="contain"`: no cropping, transparency kept, ≤512 px PNG; `mode="cover"` is used for employee photos — `PhotoUploader` now wraps it). Served by `/api/logos/[kind]/[id]` to users with CLIENTS or REQUESTS access. Actions in `clients/logo-actions.ts`.
- **Creative tiles (`components/clients/OrgTile.tsx`, `lib/crm.ts`):** without a logo, a square with a deterministic gradient from an identity palette (`TILES`: royal navy, gold, NGT maroon, Saudi green, turquoise, copper, royal purple, navy→gold), two geometric overlays and two initials that skip generic words (شركة/مؤسسة/مجموعة…) and the «ال/لل/وال/بال» prefix.
- **Square tiles (owner request: «مربعات كبيرة، 4 في الصف»):** the lists now use `components/clients/OrgSquare.tsx` — square cards (`aspect-square`), 4 per row on `xl`, 3 on `lg`, 2 on phones; top 60 % = logo on white or the creative tile with large initials, gold code badge top-right, status chips (VIP / overdue / CR) top-left (bottom-left on phones); bottom = name, one sub-line, status + health or Nitaqat + Saudization. (The earlier wide `OrgCard` was removed; the description below of what each card shows still applies.)
- **Cards (previous wide design, replaced by the squares):** same luxury card as employees — logo on white or the creative tile on one side, gold code badge, VIP star, overdue-transactions chip. Clients: city · companies · open transactions, manager, phone, status, **health score** and last contact. Companies: owner, legal form/city/activity, CR number + expiry, CR status chip (ساري / ينتهي قريباً / منتهٍ), Nitaqat, Saudization %, open transactions.
- **Lists:** KPI tiles (`Kpi`) — clients: active, leads, «يحتاجون متابعة», total fees; companies: count, expired CRs, expiring in 30 days, average Saudization. Gold chips (status, «يحتاجون متابعة», «سجل منتهٍ أو قريب») and a **cards / table toggle** (`?view=table` keeps the previous table, now with tiles).
- **Client health score (`clientHealth` in `lib/crm.ts`, batch loader `clientStats` in `lib/crm-data.ts`):** Customer-Health-Score style 0–100 — minus for no contact/activity (>45/90/180 days), overdue transactions, expired/expiring documents or CRs, ended contract without renewal, INACTIVE; small plus for active contract/open work; leads have no score. Levels: ≥75 «علاقة ممتازة», 50–74 «يحتاج متابعة», <50 «معرّض للفقد»; the reasons are listed under the client header and in the card tooltip.
- **Headers:** client and company pages got the navy/gold hero (big logo/tile with upload/remove, code, name, VIP, status, manager/owner, action buttons) with a ring for the health score (client) or Saudization % + Nitaqat (company), and a stats strip (companies / open & total transactions / fees / last contact — or CR, expiry, unified number, transactions, contracts & documents). The client «الشركات» tab shows company tiles + codes.
- Migration `*_client_logos` (Client/Company `number` SERIAL + unique, `logoKey`, `logoUpdatedAt`; additive only). Verified with Playwright on fictional data (6 clients, 6 companies, 2 uploaded logos): lists, table view, both profiles; 390 px without horizontal scroll.

### 2.20 Quick wins: Arabic search, login protection, audit log, daily reminders (session 5, owner decisions 2026-11-30)
Owner choices: lockout **5 wrong attempts → 15 minutes** (recommended); reminders = **all four groups + «all your other ideas»**; audit = **every add/edit/delete + logins** (recommended).
- **Arabic-normalised search** — `lib/ar-search.ts`: `arIds(table, q)` runs one raw SQL per table with `translate(lower(col), FROM, TO) LIKE '%'||translate(lower(q))||'%'` (أ/إ/آ/ٱ→ا, ى/ئ→ي, ة→ه, ؤ→و, Arabic-Indic digits → Latin, tatweel + harakat removed). Column lists are a fixed whitelist (`COLUMNS`), the query is a bound parameter (LIKE wildcards escaped). `arLookup(q, tables)` + `arIn(hits, table, fk?)` produce `{ id/fk: { in: ids } }` conditions that are **added to the existing `OR`** (old `contains` conditions kept). Only runs when the query contains Arabic letters. Applied in: global search (`lib/search.ts`, which also converts Arabic-Indic digits), clients directory, companies, contracts, transactions list + Excel export (`txListWhere(user, sp, ar)` + `TX_AR_TABLES`), quotes, deliverables, employees profiles, employee directory, leaves, correspondence, assets/custody, procurement + suppliers, archive + export (`archiveWhere(user, f, ar)` + `ARCHIVE_AR_TABLES`). No migration/index (tables are small; revisit with a generated column if they grow).
- **Login protection** — `User.failedLogins/lockedUntil/lastLoginAt/sessionVersion`. `login/actions.ts`: 5 consecutive wrong passwords → `lockedUntil = now + 15 min` (counter reset), message tells the user to wait or ask the admin; correct password while locked is refused; success resets the counter and sets `lastLoginAt`. Unknown e-mails get the same generic message and a dummy bcrypt compare (no account enumeration by timing). Extra in-memory per-IP limit (`lib/login-guard.ts`: 20 failures / 15 min; single server only). **Session revocation:** the JWT now carries `v = sessionVersion`; `getCurrentUser` rejects a cookie whose `v` differs (old cookies without `v` = 0 = still valid → nobody was logged out by the deploy). Changing one's password increments the version and re-issues the current cookie (other devices are logged out); «حسابي» has **«تسجيل الخروج من الأجهزة الأخرى»**; admin «تعيين كلمة مرور مؤقتة» also ends the user's sessions and clears a lock. `requireUser` redirects an invalid-but-signed cookie to `/login?expired=1`; the middleware deletes the cookie there (fixes a would-be redirect loop) and the login page shows «انتهت جلستك». Settings → Users → [user]: last login, «مقفل مؤقتاً حتى …» + **«فك القفل»**, **«إنهاء جلساته المفتوحة»**, «سجل نشاطه»; users list shows «مقفل مؤقتاً».
- **Audit log (سجل التدقيق)** — model `AuditLog` (action, model, recordId, **field names only — never values**; passwordHash shown as «كلمة المرور»; userId/userName snapshot; IP from `x-forwarded-for`; note; count for bulk ops). `lib/db.ts` now exports `db` = `baseDb.$extends(...)` **cast to `PrismaClient`** (so every function typed with `PrismaClient`/`Prisma.TransactionClient` keeps working); the `$allOperations` hook calls `auditWrite` (`lib/audit.ts`) after every successful create/update/upsert/delete(+Many). Skipped: `AuditLog`, `Notification`, `ReminderLog`, technical-only updates (`updatedAt`, login counters, `sessionVersion`), and system writes without a logged-in user (seed, reminders) except deletes. The actor is read from the session cookie directly (not via `getCurrentUser`) so a write that also revokes sessions is still attributed. Explicit events via `audit({...})`: LOGIN, LOGIN_FAILED (with reason), LOCKED, LOGOUT, UNLOCK, REVOKE. Page **Settings → سجل التدقيق** `/settings/audit` (admin only, sidebar link): KPIs (matching ops, failed logins 24 h, locks 24 h), filters user / action (incl. «تعديلات البيانات» / «الدخول والأمان») / section / date range (Riyadh days) / text (name, note, IP, record id), 50 per page, Arabic labels for models (`MODEL_LABELS`) and common fields (`lib/audit-fields.ts`), link to the record page where one exists (`recordHref`). Retention: seed deletes rows older than **730 days**. Writes through `baseDb` are not audited (only `audit.ts` uses it).
- **Daily reminders** — `lib/reminders.ts` `runDailyReminders()`: runs **once per Riyadh day at/after 08:00** (AppMeta `reminders-last-run`), triggered by an internal timer: `src/instrumentation.ts` → `instrumentation-node.ts` (Node runtime only) POSTs `/api/cron/reminders` every 10 min (first tick 90 s after start) with header `x-cron-key` = sha256 of `SESSION_SECRET` (`lib/cron-key.ts`, timing-safe check; route excluded from the login middleware). `?force=1` (with the key) re-runs immediately — used for testing. `CRON_DEBUG=1` logs each tick; `DISABLE_CRON=1` turns the timer off. Notifications are **grouped per recipient** (one item → its own title + link; several → summary title + first 3 lines + link to the filtered list). One-time items are de-duplicated in `ReminderLog` (key per item + date + stage; kept 400 days).
  - Transactions (daily): overdue → assignee; due tomorrow → assignee; **team summary of overdue (non-confidential only) → the assignee's direct manager** if they have REQUESTS VIEW. Once per item: assigned > 24 h and not yet accepted with pledge → assignee; ready-for-delivery stage > 3 days without delivery → assignee.
  - Clients (kind `CLIENT`, new enum value): client/company documents, CRs and non-auto-renew contracts **entering the last 30 days** and again **when the date passes** (two stages, each once) → the client's account manager, or CLIENTS MANAGE holders if none; follow-ups due today → follow-up assignee (else creator), daily; quotes SENT expiring within 2 days → creator + account manager, once.
  - HR: employee ID/iqama, passport, work contract and employee documents (30 days + on expiry, once each) → EMPLOYEES MANAGE holders.
  - Assets: warranty ending within 30 days → ADMIN_AFFAIRS MANAGE (once); custody pending acknowledgement > 2 days → the employee (once).
  - The first run in production will send one grouped summary per person for everything already inside the 30-day window (and items expired in the last 7 days).
- Also: `Collapsible` button got `type="button"` + `aria-expanded`; notification bodies keep line breaks; notification kind label CUSTODY → «الأصول والعُهد», HR → «الموارد البشرية».
- Migration `20261129225112_security_audit_reminders` (additive: enum value, 4 User columns with defaults, 2 new tables). No seed step needed.
- Verified locally (Playwright + SQL): «احمد» finds «أحمد», «مؤسسه احمد» finds «مؤسسة أحمد للتجارة», «مصطفي» finds «مصطفى»; 5 wrong passwords lock, correct password refused while locked, admin unlock works; password change keeps device 1 and sends device 2 to «انتهت جلستك» without a redirect loop; audit rows for login/failed/locked/unlock/password change/account creation inside `$transaction`; reminders: correct recipients, confidential excluded from the manager summary, second run sends only the daily items; timer tick confirmed (`{"skipped":"early"}` at 02:00 Riyadh); `/settings/audit` no horizontal scroll at 390 px.

### 2.21 Salary advances «السلف على الراتب» (session 5, owner decisions 2026-11-30)
Owner choices (all recommended): approval **direct manager → HR**; limit **one month's total wage + one open advance**; deduction starts **next month by default, HR can change**; on termination **remaining is deducted from end-of-service dues with a clear warning**.
- Models `SalaryAdvance` (ADV-0001; requestedAmount, amount, installments, installmentAmount, startMonth, skipMonths[], status PENDING_MANAGER → PENDING_HR → ACTIVE → SETTLED / REJECTED / CANCELLED, manager/HR deciders, exceptionNote, rejectReason) and `AdvanceRepayment` (kind PAYROLL / CASH / SETTLEMENT / OPENING, month, payslipId unique per advance). `Payslip.advanceDeduction`. Migration `*_salary_advances` (additive). `lib/advances.ts` (labels, `installmentFor`, `projectedSchedule`, `remainingOf`, `advanceQueueWhere`, `refreshAdvanceStatus`, `defaultStartMonth`, `outstandingFor`); actions in `employees/advance-actions.ts`.
- **Request:** «خدماتي» → «السلف على الراتب» (or HR on behalf from `/employees/advances`). Blocked if an open advance exists or amount > total monthly wage (if a wage is recorded). Goes to the employee's direct manager (login) else straight to EMPLOYEES MANAGE. Nobody decides their own advance except admins. HR (MANAGE) may also decide while it is still with the manager (override).
- **HR approval** sets approved amount, installments (≤ 24), first deduction month (default next month, or the one after if that payroll is already approved; past months/approved months refused), exception reason required when above one month's wage. Installment = amount / n rounded **up** to the halala; the last one is smaller.
- **Payroll:** `generate()` adds `advanceDeduction` per employee (`installmentFor`, skipping postponed months, never more than the remaining; repayments of the same run are excluded so «إعادة الحساب» is idempotent); `totals()` includes it. **Approving a run creates PAYROLL repayments** (`recordAdvanceInstallments`) and settles finished advances; **reverting to draft deletes them** and re-opens advances. Shown on the run page, the printed payslip («قسط سلفة على الراتب») and the payroll Excel («منها أقساط سلف»). The manual «خصم آخر» placeholder no longer suggests advances.
- **HR tools on an active advance** (`/employees/advances/[id]`): postpone/un-postpone a month, reschedule the remaining over n installments, direct repayment (cash/transfer), **settlement from end-of-service dues** (only after termination), cancel if nothing was repaid. Projected schedule + repayment log. **Record an existing advance** (pre-platform) with the amount already repaid (OPENING) — use this once in production for advances that were running before.
- Termination: the profile's termination form shows a red warning with the outstanding amount, the success message repeats it, and the salary tab's end-of-service card shows «يُخصم من المستحقات باقي السلف». Termination is **not blocked** (owner choice).
- List `/employees/advances` (nav sub «السلف على الراتب»): HR KPIs (queue, active + outstanding, this month's installments), tabs queue/active/settled/all, Arabic search by employee. Direct managers without HR permission see only their team's advances. Sidebar «سلف بانتظار قراري» badge + home «تحتاج إجراء» item. Notifications (kind HR) at each step. The old HR-request type `SALARY_ADVANCE` was removed from the HR request form (old records still display).
- Verified locally: over-limit refused; Sara → Khaled → admin approval; draft payroll deducted 1,000 (net 4,000); approve → PAYROLL repayment; revert → removed; cash 3,000 → «مسددة بالكامل»; phone width OK.

### 2.22 Internal announcements «الإعلانات» (session 5, owner decisions 2026-11-30)
Owner choices: publishers = **admin + EMPLOYEES MANAGE**; **optional read-acknowledgement per announcement**; shown as **home strip + bell + page**; plus **attachments** and **automatic congratulations**, and «add everything useful».
- Models `Announcement` (title, body, category GENERAL/CIRCULAR/POLICY/HOLIDAY/EVENT/CONGRATS, urgent, departments[] (empty = everyone), requireAck, pinned, publishAt (scheduling), expiresAt (leaves the home strip), notifiedAt, autoKey unique for automatic ones, archivedAt), `AnnouncementFile` (≤ 3, PDF/images, served by `/api/announcements/file/[id]` with the same visibility check), `AnnouncementRead` (readAt, ackAt, cheeredAt 👏). Enum value `NotificationKind.ANNOUNCEMENT`. Migration `*_announcements`. Logic `lib/announcements.ts`; actions `app/(dashboard)/announcements/actions.ts`; UI `components/announcements/AnnouncementParts.tsx`.
- Visibility: published (publishAt ≤ now), not archived, and (no departments or the user's `Employee.orgDepartment` is targeted). Publishers see everything incl. scheduled/archived. Opening an announcement records the read (`markRead`, not audited).
- `/announcements`: chips all / unread / awaiting my acknowledgement / (publishers) scheduled / archived + categories, Arabic search, cards with unread dot, urgent red edge, ack state, attachments count, publisher stats (read x of audience, acks). `/announcements/new` + edit on the detail page (form: title, category, body with clickable links, departments checkboxes, requireAck, pinned (default on), urgent, publish date-time (Riyadh), hide-from-home date, files). Detail: body, files (view/download/delete), «اطلعت على الإعلان وأقر بما فيه», 👏 (shows names), publisher panel (audience / read / acknowledged, names not acknowledged, **«إرسال تذكير لمن لم يُقرّ»**), archive/unarchive.
- Home strip (`AnnouncementsStrip`, under the banner): up to 4 of pinned-and-not-expired, unread from the last 14 days, or awaiting my acknowledgement; urgent first. Sidebar «الإعلانات» for everyone with an unread badge. Also a group in the global search.
- Publishing/notifications: `publishDue()` notifies the audience once (`notifiedAt` claim) — called right after create/update and on **every 10-minute timer tick** (`/api/cron/reminders` now also returns `published`), so scheduled announcements go out within ~10 minutes of their time.
- **Automatic congratulations** (inside the daily 08:00 run): welcome on the hire date (with a bell notification), work anniversary (no bell), birthday (no bell, **off by default** — birthdays are visible in the directory anyway); settings on the announcements page (AppMeta `announcements-settings`). Category CONGRATS, pinned for 3 days, gender-neutral wording.
- Verified locally: urgent circular with ack + PDF → Sara badge/strip/PDF/ack/👏; finance-only announcement hidden from Sara (list and search); publisher stats + reminder; anniversary auto post; 390 px OK.

### 2.23 Colour survey «استبيان الألوان» → platform-wide colour system (session 5, owner decisions 2026-11-30)
A visual survey artifact was made (private: https://claude.ai/artifact/1YSpqY5CcpWkB77B8Qp5jd), but the owner answered it **in chat** (7 rounds of multiple choice). Decisions and where they live:
- **Base look unchanged** (navy + gold + NGT red). `.btn-primary` (red) stays for «+ new …» CTAs and login.
- **Save/submit = green, reject/delete = red:** new `.btn-success` / `.btn-danger` in `globals.css`. `ActionForm` now renders green by default, red when `submitLabel` starts with حذف/رفض/إلغاء/تأكيد الإلغاء/تأكيد انتهاء/تسجيل رفض/إنهاء/أرشفة/تسجيل لفت النظر/خصم المتبقي, or when the form's `decision` field is set to a reject value (`/^reject/i` — covers approve/reject radios and OK/REJECT selects), or via the new `tone` prop. **Success messages are green** (`role="status"`). Payroll approve/pay buttons green.
- **Module colours** (`lib/module-colors.ts`, client-safe): requests blue, quotes indigo, deliverables teal, clients emerald, contracts green, employees cyan, attendance sky, leaves teal, payroll+advances gold, letters violet, archive slate, assets amber, procurement orange, announcements burgundy, accounts navy, PR rose. Shown in: sidebar (section icon in a coloured tile + coloured dot per sub-page), **coloured bar under every page title** (`components/ui/ModuleBar.tsx` inside `PageHeader`, from the pathname via `moduleOfPath`; gold on general pages), home stat tiles + «أقسام المنصة» tiles, notification icons (`notification-ui.tsx`), global search group dots, HR-request/advance row icons. Home chart: bars = requests blue, line = grey (`--color-chart-1/2`).
- **Cards: white + side stripe in the status colour** (`lib/status-stripe.ts` `stripe(badgeClasses)` derives the hex from the existing badge classes so stripe and badge always match): leave/permission cards, HR requests, advances, quotes, purchases, assets, custody rows; letters use the direction colour.
- **Transactions coloured by stage**, each stage has its own colour **chosen in Settings → القوائم والمراحل** (`Stage.color`, migration `*_stage_colors`; palette `lib/stage-colors.ts`; select + live badge preview in the list editor). One-time seed `stage-colors-v1` gives existing stages meaningful defaults (waiting = amber, «ملاحظات/استكمال» = orange, fees = gold, ready-for-delivery = teal, DONE = emerald, CANCELLED = rose, others slate→sky→blue→indigo→violet→cyan by order). `StageBadge` takes `color`. Transactions table: 4px stage stripe on the first cell; tracking board: stage-coloured card edge + coloured dot on the column title.
- **Overdue** = red frame around the row/card + red badge «متأخرة N أيام» (`components/ui/TxFlags.tsx` `OverdueBadge`), also on the transaction page header. **Confidential** = black «🔒 سرية» badge (`ConfidentialBadge`). **Priority** = navy / gold / burgundy (solid for urgent) in `PRIORITY_STYLES`.
- **Comments** unchanged (internal navy-light, external green). **Status colours and badge shape unchanged** (amber/sky/emerald/red/grey, soft background + ring).
- **Letters:** outgoing burgundy «⬆ صادر», incoming navy «⬇ وارد» (badge + stripe in the list, badge on the letter page); **APPROVED / CANCELLED shown as a tilted «stamp»** (green / red) — `components/ui/LetterBadges.tsx`.
- **VIP clients:** gold frame + 👑 on the client square (`OrgSquare vip`), gold «مميز» chip, «👑 عميل مميز» on the client page. **Nitaqat** official solid colours (`components/ui/NitaqatBadge.tsx`) on company page/list, client page and monthly report.
- **Leave types** each have a colour (`LEAVE_TYPE_STYLES`, `PERMISSION_STYLE` in `lib/leave.ts`). Attendance calendar, employee status, announcement categories, document expiry colours, printouts: unchanged (owner chose the current ones).
- Not yet coloured (candidates if the owner asks): contracts list, deliverables tables, correspondence KPI cards still in the older white-number style.

### 2.4 Employees / HR (الموظفين)
- **Employee profile** (EMP-0001): personal, identity (ID/iqama + expiry, passport + expiry), contact & emergency, job (title, department, direct manager, employment type, hire date, probation end, contract end, work location), salary (basic/housing/transport/other, bank, IBAN validated, GOSI flag), status (ACTIVE/ON_LEAVE/SUSPENDED/TERMINATED), termination (date + reason → **login auto-disabled**), reinstate, leave carryover. Profile header band is a navy gradient.
- Create employee **with a login account + permission matrix in the same form** (admin only); or grant login later from the profile "access" tab.
- Profile tabs: personal · job (reports, status change, termination) · leaves & attendance · performance · salary & **end-of-service benefit (indicative)** · documents · access (admin).
- Directory (cards with avatar initials, position badge, access summary, service duration), HR alerts panel, filters.
- **Leadership positions (الإدارة والمناصب القيادية):** 13 default positions in 3 levels, tree view, assign holder (auto-sets the holder's direct manager to the nearest filled position above; sets child-position holders' manager), add/edit/move/delete positions. Leadership appears first in the "direct manager" dropdown.
- **Org chart** built from `managerId`.
- **Leaves & permissions:** leave types (annual, sick, unpaid, marriage, bereavement, paternity, maternity, hajj, exam, other) and hourly "استئذان"; working-day counting (Sun–Thu) excluding official holidays; overlap & balance checks; approval by direct manager or HR-MANAGE (never self); cancel; on-behalf requests (HR EDIT); tabs: pending for me, all, who's away, balances (carryover editable by MANAGE).
- **Attendance:** self check-in/out (server time), daily board, manual correction (audited: `source=MANUAL`, `editedById`, note), monthly report with commitment %, Excel export, work schedule & grace, official holidays (Founding Day 22 Feb, National Day 23 Sep seeded for 2 years; Eids added manually).
- **Payroll:** monthly run DRAFT → APPROVED → PAID; auto-computed slips (pro-ration on 30-day basis, absence & unpaid-leave deduction, optional lateness deduction, GOSI employee share), manual overtime/bonus/other deduction preserved on recalculation; bank transfer Excel; printable payslip; employees see approved slips in خدماتي. MANAGE only.
- **Performance reviews:** quarterly/half/annual; 7 criteria scored 1–5; auto metrics snapshotted on submit; strengths/improvements/goals; DRAFT → SUBMITTED → ACKNOWLEDGED (employee comment); reopen (MANAGE); printable.

### 2.5 Self-service (خدماتي, `/me`)
Attendance widget · annual leave balance · leave/permission request form · my requests · pending performance review to acknowledge · my reviews · my payslips · my monthly attendance calendar.

### 2.6 Settings (admin only)
- **المستخدمون والصلاحيات:** all accounts with access summary; standalone account creation (not linked to an employee); per-user page: permission matrix, activate/deactivate, set temporary password.
- **بيانات المنشأة** `/settings/company`: legal name (required), VAT number (15 digits 3…3), unified CR number (10 digits), national address, phone, email, bank name, IBAN (mod-97, stored normalized), quote validity days (1–90, default 10), default quote terms. Stored in AppMeta `company-profile`. **Values are entered by the owner in production and are intentionally not in the repo.** The owner has filled them (legal name «شركة إن جي تي سي», VAT no., unified number, Riyadh/Al-Mishael address, phone, email, Al Rajhi IBAN).
- **القوائم والمراحل:** stages (order, kind, active), government entities, services grouped by entity (move between entities, deactivate).

### 2.7 Branding
Name «منصة NGT للاستشارات الإدارية», slogan «نطور شركات الغد», `BRAND.company` «شركة نصار جروب التجارية» (used as fallback seller name if the company profile is empty); logos extracted from the company profile PDF (silver & red); `BRAND.skyline` = skyline photo. The navy/gold identity was chosen by the owner from two reference mockups (login + dashboard) on 2026-11-26; an earlier "السدو الرقمي" maroon/sand concept was implemented then replaced the same day.

---

## 3. Database schema

PostgreSQL 16, Prisma 6 (`prisma-client-js`, `binaryTargets = ["native", "linux-musl-openssl-3.0.x"]`).

### 3.1 Enums
| Enum | Values |
|---|---|
| `Role` | ADMIN, MANAGER*, EMPLOYEE (*legacy; only ADMIN vs non-ADMIN matters now) |
| `Department` | EMPLOYEES, CLIENTS, REQUESTS, ADMIN_AFFAIRS, ACCOUNTS, PR (= platform sections) |
| `PermLevel` | VIEW, EDIT, MANAGE |
| `ClientStatus` | LEAD, ACTIVE, INACTIVE |
| `StageKind` | OPEN, DONE, CANCELLED |
| `DocType` | CR, NATIONAL_ID, BALADY_LICENSE, NATIONAL_ADDRESS, ZAKAT_CERT, VAT_CERT, OTHER_LICENSE, CONTRACT, PASSPORT, WORK_CONTRACT, QUALIFICATION, OTHER |
| `ContractType` | ONE_TIME, MONTHLY, ANNUAL |
| `InteractionType` | CALL, WHATSAPP, MEETING, VISIT, EMAIL, OTHER |
| `EmployeeStatus` | ACTIVE, ON_LEAVE, SUSPENDED, TERMINATED |
| `EmploymentType` | FULL_TIME, PART_TIME, TEMPORARY, TRAINEE |
| `Gender` | MALE, FEMALE |
| `RequestKind` | LEAVE, PERMISSION |
| `LeaveType` | ANNUAL, SICK, UNPAID, MARRIAGE, BEREAVEMENT, PATERNITY, MATERNITY, HAJJ, EXAM, OTHER |
| `RequestStatus` | PENDING, APPROVED, REJECTED, CANCELLED |
| `PositionLevel` | EXECUTIVE, SENIOR, DEPARTMENT |
| `PayrollStatus` | DRAFT, APPROVED, PAID |
| `ReviewStatus` | DRAFT, SUBMITTED, ACKNOWLEDGED |
| `QuoteStatus` | DRAFT, SENT, ACCEPTED, REJECTED, CANCELLED (EXPIRED is derived, not stored) |
| `DeliveryChannel` | HAND, WHATSAPP, EMAIL, COURIER, PLATFORM, OTHER |
| `TxPriority` | NORMAL, HIGH, URGENT |
| `TxEventType` | NOTE, ASSIGN, ACCEPT, EXTENSION, WARNING, DELIVERY |
| `ExtensionStatus` | PENDING, APPROVED, REJECTED |
| `LetterDirection` | OUTGOING, INCOMING |
| `LetterStatus` | DRAFT, IN_REVIEW, REVIEWED, RETURNED, APPROVED, RECEIVED, CANCELLED |
| `AssetStatus` | AVAILABLE, IN_CUSTODY, MAINTENANCE, RETIRED, LOST |
| `CustodyStatus` | PENDING, ACTIVE, RETURNED |
| `PurchaseStatus` | PENDING_MANAGER, PENDING_APPROVAL, APPROVED, RECEIVED, REJECTED, CANCELLED |
| `DocType` (added) | CERTIFICATE, LETTER, PAYMENT_RECEIPT (transaction outputs only) |

### 3.2 Models & relationships (key fields)
- **User**: email (unique), passwordHash (bcrypt 10 rounds), role, department (legacy, now null), active, mustChangePassword → `permissions[]`, `employee?` (1–1 via Employee.userId), managed clients, created/assigned transactions, events, documents uploaded, contracts created, interactions (creator/assignee), leave requests (creator/decider), attendance edits, payroll runs (creator/approver), reviews given, **createdQuotes[]**.
- **Permission**: (userId, section) unique, level. Cascade on user delete.
- **Client** → companies[], documents[], contracts[], interactions[], **quotes[]**, accountManager (User?), archivedAt.
- **Company** → client (required), transactions[], documents[], contracts[], interactions[], **quotes[]**; unique crNumber, unifiedNumber; vatNumber, nationalAddress, city…
- **GovEntity** (unique name) → services[], transactions[]. **ServiceType** (unique [name, govEntityId]; null entity = general service) → transactions[], **quoteItems[]**.
- **Stage** (unique name, order, kind, active) → transactions, events.
- **Transaction** (number autoincrement unique) → company, serviceType?, govEntity?, stage, assignee (User?), createdBy, events[], **quote?** (back-relation of Quote.transactionId); fee/govFees Decimal(12,2), dueDate.
- **TransactionEvent** → transaction (cascade), stage?, user, note.
- **Document** → exactly one of client/company/contract/employee; storageKey unique; expiresAt; uploadedBy.
- **Contract** (number autoincrement) → client, company?, documents[], createdBy; value Decimal, start/end, autoRenew, cancelledAt.
- **Interaction** → client, company?, createdBy, assignee?; followUpAt/followUpDone.
- **Employee** (number autoincrement) → user? (unique), manager? (self relation "Reports") / reports[], position? (1–1 via Position.holderId), documents[], leaveRequests[], attendance[], payslips[], reviews[]; nationalId unique; salary Decimals; leaveCarryover Int.
- **Position** (unique title) → parent?/children (tree "PositionTree"), holder Employee? (holderId unique), level, scope, order.
- **LeaveRequest** (number) → employee, createdBy, decidedBy?; startDate/endDate `@db.Date`, days (working days), start/endTime + minutes for PERMISSION.
- **Holiday**: name, startDate/endDate `@db.Date`.
- **Attendance**: unique (employeeId, date `@db.Date`), checkIn/checkOut timestamps, source SELF/MANUAL, note, editedBy.
- **PayrollRun** (month unique "YYYY-MM") → slips[] (cascade), createdBy, approvedBy.
- **Payslip**: unique (runId, employeeId); all amounts Decimal(12,2); paidDays, absenceDays, lateMinutes; bank snapshot.
- **PerformanceReview**: unique (employeeId, period); scores Json, metrics Json, overall Float; reviewer (User).
- **Quote** (number autoincrement unique) → client (required, RESTRICT), company? (SET NULL), items[] (cascade), createdBy (User), transaction? (`transactionId` unique, SET NULL); title, `issueDate`/`validUntil` `@db.Date`, status, `vatRate` Decimal(5,2) default 15, `subtotal`/`vatAmount`/`total` Decimal(12,2), `govFees` Decimal?, paymentTerms?, notes?, rejectReason?, sentAt?, decidedAt?; indexes on clientId, status.
- **QuoteItem** → quote (cascade), serviceType? (SET NULL); order, description, quantity Decimal(10,2) default 1, unitPrice Decimal(12,2), lineTotal Decimal(12,2).
- **Delivery** (number autoincrement unique, DL-0001) → transaction (cascade), deliveredBy (User "DeliveredBy"), documents[] (implicit m2m `_DeliveryDocuments`); deliveredAt, channel, recipientName, recipientIdNo?, recipientPhone?, items? (lines), note?.
- **Document.transactionId?** (outputs of a transaction, SET NULL) · **Stage.readyForDelivery** Boolean default false.
- **Transaction** + `priority`, `confidential`, `acceptedAt?`, acceptances[], extensionRequests[] · **TransactionEvent** + `type`, `external`, `targetUser?` ("EventTarget") · **User** + `autoAssign`, `assignableServices` (m2m `_AssignableServices` with ServiceType).
- **Supplier** (unique name, contact/tax/bank fields, active) → quotes[], purchases[] · **PurchaseRequest** (number autoincrement) → requestedBy/managerBy?/approvedBy?/receivedBy? (Users), supplier?, items[] (PurchaseItem: description, quantity Int, estUnitPrice?, isAsset, category?), quotes[] (SupplierQuote: supplier, amount, notes, selected), documents[] (Document.purchaseId), assets[] (Asset.purchaseId), events[] (PurchaseEvent); neededBy/receivedAt `@db.Date`, totalActual, invoiceNumber, rejectReason.
- **AssetCategory** (unique name, order, active) · **Asset** (number autoincrement) → category, createdBy, custodies[], documents[] (Document.assetId); purchasePrice Decimal?, purchaseDate/warrantyEnd `@db.Date`, status · **Custody** → asset, employee (Employee), assignedBy, receivedBy?; status, conditionOut/In, note, acknowledgedAt, ackMethod (PLATFORM|PAPER), ackText, returnedAt, returnNote.
- **Letter** → client?, createdBy/reviewedBy?/approvedBy?/assignee? (Users), documents[] (Document.letterId), events[]; direction, year?, seq? (unique per direction+year), status, subject, body?, party, partyRef?, letterDate? / receivedAt? (`@db.Date`), hideLogo, actionDone, verifyToken? (unique). **LetterEvent** (history notes). **LetterTemplate** (unique name, subject?, body, active, order).
- **TxAcceptance** → transaction (cascade), user; jobTitle?, committedDue, documents?, pledgeText.
- **ExtensionRequest** → transaction (cascade), requestedBy, decidedBy?; currentDue?, requestedDue, reason, status, decidedAt?, decisionNote?.
- **AppMeta** (key/value) — config & one-time-migration flags.

### 3.3 AppMeta keys (configuration & one-time migrations)
| Key | Meaning |
|---|---|
| `catalog-v1` | service catalog sync done (seed.ts `syncCatalog`) |
| `permissions-v1` | legacy role/department → Permission rows migration done |
| `holidays-v1` | fixed Gregorian holidays seeded |
| `positions-v1` | default leadership positions seeded |
| `deliveries-v1` | «صدرت / معتمدة» stage flagged `readyForDelivery` (once) |
| `assets-v1` | default asset categories seeded (once) |
| `letters-v1` | default letter templates seeded (once) |
| `tx-acceptance-v1` | existing assigned transactions marked accepted (once, when the mandatory pledge was introduced) |
| `work-schedule` | JSON `{start, end, grace}` |
| `payroll-settings` | JSON `{gosiSaudiRate, gosiNonSaudiRate, gosiCap, deductAbsence, deductLate}` |
| `company-profile` | JSON `{legalName, vatNumber, crNumber, address, phone, email, bankName, iban, quoteValidityDays, quoteTerms}` |

> Pattern: new one-time data changes go into `prisma/seed.ts` guarded by a new AppMeta key; seed runs at every container start and must stay idempotent and **non-destructive**.

### 3.4 Migrations (in order)
`init` → `clients_transactions` → `services_by_entity` → `documents` → `clients_crm` → `client_archive` → `employees_permissions` → `leaves_attendance` → `positions` → `payroll_performance` → `20261126031520_quotes` (enum QuoteStatus, tables Quote & QuoteItem, FKs; additive only) → `20261126162847_deliveries` (enum DeliveryChannel, 3 DocType values, Document.transactionId, Stage.readyForDelivery, tables Delivery & _DeliveryDocuments; additive only) → `*_transaction_actions` (enums TxPriority/TxEventType/ExtensionStatus, Transaction/TransactionEvent/User columns, tables TxAcceptance, ExtensionRequest, _AssignableServices; additive only) → `*_correspondence` (enums LetterDirection/LetterStatus, tables Letter, LetterEvent, LetterTemplate, Document.letterId; additive only) → `*_assets_custody` (enums AssetStatus/CustodyStatus, tables AssetCategory, Asset, Custody, Document.assetId; additive only) → `*_procurement` (enum PurchaseStatus, tables Supplier, PurchaseRequest, PurchaseItem, SupplierQuote, PurchaseEvent, Asset.purchaseId, Document.purchaseId; additive only) → `*_notifications` (enum NotificationKind, table Notification with FKs to User — recipient cascade, actor set-null; additive only) → `*_transactions_jehat` (§2.16; additive only). None drop data (one early migration dropped/re-created a unique index on ServiceType name).

### 3.5 Configuration / environment
- Server `.env` (generated by `install.sh`, chmod 600, never committed): `DOMAIN` (= `platform.ngt.sa`), `POSTGRES_USER`, `POSTGRES_PASSWORD`, `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
- App env (compose): `DATABASE_URL`, `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `UPLOAD_DIR=/app/uploads`; Dockerfile sets `NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 TZ=Asia/Riyadh`.
- Local dev `.env`: `DATABASE_URL`, `SESSION_SECRET` (dev seed creates `admin@company.com` / `admin123` **only when NODE_ENV≠production**). `tsx prisma/seed.ts` does **not** load `.env` by itself → run `set -a && . ./.env && set +a` first.
- Optional: `INSECURE_COOKIES=1` (HTTP testing), `STANDALONE=0` (local `next start`).
- Fonts are fetched from Google Fonts by `next/font` **at build time** (the server build needs outbound HTTPS, already working).

---

## 4. Authentication & permissions

- **Session:** JWT `{userId}` signed HS256 with `SESSION_SECRET`, cookie `session`, 8h. `getCurrentUser()` re-reads the user each request → deactivation is immediate; password change does **not** revoke other existing sessions.
- **Middleware** only checks cookie validity (Edge); real authorization happens server-side in every page and action.
- **Model:** `isAdmin` (role ADMIN) = full access to everything incl. Settings and granting permissions. Otherwise per-section `Permission(level)`:

| Level | Meaning (enforced) |
|---|---|
| none | section hidden; URLs redirect to `/` |
| VIEW | read pages; add/edit UI hidden |
| EDIT | create/update records (clients, companies, contracts, interactions, documents upload, transactions, **quotes incl. send/accept/reject/cancel/convert/duplicate**, employee non-salary data, attendance correction, on-behalf leave requests, performance reviews) |
| MANAGE | EDIT + delete/archive/renew/cancel, **delete draft quotes, reopen rejected/cancelled quotes**, employee **salaries, IBAN, documents, termination, payroll, carryover, positions, schedule/holidays**, reopen reviews |

- Quotes and deliverables live under the **REQUESTS** section (`requireSection("requests", …)`); print pages (quote, delivery receipt) need VIEW; recording a delivery / uploading outputs = EDIT; deleting a delivery record = MANAGE. Company profile = **admin only** (`requireAdmin`).
- Helpers: `requireSection(slug, level)` in every action/page; `can(user, slug, level)` for UI gating.
- **Special rules:** line managers can approve their team's leave and review their team **without** HR permission (`canDecide`, `canReview`); nobody approves/reviews themselves. Employee documents visible to HR-MANAGE or the employee. Payslip visible to HR-MANAGE or the employee after run approval. Granting logins/permissions = admin only. An admin cannot remove their own admin role.
- **Sensitive-data hiding for HR VIEW:** national ID, birth date, address, emergency contact, salary tab, documents tab.
- Passwords: min 10 chars for new/temporary passwords; bcrypt.

---

## 5. UI/UX design system & conventions

- **Language:** formal MSA everywhere in UI (no Egyptian colloquial). Error style: "يرجى …", "يجب …", "لا توجد …", "مسجّل مسبقاً". Arabic number agreement via `daysText` / `countText(n, [one, two, few, many])` (e.g. `["طلب واحد","طلبان","طلبات","طلباً"]`). When "و" precedes a digit, a space is inserted (rendering issue). Avoid emoji in new UI (some old success messages still contain ✅).
- **Direction & locale:** RTL, fonts **IBM Plex Sans Arabic** (`font-sans`) and **Noto Kufi Arabic** (`font-display`; `h1, h2` use it via base layer), Latin digits, Gregorian calendar, `Asia/Riyadh`, SAR via `formatSAR`. Numbers/IDs/phones/IBAN rendered with `dir="ltr"`; time axes run right-to-left (oldest on the right).
- **Palette** (`globals.css @theme`): `navy-50…950` (shell; `#070F24` darkest, `#0B1733` 900), `gold-100…700` (accent/active; `#D4A548` = 500), `brand-*` NGT red/maroon (`#B10302` = 600), `chart-1` `#3559B5` / `chart-2` `#B07A12` (validated with the dataviz palette validator: lightness, chroma, CVD ΔE ≥ 26, contrast ≥ 3:1 on white), `ivory` `#F7F3EE`, `ink` `#1F1A17`. Semantic colors: emerald (ok/approved/done), amber (soon/pending), rose (expired/rejected/overdue), sky (info/open/leave), violet (holiday).
- **Dark shell mechanism (important):** `(dashboard)/layout.tsx` wraps everything in `.app-shell` (screen media only — **print stays white**). Inside it the `--color-neutral-*` CSS variables are **inverted** (light text on navy). They are **restored to light values** inside light containers: `.card`, `.input`, `.btn-secondary`, `[class~="bg-white"]`, `input/select/textarea`, `dialog`. `--heading` (h1 color) and `--link` follow the same logic: white/gold outside cards, navy/maroon inside. `text-brand-700/800` become gold outside cards; `border-brand-600` becomes gold. ⇒ Existing pages built with `.card` + neutral utilities work unchanged; **new content placed directly on the navy background must use light text** (`text-white`, `text-navy-100`) or `.card-dark`. Note `bg-white/80` etc. do **not** match the restore selector.
- **Component classes:** `.input`, `.btn-primary` (red→maroon gradient), `.btn-secondary` (white), `.btn-gold`, `.card` (white, rounded-2xl, shadow), `.card-dark` (navy glass), `.table`, `.link`, `.stat-value` (Kufi, big tabular number), `.text-gold-gradient`.
- **Primitives:** `ActionForm` (useActionState; submits via `startTransition` so fields are **not cleared on validation errors**; resets on success unless `resetOnSuccess={false}`; its submit button is always `.btn-primary`), `Field`/`FieldGrid`, `PageHeader` (breadcrumbs + actions), `Tabs` (URL `?tab=`), `Badge`, `Collapsible`, `SearchBox` (GET `?q=`), `StageBadge`, **`DateField`** (day select + Gregorian month names + typed year → hidden `YYYY-MM-DD`; `withTime`) and `MonthField`. **No native `type="date"/"month"/"datetime-local"` inputs.** `Skyline` = deterministic SVG Riyadh skyline (seeded PRNG so SSR = client), used at the bottom of the sidebar. `MonthlyChart` = server-rendered SVG (bars + line, one y-axis, every-other-month labels, `<title>` hover, `<details>` table view).
- **Images:** `next/image` for logos and the skyline photo (`fill` + `object-cover`), photo path from `BRAND.skyline`.
- **Patterns:** list page → KPIs (optional, `.card-dark`) → search/filters → table in `.card` with `overflow-x-auto` → detail page with header card, actions card, content cards, edit form in `Collapsible`; printable pages: `print:hidden` toolbar + A4 `<article class="bg-white …">` with logo (quotes add the watermark); Excel exports via plain `<a href="/api/export/...">`.
- **Mobile:** responsive grids (`grid-cols-1` + `[&>*]:min-w-0` on dashboard grids to avoid overflow), sidebar drawer; verified **no horizontal scroll at 390px** on home and key pages after the redesign.

---

## 6. Completed vs pending

### Completed
Phases (all on `main`): foundation → clients & transactions → server deployment → password page → branding → services by entity → documents → clients CRM batch 1 & 2 → formal Arabic → HR batch 1 (profiles + permission system) → HR batch 2 (leaves + attendance) → leadership positions + Gregorian date fields → HR batch 3 (payroll + performance) → **[2026-11-26]** navy/gold visual identity + new home dashboard + real skyline photo → custom domain `platform.ngt.sa` + server security updates/reboot → handoff update → **quotes (عروض الأسعار) + company profile (بيانات المنشأة)** → quote watermark → «الرقم الموحد» label on printed quotes → full handoff (`e2368f4`) → **[session 3] deliverables** (`09fad63`, pushed + deployed) → **transaction actions** (`d505353`, pushed) → **الصادر والوارد** (`e0de162`, pushed) → **الأرشيف** (`68a5cf1`, pushed) → **الأصول والعُهد** (`dcced02`, pushed) → **المشتريات والموردين** (`e8cc40d`, pushed) → home redesign + design system (`ae2753a`, `8555a77`, pushed) → **reverted at the owner's request** (see §2.12).

Commits of session 2 (oldest → newest): `4ba521a` السدو الرقمي identity (superseded) · `e3c7b61` navy/gold identity + new home · `76cd1a5` skyline photo · `e55d743` handoff update · `e893d9b` quotes + company profile (+ SearchBox icon fix) · `0b36088` quote watermark · `9c3cbbe` «الرقم الموحد» label · `e2368f4` handoff (all pushed).

### Pending (not started), in the agreed order (from the Jehat analysis artifact, §0)
1. ~~Transaction actions upgrade~~ **done in session 3**; ~~bulk transfer, employee review, notifications, PDF, sharing, rating, external assignment, comment attachments~~ **done in session 4 (§2.15–2.16)**. Still open from Jehat: rich-text comments, a separate printable pledge receipt for the client.
2. **Administrative Affairs (الشؤون الإدارية):** ~~correspondence~~ **done (§2.8)**, ~~archive~~ **done (§2.9)**, ~~assets & custody~~ **done (§2.10)**, ~~procurement & suppliers~~ **done (§2.11)** — module complete. Original plan: starts with correspondence in/out (الصادر والوارد) with templates, NGT letterhead + hide-logo option, **review → approval cycle**, outgoing number, Hijri + Gregorian date, **QR code to a public verification page**; then archive & documents search, assets & custody (الأصول والعُهد), procurement & suppliers.
3. **Public Relations (العلاقات العامة):** events & conferences, partnerships & external bodies, campaigns & media content, customer satisfaction surveys.
4. **Client portal** (big separate phase): client logs in, sees transactions/status/external comments, uploads requested documents, approves quotes, receives outputs. Also: authorized representatives (المفوضون) per client/company, camera capture of documents, appointments calendar with reminders.
5. **Cross-cutting:** ~~global search~~ and ~~notification bell~~ **done in session 4 (§2.15)**; still open: email/WhatsApp notifications, audit log, login hardening.
6. **Accounts (الحسابات) — LAST, by owner decision:** invoices with **native ZATCA Phase-2 issuance**, payment plans (one-time / installments / monthly subscription from contracts), collections & receivables aging, credit/debit notes, expenses (link payroll), financial reports, Excel export.

### Owner decisions already collected (for Accounts)
- VAT-registered (effective 2025-09-01, quarterly filing). Company data entered in بيانات المنشأة.
- Invoices are currently issued from **Daftra**; owner wants **the platform itself** to issue invoices (no Daftra integration). Unknown whether their Daftra plan has an API (irrelevant now).
- **Government fees are outside the invoice.**
- Payment patterns: one-time, installments and monthly subscriptions — all used.
- Quote validity: 10 days (implemented).
- Still to ask: B2B "standard" vs B2C "simplified" invoices (or both); whether historical Daftra invoices need credit notes when switching.

---

## 7. Known bugs & unresolved issues

1. **Success message disappears** when a successful action re-renders the page and the form is replaced (e.g., grant login, approve request, quote status buttons). Functional, UX only.
2. Permission-denied **server actions redirect to `/`** silently instead of showing an error (only reachable if UI gating is bypassed).
3. The "تمت المتابعة" (follow-up done) button is shown to VIEW-only users; the action then redirects home.
4. ~~Password change does not invalidate other sessions~~ **fixed in session 5 (§2.20)**. Deactivating an account already blocks it immediately (checked per request).
5. ~~No login rate limiting / lockout~~ **fixed in session 5 (§2.20)**. The per-IP limit is in memory (resets on restart; fine for one server).
6. Legacy fields `User.department` and role `MANAGER` remain in schema (unused after permissions-v1).
7. Employee profile computes **all** HR alerts then filters (inefficient at scale); annual balances table computes per employee sequentially.
8. Performance transaction metrics only work for employees **with a login** (transactions are assigned to `User`, not `Employee`).
9. Payroll simplifications: sick-leave pay tiers (art. 117) not applied; employer GOSI share not tracked; GOSI rates are configurable defaults (9.75% Saudi / 0% non-Saudi, cap 45,000) — **must be verified**; lateness deduction off by default; 30-day basis.
10. Leave days counted as **working days** (Sun–Thu) — owner has not confirmed vs calendar days. Annual balance per calendar year; carryover manual.
11. Attendance `trackingStart` = earliest attendance record company-wide; **no geofencing / QR / selfie — the owner chose the plain button (2026-11-29)**, so an employee can check in from anywhere the platform opens. Overtime is only what managers approve (no automatic overtime from late checkouts; `overtimeMinMinutes` is stored for a future suggestion feature).
12. Org-chart / positions tree is a long vertical list on large structures.
13. **No automated test suite** (verification uses ad-hoc Playwright scripts kept outside the repo).
14. Lint: 0 errors, 5 warnings (unused eslint-disable directives, unused `_f` / `_active`) — harmless.
15. Prisma warns `package.json#prisma` is deprecated (move to `prisma.config.ts` before Prisma 7).
16. **Legal/compliance (PDPL):** server is in **Germany (Hetzner Nuremberg)** while data includes Saudi national IDs → data-residency concern; owner interested in Google Cloud Dammam (see §10). Not resolved.
17. Security hygiene: SSH key-only. Confirm the initial platform admin password was changed.
18. `prisma migrate dev` fails in non-interactive shells when a change has warnings — use the `migrate diff` workflow in §8.
19. **Repository is public** on GitHub; owner was asked to make it private (Settings → General → Danger Zone → Change visibility). Not confirmed.
20. **Skyline photo:** supplied by the owner from an unknown web source (rights not verified; owner accepted responsibility) and only 750×335 px → slightly soft on large screens. Replace with a licensed high-resolution image when available (`public/brand/riyadh-skyline.webp`, same path).
21. Quote actions: all buttons use the primary (red) style because `ActionForm` has a single button style; reject/cancel are not visually distinguished. No confirmation dialog on cancel/delete.
22. Quote print is a **quotation only** — not a ZATCA tax invoice (no QR/UUID). Do not let users treat it as an invoice.
23. Domain email: Hostinger mail DNS records (not created by the owner) were deleted from `ngt.sa`; the company currently has **no email on its domain**. Owner was advised to change the dnet password and ask dnet who added them. Unresolved.
24. Production contains a quote **QT-0001 «تأسيس شركة»** for a client «شركة NGT للاستشارات الاداريه» created by the owner while testing — the owner may want to cancel/delete it.
25. Deliveries: WhatsApp button only opens a prefilled chat — files are attached manually (no public links). `Tabs` links drop the search/"mine" filters when switching tabs on the deliverables page. No confirmation dialog on «حذف السجل».
26. Session-3 local testing used a second local DB (`admin_dashboard2`) because `prisma migrate reset` is blocked by Prisma's AI-consent guard; that is local-only and irrelevant to production.
27. Transaction actions: notifications bell added in session 4 (§2.15); assignees/managers also find pending items via home «تحتاج إجراء» and list filters. Success messages of accept/extension/assign disappear after the page refreshes (same as item 1). The «توزيع تلقائي» default applies only on the create form and quote conversion (not on CSV/other imports — none exist yet).
28. Correspondence: letter body is plain text (line breaks kept; no bold/tables). No letters tab on the client page yet (letters link to the client only). The verify page is public by design and shows the issuer phone from the company profile.
29. Notifications (session 4): in-app only (no email/WhatsApp/push); no per-user preferences/mute; no real-time push (polling every 60 s + on navigation); no notification for overdue/expiring items (those stay in home «تحتاج إجراء» and the alerts pages); a notification link may lead to a page the recipient cannot open if their permissions changed later (they are redirected home). ~~Search had no Arabic normalisation~~ **fixed in session 5 (§2.20)**; overdue/expiry reminders now exist as daily notifications (§2.20).
30. Session 5: the audit log stores field names only (no before/after values) — enough for «who changed what, when», not for restoring old values. Reminder timing depends on the app container running (it is `unless-stopped`); if the server is down at 08:00 the run happens at the next tick that day. Quotes «expiring» uses `validUntil` within 2 days. Reminders are in-app only (no e-mail/WhatsApp).

---

## 8. Important technical decisions & dependencies

- **Server Actions over REST**; Zod validation in every action; Arabic error messages; Prisma unique errors mapped by `uniqueError`.
- **Timezone:** date-only fields stored as `@db.Date` / UTC midnight of the Riyadh calendar day; times displayed with `timeZone: Asia/Riyadh`; containers run with `TZ=Asia/Riyadh`. **Run local dev with `TZ=Asia/Riyadh`.** Month bucketing for charts uses `dateKey(riyadhToday(d))`.
- **Money:** Decimal(12,2) in DB; quote math done in integer halalas (`lib/quotes.ts`) to avoid float errors; VAT rate stored per document.
- **Company/legal data lives in AppMeta (`company-profile`), not in code** — the repo is public, and values must be editable by the admin.
- **No secrets, server IP, IBAN or personal data in the repo or this document.** The cloud agent's push classifier rejected a push that contained the server IP.
- **Files** stored on disk (`./uploads`, bind mount), type detected by magic bytes, served only through `/api/files/[id]` with permission checks, `nosniff`, `no-store`. Included in daily backups.
- **Docker image** = node:22-alpine **without extra apk packages** (Alpine ships libssl3; Prisma target pinned). Standalone Next output + full node_modules copied (needed for `prisma migrate deploy` and `tsx` seed at start).
- **Idempotent seed** with AppMeta guards instead of data migrations in SQL. **Catalog sync** never deletes (deactivates).
- **Permissions** replaced role/department model (migration `permissions-v1`). **Positions** as a separate tree.
- **Fonts are self-hosted (session 4):** a server `update.sh` failed once with `next/font` «Cannot read properties of null (reading '1')» because Google Fonts returned a bad response during the Docker build. `next/font/google` was replaced by the exact-pinned npm packages **`@fontsource/ibm-plex-sans-arabic@5.3.0`** and **`@fontsource/noto-kufi-arabic@5.3.0`** (arabic + latin subsets, weights 400–700 / 500–800) imported as CSS in `app/layout.tsx`; `globals.css` sets `--font-sans: "IBM Plex Sans Arabic"` and `--font-display: "Noto Kufi Arabic"` directly. The build no longer contacts Google and pages make no external font requests. Same look.
- **Design-system mechanism:** dark shell by CSS-variable inversion (§5) instead of touching every page; charts are hand-written SVG server components (no chart library); fonts via `next/font/google`.
- **Formal Arabic** is a product requirement; keep new text in MSA.
- **ZATCA e-invoicing (for the future Accounts module):** owner chose **native** issuance. Requirements to implement: UBL 2.1 XML, invoice hash chain (PIH), ICV counter, UUID, ECDSA cryptographic stamp, QR (TLV), CSR → compliance CSID → compliance checks → production CSID onboarding using an OTP from the Fatoora portal (owner action); **clearance API** for B2B standard invoices, **reporting API** (≤24h) for B2C simplified. Develop/test against the ZATCA developer-portal sandbox first. Private key/certificate must live only on the server (never in git/chat). The cloud dev environment may need its network allowlist extended to reach ZATCA sandbox hosts. Wave 25 threshold SAR 187,500 (2022–2025 revenue), integration deadline 2027-02-01. References: ZATCA *E-invoicing Detailed Technical Guideline*, *Developer Portal Manual*, *Fatoora Portal User Manual*.
- **Dependencies:** next 15.5.29, react/react-dom 19.1.0, @prisma/client + prisma ^6.19.3, zod ^4, jose ^6, bcryptjs ^3, exceljs ^4.4.0, lucide-react, server-only; dev: tailwindcss ^4 + @tailwindcss/postcss, typescript ^5, eslint 9 + eslint-config-next, tsx.
- **Creating a migration non-interactively** (used for `quotes`):
  ```bash
  su postgres -c "psql -c 'DROP DATABASE IF EXISTS shadow_tmp' -c 'CREATE DATABASE shadow_tmp OWNER <user>'"
  M=prisma/migrations/$(date -u +%Y%m%d%H%M%S)_name && mkdir -p $M
  npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma \
    --shadow-database-url "postgresql://USER:PASS@localhost:5432/shadow_tmp" --script > $M/migration.sql
  npx prisma migrate deploy && npx prisma generate
  ```
  Always inspect the SQL for `DROP` statements and **never commit an empty migration**.
- **Local dev quick start:** Postgres 16 running (`pg_ctlcluster 16 main start` in the cloud container — it stops when the container sleeps), `.env` with `DATABASE_URL` + `SESSION_SECRET`, then `npm ci && npx prisma migrate deploy && (set -a; . ./.env; set +a; npm run db:seed) && TZ=Asia/Riyadh npm run dev` (or `STANDALONE=0 npx next build && TZ=Asia/Riyadh npx next start`). When restarting `next start`, kill `next-server` (not just `next start`) or an old server keeps serving stale chunks.
- **Verification habit:** `npx tsc --noEmit`, `npx eslint src`, `next build`, then Playwright screenshots (desktop 1440 + mobile 390, check `scrollWidth`) and PDF render for print pages.

---

## 9. Exact current status (2026-11-30, session 5)

- **Session 5 day 2, later:** colour-survey implementation (§2.23) + migration `*_stage_colors` + seed `stage-colors-v1` — committed after `85e0a37`; push needs the owner's approval.
- **Session 5 day 2 (2026-11-30):** commits `ddbe2ea` salary advances, `b1cadda` announcements, `85e0a37` KPI/style alignment — pushed and deployed (server 6.5 GB used / 66 GB free); migrations `*_salary_advances` and `*_announcements` apply automatically on `update.sh`. After deploy, tell the owner to: record any running advances via «تسجيل سلفة قائمة», review the auto-congrats settings on «الإعلانات», and that HR must press «إعادة الحساب» on a draft payroll after approving an advance.
- **Session 5 day 1:** `7cb7f9b` (§2.20) and `a405f7d` (update.sh prunes all build cache) — pushed and deployed (server after cleanup: 11 GB used / 62 GB free).
- **Session 5:** one commit on top of `23558f3` with the whole §2.20 batch + this handoff update. **Push requires the owner's approval** («موافق، ارفع التعديلات الجديدة على GitHub»); check `git status`/`git log origin/main..` to see whether it was pushed. After the push the owner runs `update.sh` as usual — the migration `security_audit_reminders` applies automatically; no new env variables. Then (owner): open Settings → سجل التدقيق to see it working; reminders start the next morning at 08:00.
- Session 5 cloud container: repo attached with push access (`add_repo` succeeded this time), local DB `admin_dashboard` (user `ngt`/`ngt`), `.env` with dev `SESSION_SECRET`, test users `admin@company.com`/`admin123`, `khaled@test.local`/`test-pass-123` (REQUESTS MANAGE), `sara@test.local` (password changed during tests to `new-pass-12345`, reports to Khaled), `fahad@test.local`; fictional client «مؤسسة أحمد للتجارة». Test scripts were in the scratchpad (not in the repo).

### Session 4 status (kept for history)

- **Session 4 — everything committed is pushed:** `main` = `origin/main` (this handoff update is the last commit). Commit trail (oldest → newest): `cb57bc3` search + bell · `ccd5914` transactions «زي جهات» · `476b27f` + `83f141f` comment colours («بطاقات الهوية») + delete comment · `9814108` attendance module · `3768f10` + `af03cf4` one-click attendance buttons (green/red/إذن مؤقت/طلب إجازة) · `357fd4a` link admin account to an employee file · `b0e6ccb` employees/HR upgrade · `c1252c8` + `06cebed` clients/companies identity + square tiles · `058035e` employees square tiles · `12291d2` self-hosted fonts. `tsc` clean, eslint 0 errors (7 old warnings), `next build` OK.
- **Production:** the owner ran `update.sh` after the pushes up to `058035e` (the first attempt failed with the Google-Fonts error, the retry succeeded — site stayed up on the old version meanwhile). After `12291d2` the owner was told to run `update.sh` again; if the site still shows the old fonts behaviour it simply was not updated yet. Migrations applied automatically on update: `notifications`, `transactions_jehat`, `attendance_module`, `hr_upgrade`, `client_logos`; seed step `attendance-perms-v1`.
- **Owner to-do after deploy:** link his «مدير النظام» account to an employee file from «لوحة اليوم» (so the attendance buttons appear), upload employee photos and client/company logos, add the coming Ramadan period in attendance settings, enter attendance-device codes if a fingerprint device is used.
- **Context note:** session 4 ended at ~82 % of the conversation window; start session 5 in a new conversation with the same prompt («كمّل تطوير منصة NGT. اقرا PROJECT_HANDOFF.md…»).
- Owner tip: `ssh root@platform.ngt.sa` works (the A record points to the server), so the owner does not need the IP.
- **Code at end of session 3:** `main` = `origin/main` = **`8e90e1e`** + the handoff update `368eb11`. `tsc` clean, eslint 0 errors / 5 old warnings, `next build` OK (same after session 4).
- **Production:** `https://platform.ngt.sa` runs the latest push (the owner ran `update.sh` after every push in session 3; all migrations applied automatically: `deliveries`, `transaction_actions`, `correspondence`, `assets_custody`, `procurement`; seed steps `deliveries-v1`, `tx-acceptance-v1`, `letters-v1`, `assets-v1`).
- **Session 3 commit trail (oldest → newest, all pushed):** `09fad63` deliverables · `d505353` transaction actions · `e0de162` correspondence + QR · `68a5cf1` archive · `dcced02` assets & custody · `e8cc40d` procurement & suppliers · `ae2753a` + `8555a77` home redesign + design system (**rejected**) · `593a90c` revert of both · `e385a80` Saudi-landmarks image on login/home · `8e90e1e` update.sh auto-prunes Docker build cache.
- **Server:** Hetzner Cloud **CPX22** (2 vCPU / 4 GB), Ubuntu 24.04.5, **disk 75 GB — 11 GB used (15%) after pruning 53 GB of Docker build cache on 2026-11-26** (§2.14). Uploads 4.3 MB, backups 56 MB, DB volume ~68 MB. ufw 22/80/443, SSH key-only, 2 GB swap, daily backup cron 03:00 → `/root/backups` (**same server — off-site copy still missing**). Containers `app`, `db`, `caddy` (`unless-stopped`). IPv4 = what `platform.ngt.sa` resolves to (not stored here). Do **not** run `do-release-upgrade`, `docker system prune --volumes` or `docker volume prune`.
- **Domain / DNS:** `ngt.sa` at **dnet** (SaudiNIC), expires **2027-06-10**, NS `pns01.t2.sa` / `pns02.t2.sa`. Only record: `A platform.ngt.sa → <server IPv4>`. No MX (no domain email).
- **Data:** production holds only what the owner entered. All development tests use a local DB with fictional data.
- **Owner update procedure** (after each approved push):
  ```bash
  ssh -o ServerAliveInterval=60 root@<SERVER_IP>
  cd ~/admin-dashboard && bash scripts/update.sh
  ```
  (If already on the server — prompt `root@admin-dashboard` — run only the second line.) From the next update on, `update.sh` also prints «💾 مساحة القرص …» (bash runs the old copy of the script during the update that pulls a new version).
- **Cloud dev container of session 4 (ephemeral):** clone `/home/user/admin-dashboard` (cloned read-only over HTTPS; `add_repo` with push access was refused by the auto-mode classifier — the owner has to approve it), local DB `admin_dashboard` (user `ngt`), dev admin `admin@company.com` / `admin123`, `khaled@test.local` / `sara@test.local` / `test-pass-123` (Sara reports to Khaled), fictional client «مؤسسة النور للتجارة».
- **Cloud dev container used in session 3 (ephemeral, may be gone):** working clone `/home/user/admin-dashboard` (repo attached with push access — the first `add_repo` push request was refused by the permission classifier, the second, after the owner's approval, succeeded); local Postgres DB `admin_dashboard2` (user `ngt`, fictional data); test logins `admin@company.com` / `admin123` (dev seed), `khaled@test.local`, `sara@test.local`, `fahad@test.local` / `test-pass-123` (Khaled = Sara's manager; used for permission E2E tests). `prisma migrate reset` is blocked by Prisma's AI-consent guard — create a fresh database instead.

---

## 10. Recommended next steps (ask the owner which first)

1. **Off-site backups — highest risk today.** Backups live on the same server. Agreed direction (§11): an office **NAS** (e.g. Synology DS224+/DS223j, 2 × 4 TB NAS drives in RAID 1, small UPS) that **pulls** the nightly backup from the server over SSH with a restricted, read-only backup user (NAS never exposed to the internet), encrypted volume, retention 30 daily + 12 monthly, monthly restore test. **Waiting for the owner to buy the device and send the model**; then write step-by-step setup (with screenshots) + server-side user/key script.
2. **HR ideas — owner said «ابدأ بالترتيب» (session 5):** ~~salary advances~~ (§2.21) · ~~announcements~~ (§2.22) · **next: disciplinary register** (لائحة الجزاءات: violations table per the MHRSD model regulation, escalation on repeat within the period, employee notified + written reply before the penalty, deduction into payroll within the legal cap, printable decision — confirm the company's approved regulation first) · **goals/KPIs** linked to the existing performance reviews (auto-measured where the platform has numbers) · training & certificates (with expiry reminders) · employee drawn e-signature on in-platform acknowledgements (not a legal substitute) · Mudad/WPS salary file export (needs a sample file from the owner; direct Qiwa/Mudad/GOSI APIs need official partner access).
2b. ~~Global search + notifications bell~~ **done in session 4 (§2.15)**; ~~Arabic-normalised search, daily reminders~~ **done in session 5 (§2.20)**. Possible follow-ups: email/WhatsApp copies of notifications, per-user notification preferences, before/after values in the audit log for key fields.
3. **Public Relations (العلاقات العامة):** events & conferences, partnerships & external bodies, campaigns & media calendar, customer-satisfaction surveys (possibly a public survey link per client). Owner parked it once — confirm before starting.
4. **Client portal** (largest feature from the Jehat analysis): client login, transaction tracking with external comments, document uploads, quote approval, receiving outputs; lighter first step = public «تابع معاملتك» page (TR number + last 4 phone digits).
5. **Accessibility fixes from the web-design-guidelines review** (independent of styling, small): login inputs `outline-none` without focus replacement (`login/page.tsx`), skip link to `<main>`, sidebar `aria-expanded`/`aria-current`, SearchBox label, `transition` → explicit properties, `themeColor`/`color-scheme` metadata, "..." → "…", lock icon label. (They were implemented inside the rejected shell commit, which was dropped — re-apply without changing the look.)
6. **Hosting in Saudi Arabia (PDPL):** Google Cloud Dammam (`me-central2`, via **CNTXT**) or STC Cloud — same Docker Compose on a VM + `pg_dump`/restore + uploads copy + repoint the DNS A record at dnet. When moving, also move uploads to that provider's object storage (`lib/storage.ts` is the only place to change). Not needed for capacity (§2.14).
7. **Cross-cutting:** ~~audit log, login rate limiting, session revocation~~ **done in session 5**; still open: Playwright E2E tests in the repo, `prisma.config.ts`, drop legacy `User.department`/`MANAGER`, toasts for success messages (known issue 1), printable pledge receipt, bulk transfer of an employee's transactions.
8. **Accounts (last, by owner decision):** invoices from quotes/transactions/contracts, payment plans, collections & aging, credit/debit notes, expenses (payroll, purchases), reports; then **native ZATCA Phase-2** (engine → sandbox compliance → owner onboarding with Fatoora OTP → go-live).
9. **Google services** (owner request, unspecified): Google Workspace email on `ngt.sa` (MX/SPF/DKIM at dnet), optional "Sign in with Google".
10. **Owner housekeeping:** make the repo private; licensed versions of the landmarks image; change the dnet password; decide leave-day counting, geofencing, GOSI rates; monthly `apt update && apt upgrade -y` (+ reboot when asked).

---

## 11. Working with the owner — preferences & decisions learned (session 3)

- **Language & format:** the owner writes Egyptian Arabic (sometimes English prompts copied from elsewhere); reply in simple Egyptian Arabic, one copy-paste command per code block, tell them exactly what to run on the server after each push. UI copy stays formal MSA.
- **Push protocol:** commit locally, then wait for «موافق، ارفع التعديلات الجديدة على GitHub» (the owner also accepts a short «ارفع»). A stop-hook keeps reminding about unpushed commits — do not push without the owner's approval; say so briefly instead.
- **Decide with the owner:** for each new module ask 3–4 multiple-choice questions (with a recommended default) before building; the owner usually picks the recommended option. Record the answers in §2.
- **Design:** the owner **rejected** a muted Linear-style dark redesign (home + shell) and preferred the original navy/gold look with colourful tiles and a hero image. **Show 2–3 visual mockups first and touch code only after the owner chooses.** The owner liked the creative proposal artifact «الملف والختم» as ideas, but nothing from it is implemented.
- **Artifacts in the owner's account (private):** Jehat analysis https://claude.ai/artifact/5hxxKfeh22KNajVxmY1TwE (agreed feature roadmap) · creative design proposal «الملف والختم» https://claude.ai/artifact/Tv3Gr5Jyf2EVpRVFC6qm31 · earlier identity mockup «تصور هوية منصة NGT» https://claude.ai/artifact/2yXs54ZEtPBHxKqWRjUXES.
- **Images supplied by the owner** (skyline photo, landmarks illustration): rights unknown; owner accepted responsibility; recommend licensed versions.
- **Skills:** see §0 (find-skills, web-design-guidelines installed per owner request in the container only; ask before installing more).
- **Storage question (2026-11-29):** owner asked whether the platform needs cloud storage for large data. Answer given: data is tiny; disk was full of Docker build cache (fixed); real priorities are off-site backups and, later, hosting inside KSA. The owner then asked about a local device «جهاز هاردات» at the office → recommended a NAS as **backup destination only** (not as the primary server: outages, exposure, maintenance). Waiting for the owner's purchase/model.

---

*Conventions to keep:* formal Arabic UI · Gregorian `DateField` only · `requireSection(...)` in every action · new config/one-time data via AppMeta-guarded seed steps or AppMeta settings pages · never delete user data in migrations/seeds · light content inside `.card`, light text directly on the navy shell · no secrets/IPs/personal data in the repo · commit messages in Arabic with the session attribution trailer · each push needs the owner's explicit approval · after each push tell the owner exactly what to run on the server (in Egyptian Arabic, one command per block).
