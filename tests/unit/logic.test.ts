// اختبارات وحدة لمنطق الحساب الصرف (بلا قاعدة بيانات): الأرقام، الأرصدة، الأقساط، التقارير، المستهدفات، التقويم
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseTxRef, txNumber } from "../../src/lib/format";
import { bundleSaving, monthlyMoves, onTimePct, priceAdvice, splitPrice, stepActuals, suggestSla } from "../../src/lib/service-insights";
import { extraNotes, missingChecks, notesRate, parseChecklist as parseSvcChecklist, readChecks, toggleCheck } from "../../src/lib/service-checklist";
import { allocate, buildPlan, planStatus } from "../../src/lib/installments";
import { agingKey, balanceOf, invoiceNumber, kindSign, validVat } from "../../src/lib/invoices";
import { configQuery, parseConfig, sourceOf } from "../../src/lib/report-builder";
import { monthElapsed, targetState } from "../../src/lib/unit-targets";
import { newCalendarToken, toIcs, validCalendarToken } from "../../src/lib/staff-calendar";
import { directKey } from "../../src/lib/chat";
import { validPortalToken, newPortalToken } from "../../src/lib/portal";
import { dayKeyOf, firstOpenDay, isLocked } from "../../src/lib/period-lock";
import { DEFAULT_REFERRAL_POLICY, parseReferralPolicy, rewardFor } from "../../src/lib/referrals";
import { fundBalances, pettyNumber } from "../../src/lib/petty";
import { agingBucket, billBalance, billNumber, billState } from "../../src/lib/bills";
import { allocateShared, budgetUse, monthsIn } from "../../src/lib/cost-alloc";
import { avgScores, distribution, dueStage, peerSummary, selfGap } from "../../src/lib/perf360";
import { avgDaysToHire, funnel, interviewSummary, normalizeMobile } from "../../src/lib/recruitment";
import { extensionError, maxProbationEnd, probationOpen, taskState } from "../../src/lib/onboarding";
import { coverage, expandDates, leaveDaySet, leaveShortfall, shiftError, weekStart } from "../../src/lib/shifts";
import { splitClientUploads, uploadTypeFor } from "../../src/lib/license-wallet";
import { formatLike, splitNumber } from "../../src/lib/countup";
import { bucketOf, checklistFromText, groupItems, nextDue, parseChecklist, taskNumber } from "../../src/lib/tasks";
import { accuracyPct, addMonthKey, contractPeriodIn, dealMonth, parseSettings, recencyAverage, renewalMonths, renewalRateFrom, scenarios, seasonFactor, targetGap } from "../../src/lib/forecast";
import { costPerKm, docState, fuelEconomy, normalizePlate, serviceDue, tripError } from "../../src/lib/fleet";
import { annualCost, monthlyCost, nextExpiry, orgState, reminderStage, seatsState } from "../../src/lib/org-items";
import { bookingError, isLow, issuePlan, overlaps, slotBox, suggestQty, utilization, weeklyDays } from "../../src/lib/office";
import { nextReviewDate, reviewDue, riskLevel, riskMatrix, riskScore, riskTrend, validScale } from "../../src/lib/risks";

const D = (s: string) => new Date(`${s}T00:00:00Z`);

describe("رقم المعاملة", () => {
  test("النمط NGT والرقم القديم", () => {
    assert.equal(txNumber(2026 * 100000 + 1), "NGT2026-00001");
    assert.equal(txNumber(42), "TR-0042");
  });
  test("قراءة الرقم المكتوب بأشكاله", () => {
    assert.deepEqual(parseTxRef("NGT2026-00049"), { number: 202600049 });
    assert.deepEqual(parseTxRef("٢٠٢٦-٤٩"), { number: 202600049 });
    assert.deepEqual(parseTxRef("TR-0042"), { legacy: 42 });
    assert.deepEqual(parseTxRef("49"), { seq: 49 });
    assert.equal(parseTxRef("abc"), null);
    assert.equal(parseTxRef("2026-0"), null);
  });
});

describe("الفواتير", () => {
  test("المتبقي = الإجمالي + المدين − المدفوع − الدائن", () => {
    assert.equal(balanceOf({ total: 1150, paid: 150, credited: 100, debited: 50 }), 950);
    assert.equal(balanceOf({ total: 1000, paid: 1000, credited: 0 }), 0);
  });
  test("ترقيم المستندات وأثر الإشعار الدائن", () => {
    assert.equal(invoiceNumber("INVOICE", 7), "INV-0007");
    assert.equal(invoiceNumber("CREDIT_NOTE", 12), "CN-0012");
    assert.equal(invoiceNumber("INVOICE", null), "مسودة");
    assert.equal(kindSign("CREDIT_NOTE"), -1);
    assert.equal(kindSign("DEBIT_NOTE"), 1);
  });
  test("الرقم الضريبي 15 رقماً يبدأ وينتهي بـ 3", () => {
    assert.ok(validVat("300000000000003"));
    assert.ok(!validVat("30000000000000"));
    assert.ok(!validVat("100000000000003"));
  });
  test("أعمار الذمم", () => {
    const today = D("2026-12-17");
    assert.notEqual(agingKey(D("2026-12-20"), today), agingKey(D("2026-08-01"), today));
  });
});

describe("خطط الأقساط", () => {
  test("الأقساط تساوي الصافي بالهللة والفرق على الأخير", () => {
    const p = buildPlan(1000, 3, D("2026-01-31"), "month");
    assert.deepEqual(p.map((x) => x.amount), [333.33, 333.33, 333.34]);
    assert.equal(p[1].dueOn.toISOString().slice(0, 10), "2026-02-28"); // تثبيت آخر الشهر
  });
  test("الدفعة الأولى هي القسط الأول", () => {
    const p = buildPlan(1000, 3, D("2026-01-01"), "month", 400);
    assert.deepEqual(p.map((x) => x.amount), [400, 300, 300]);
  });
  test("توزيع المدفوع والمتأخر", () => {
    const insts = buildPlan(900, 3, D("2026-10-01"), "month").map((x, i) => ({ ...x, id: String(i) }));
    const rows = allocate(insts, 400, D("2026-11-15"));
    assert.deepEqual(rows.map((r) => r.state), ["PAID", "OVERDUE", "UPCOMING"]);
    const st = planStatus(rows);
    assert.equal(st.overdue, 200);
    assert.equal(st.next?.seq, 3);
  });
});

describe("منشئ التقارير", () => {
  const tx = sourceOf("transactions")!;
  test("يرفض الأعمدة والقيم غير المعروفة", () => {
    const c = parseConfig({ c: "number,evil,title", from: "2026-13-99x", st: "HACK", u: "x' OR 1=1", g: "title", un: "abc" }, tx);
    assert.deepEqual(c.c, ["number", "title"]);
    assert.equal(c.from, "");
    assert.equal(c.st, "");
    assert.equal(c.u, "");
    assert.equal(c.g, ""); // العنوان ليس عمود تجميع
    assert.equal(c.un, "abc");
  });
  test("الأعمدة الافتراضية والتحويل إلى رابط والعكس", () => {
    const c = parseConfig({ src: "transactions", g: "assignee", st: "DONE" }, tx);
    assert.deepEqual(c.c, tx.defaultCols);
    const back = parseConfig(Object.fromEntries(new URLSearchParams(configQuery(c))), tx);
    assert.deepEqual(back, c);
  });
  test("مصادر التقارير لا تحوي رواتب أو هويات", () => {
    for (const key of ["transactions", "invoices", "payments", "clients", "interactions"]) {
      const cols = sourceOf(key)!.cols.map((x) => x.key).join(",");
      assert.doesNotMatch(cols, /salary|nationalId|phone|iban|basic|gross/i, key);
    }
  });
});

describe("مستهدفات الإدارات", () => {
  test("نسبة ما مضى من الشهر", () => {
    assert.equal(monthElapsed("2026-11", new Date("2026-12-17T10:00:00Z")), 1);
    assert.equal(monthElapsed("2027-01", new Date("2026-12-17T10:00:00Z")), 0);
    const half = monthElapsed("2026-12", new Date("2026-12-15T10:00:00Z"));
    assert.ok(half > 0.45 && half < 0.55, String(half));
  });
  test("الحالة حسب الوتيرة", () => {
    assert.equal(targetState(10, 10, 0.5), "done");
    assert.equal(targetState(5, 10, 0.5), "track");
    assert.equal(targetState(2, 10, 0.5), "behind");
    assert.equal(targetState(2, null, 0.5), "none");
  });
});

describe("الرموز والروابط السرية", () => {
  test("رمز البوابة 32 حرفاً سداسياً وعشوائي", () => {
    const a = newPortalToken(), b = newPortalToken();
    assert.ok(validPortalToken(a));
    assert.notEqual(a, b);
    assert.ok(!validPortalToken("../../etc/passwd"));
    assert.ok(!validPortalToken(a.toUpperCase()));
  });
  test("رمز التقويم 32 حرفاً base64url", () => {
    const t = newCalendarToken();
    assert.ok(validCalendarToken(t));
    assert.ok(!validCalendarToken(t + "x"));
  });
  test("مفتاح المحادثة المباشرة لا يعتمد على الترتيب", () => {
    assert.equal(directKey("b", "a"), directKey("a", "b"));
  });
});

describe("ملف التقويم iCal", () => {
  test("أسطر CRLF لا تتجاوز 75 بايت ونص عام", () => {
    const ics = toIcs([
      { uid: "fu-1", title: "متابعة عميل — ".repeat(8), start: new Date("2026-12-20T07:00:00Z"), allDay: false, path: "/clients/communications" },
      { uid: "hd-1", title: "عطلة رسمية", start: D("2026-12-25"), allDay: true, path: "/" },
    ], "https://example.com", "تقويمي");
    assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
    assert.ok(!/[^\r]\n/.test(ics), "لا LF منفرد");
    for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, line);
    assert.match(ics, /DTSTART;VALUE=DATE:20261225/);
  });
});

// ===== دفعات المعاملات =====
import { batchItemTitle, batchPercent, isBatchPath, parseBatchLines } from "../../src/lib/tx-batch";
test("دفعات المعاملات: الأسطر والعناوين والتقدّم ومسار الرجوع", () => {
  assert.deepEqual(parseBatchLines(" فرع الرياض \n\nفرع  جدة\nفرع الرياض\r\n"), ["فرع الرياض", "فرع جدة"]);
  assert.equal(batchItemTitle("تجديد إقامة ", " عامل أ"), "تجديد إقامة — عامل أ");
  assert.equal(batchPercent({ total: 10, done: 3, open: 5, canceled: 2, overdue: 0 }), 38);
  assert.equal(batchPercent({ total: 2, done: 0, open: 0, canceled: 2, overdue: 0 }), 0);
  assert.ok(isBatchPath("/requests/batches/cmabc1234567890xyz"));
  assert.ok(!isBatchPath("https://evil.example/requests/batches/abc"));
  assert.ok(!isBatchPath("/requests/batches/abc?x=1"));
});

// ===== مكتبة الإجراءات =====
import { safeOfficialUrl } from "../../src/lib/gov-library";
test("مكتبة الإجراءات: رابط الجهة https فقط", () => {
  assert.equal(safeOfficialUrl("https://www.example.gov.sa/services/1"), "https://www.example.gov.sa/services/1");
  assert.equal(safeOfficialUrl("  "), null);
  assert.equal(safeOfficialUrl("http://example.gov.sa"), null);
  assert.equal(safeOfficialUrl("javascript:alert(1)"), null);
  assert.equal(safeOfficialUrl("not a url"), null);
});

import { metDue, monthRange, parseSlaPolicy, scaleDays, scaledSteps, tierDueDays } from "../../src/lib/client-sla";

describe("client SLA tiers", () => {
  test("due days by tier percent, at least one day", () => {
    assert.equal(tierDueDays(10, 70), 7);
    assert.equal(tierDueDays(10, 85), 9);
    assert.equal(tierDueDays(1, 30), 1);
  });
  test("escalation thresholds scale and stay increasing", () => {
    assert.equal(scaleDays(4, 50), 2);
    assert.equal(scaleDays(1, 50), 1);
    assert.deepEqual(scaledSteps([1, 3, 7], 50), [1, 2, 4]);
    assert.deepEqual(scaledSteps([1, 3, 7], 25), [1, 2, 3]);
    assert.deepEqual(scaledSteps([1, 3, 7], 100), [1, 3, 7]);
  });
  test("policy parsing clamps and falls back to defaults", () => {
    const p = parseSlaPolicy(JSON.stringify({ GOLD: { duePct: 5, escalatePct: "x", target: 99 } }));
    assert.deepEqual(p.GOLD, { duePct: 30, escalatePct: 50, target: 99 });
    assert.equal(p.STANDARD.duePct, 100);
    assert.equal(parseSlaPolicy("not json").SILVER.duePct, 85);
  });
  test("on-time compares Riyadh days", () => {
    const due = new Date("2026-12-10T00:00:00Z"); // يوم 10 ديسمبر
    assert.equal(metDue(due, new Date("2026-12-10T20:30:00Z")), true); // 11:30 مساءً بالرياض
    assert.equal(metDue(due, new Date("2026-12-10T21:30:00Z")), false); // بعد منتصف الليل بالرياض
  });
  test("month range uses Riyadh midnight and rejects bad input", () => {
    const r = monthRange("2026-12")!;
    assert.equal(r.from.toISOString(), "2026-11-30T21:00:00.000Z");
    assert.equal(r.to.toISOString(), "2026-12-31T21:00:00.000Z");
    assert.equal(monthRange("2026-13"), null);
    assert.equal(monthRange(undefined), null);
  });
});

import { contractHash, quoteHash, shortHash, validSignatureImage } from "../../src/lib/portal-sign";

describe("portal signatures", () => {
  const png = (bytes: number) => {
    const b = Buffer.alloc(bytes, 7);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
    return "data:image/png;base64," + b.toString("base64");
  };
  test("accepts a real-sized PNG data URL only", () => {
    assert.ok(validSignatureImage(png(2000)));
    assert.equal(validSignatureImage(png(100)), null); // صغيرة جداً = فارغة
    assert.equal(validSignatureImage(png(200_000)), null); // أكبر من الحد
    assert.equal(validSignatureImage("data:image/svg+xml;base64,PHN2Zz4="), null);
    assert.equal(validSignatureImage("data:image/png;base64," + Buffer.alloc(2000, 1).toString("base64")), null); // ليست PNG
    assert.equal(validSignatureImage("javascript:alert(1)"), null);
    assert.equal(validSignatureImage(42), null);
  });
  test("document fingerprint changes when the text or amounts change", () => {
    const q = { number: 1, title: "عرض", validUntil: new Date("2026-12-31"), subtotal: 100, vatAmount: 15, total: 115, govFees: null, paymentTerms: null, notes: null, items: [{ description: "خدمة", quantity: 1, unitPrice: 100 }] };
    assert.equal(quoteHash(q), quoteHash({ ...q }));
    assert.notEqual(quoteHash(q), quoteHash({ ...q, total: 116 }));
    assert.notEqual(quoteHash(q), quoteHash({ ...q, items: [{ description: "خدمة أخرى", quantity: 1, unitPrice: 100 }] }));
    const c = { number: 1, title: "عقد", value: 1000, startDate: new Date("2026-01-01"), endDate: null, terms: null, content: { clauses: [{ title: "أ", body: "ب" }] }, vars: null };
    assert.notEqual(contractHash(c), contractHash({ ...c, content: { clauses: [{ title: "أ", body: "ج" }] } }));
    assert.equal(shortHash(contractHash(c)).length, 12);
  });
});

describe("برنامج الإحالة", () => {
  test("السياسة: القيم الافتراضية والتقييد", () => {
    assert.deepEqual(parseReferralPolicy(null), DEFAULT_REFERRAL_POLICY);
    assert.deepEqual(parseReferralPolicy("not json"), DEFAULT_REFERRAL_POLICY);
    const p = parseReferralPolicy(JSON.stringify({ kind: "PERCENT", value: 90, minPaid: -5, enabled: false }));
    assert.equal(p.value, 50);
    assert.equal(p.minPaid, 0);
    assert.equal(p.enabled, false);
  });
  test("المكافأة: ثابتة، نسبة بسقف، ولا تُستحق دون الحد", () => {
    const fixed = { ...DEFAULT_REFERRAL_POLICY, kind: "FIXED" as const, value: 500, minPaid: 1000 };
    assert.equal(rewardFor(fixed, 999), null);
    assert.equal(rewardFor(fixed, 1000)?.amount, 500);
    assert.equal(rewardFor({ ...fixed, enabled: false }, 5000), null);
    const pct = { ...fixed, kind: "PERCENT" as const, value: 10, maxReward: 300 };
    assert.equal(rewardFor(pct, 2000)?.amount, 200);
    assert.equal(rewardFor(pct, 9000)?.amount, 300);
  });
});

describe("إقفال الفترات", () => {
  const lock = new Date("2026-11-30T00:00:00Z");
  test("التواريخ داخل الفترة وخارجها", () => {
    assert.equal(isLocked(null, new Date("2020-01-01T00:00:00Z")), false);
    assert.equal(isLocked(lock, new Date("2026-11-30T00:00:00Z")), true);
    assert.equal(isLocked(lock, new Date("2026-12-01T00:00:00Z")), false);
    assert.equal(isLocked(lock, null, undefined, new Date("2026-12-05T00:00:00Z")), false);
    assert.equal(isLocked(lock, new Date("2026-12-05T00:00:00Z"), new Date("2026-10-01T00:00:00Z")), true);
  });
  test("الأوقات الكاملة تُقرأ بتوقيت السعودية", () => {
    // 22:30 UTC يوم 30 نوفمبر = 1:30 فجر 1 ديسمبر في الرياض
    assert.equal(dayKeyOf(new Date("2026-11-30T22:30:00Z")), "2026-12-01");
    assert.equal(isLocked(lock, new Date("2026-11-30T22:30:00Z")), false);
    assert.equal(isLocked(lock, new Date("2026-11-30T20:00:00Z")), true);
    assert.equal(firstOpenDay(lock).toISOString().slice(0, 10), "2026-12-01");
  });
});

describe("العهدة النقدية", () => {
  test("الأرصدة واقتراح التعويض (بالهللات)", () => {
    // سقف 2000، غُذّيت 2000، اعتُمد 650.50، معلّق 300 (مصروفان)
    const b = fundBalances(2000, { funded: 200000, returned: 0, approved: 65050, pending: 30000, pendingCount: 2 });
    assert.equal(b.cash, 104950);
    assert.equal(b.book, 134950);
    assert.equal(b.replenish, 65050); // يعوّض المعتمد فقط
    assert.equal(b.pct, 52);
    assert.equal(b.low, false);
  });
  test("تنبيه النقدية المنخفضة والإعادة", () => {
    const low = fundBalances(1000, { funded: 100000, returned: 10000, approved: 75000, pending: 0, pendingCount: 0 });
    assert.equal(low.cash, 15000);
    assert.equal(low.low, true); // 15% < 20%
    assert.equal(low.replenish, 85000);
    const over = fundBalances(500, { funded: 80000, returned: 0, approved: 0, pending: 0, pendingCount: 0 });
    assert.equal(over.replenish, 0);
    assert.equal(pettyNumber(7), "PC-0007");
  });
});

describe("فواتير الموردين", () => {
  const today = D("2026-12-17");
  const bill = (amount: number, paid: number, due: string, status: "OPEN" | "CANCELLED" = "OPEN") => ({ amount, paid, dueDate: D(due), status });
  test("الحالة والرصيد", () => {
    assert.equal(billState(bill(1150, 0, "2026-12-20"), today), "open");
    assert.equal(billState(bill(1150, 500, "2026-12-20"), today), "partial");
    assert.equal(billState(bill(1150, 500, "2026-12-16"), today), "overdue");
    assert.equal(billState(bill(1150, 1150, "2026-12-01"), today), "paid");
    assert.equal(billState(bill(1150, 0, "2026-12-01", "CANCELLED"), today), "cancelled");
    assert.equal(billState(bill(1150, 0, "2026-12-17"), today), "open"); // يوم الاستحقاق نفسه ليس تأخيراً
    assert.equal(billBalance({ amount: 100.1, paid: 0.2 }), 99.9);
    assert.equal(billNumber(42), "BILL-0042");
  });
  test("شرائح أعمار الذمم", () => {
    assert.equal(agingBucket(D("2026-12-17"), today), 0);
    assert.equal(agingBucket(D("2026-12-16"), today), 1);
    assert.equal(agingBucket(D("2026-11-17"), today), 1);
    assert.equal(agingBucket(D("2026-11-16"), today), 2);
    assert.equal(agingBucket(D("2026-09-18"), today), 3);
    assert.equal(agingBucket(D("2026-09-17"), today), 4);
  });
});

describe("مراكز التكلفة", () => {
  test("توزيع المشتركة حسب عدد الموظفين مع ثبات المجموع", () => {
    const m = allocateShared([
      { id: "rent", shared: true, total: 1000, weight: 0 },
      { id: "a", shared: false, total: 500, weight: 2 },
      { id: "b", shared: false, total: 300, weight: 1 },
    ]);
    assert.equal(m.get("rent"), -1000);
    assert.equal(m.get("a"), 666.67); // يأخذ فرق التقريب
    assert.equal(m.get("b"), 333.33);
    assert.ok(Math.abs([...m.values()].reduce((s, v) => s + v, 0)) < 0.005);
  });
  test("بالتساوي عند غياب الأوزان، ولا توزيع بلا مستفيدين", () => {
    const m = allocateShared([{ id: "s", shared: true, total: 90, weight: 5 }, { id: "x", shared: false, total: 0, weight: 0 }, { id: "y", shared: false, total: 0, weight: 0 }, { id: "z", shared: false, total: 0, weight: 0 }]);
    assert.deepEqual([m.get("x"), m.get("y"), m.get("z")], [30, 30, 30]);
    assert.equal(allocateShared([{ id: "s", shared: true, total: 90, weight: 0 }]).get("s"), 0);
  });
  test("الموازنة والأشهر", () => {
    assert.deepEqual(budgetUse(800, 1000), { pct: 80, level: "warn" });
    assert.deepEqual(budgetUse(1001, 1000), { pct: 100, level: "over" });
    assert.deepEqual(budgetUse(10, null), { pct: null, level: "none" });
    assert.equal(monthsIn(D("2026-01-01"), D("2027-01-01")), 12);
    assert.equal(monthsIn(D("2026-04-01"), D("2026-07-01")), 3);
  });
});

describe("تقييم 360", () => {
  test("آراء الزملاء تُخفى قبل رأيين وتُجمع بعدهما", () => {
    const one = peerSummary([{ status: "SUBMITTED", scores: { quality: 4, service: 5, teamwork: 3, initiative: 4 } }, { status: "REQUESTED", scores: null }]);
    assert.equal(one.hidden, true);
    assert.deepEqual([one.asked, one.submitted, one.pending], [2, 1, 1]);
    const two = peerSummary([
      { status: "SUBMITTED", scores: { quality: 4, service: 5, teamwork: 3, initiative: 4 } },
      { status: "SUBMITTED", scores: { quality: 5, service: 4, teamwork: 4, initiative: 3 } },
      { status: "DECLINED", scores: null },
    ]);
    assert.equal(two.hidden, false);
    assert.equal(two.per.quality, 4.5);
    assert.equal(two.avg, 4);
  });
  test("الفجوة والتوزيع ومراحل المواعيد", () => {
    assert.equal(avgScores({ a: 5, b: 4, c: 0 }), 4.5);
    assert.equal(avgScores(null), null);
    assert.deepEqual(selfGap(4.6, 3.4), { gap: 1.2, flag: "over" });
    assert.deepEqual(selfGap(3, 3.5), { gap: -0.5, flag: null });
    const d = distribution([4.8, 4.5, 3.9, 2.0, 1.2]);
    assert.deepEqual(d.map((b) => b.n), [2, 1, 0, 1, 1]);
    assert.equal(d[0].pct, 40);
    const t = D("2026-12-17");
    assert.equal(dueStage(D("2026-12-25"), t), null);
    assert.equal(dueStage(D("2026-12-20"), t), "soon");
    assert.equal(dueStage(t, t), "today");
    assert.equal(dueStage(D("2026-12-16"), t), "late");
  });
});

describe("التوظيف", () => {
  test("قمع التوظيف يحسب أبعد مرحلة حتى للمستبعدين", () => {
    const f = funnel([
      { stage: "NEW", furthest: "NEW" },
      { stage: "REJECTED", furthest: "INTERVIEW" },
      { stage: "OFFER", furthest: "OFFER" },
      { stage: "HIRED", furthest: "HIRED" },
      { stage: "WITHDRAWN", furthest: "SCREENING" },
    ]);
    assert.deepEqual(f.map((x) => x.n), [5, 4, 3, 2, 1]);
  });
  test("ملخص المقابلات ومدة التوظيف والجوال", () => {
    const s = interviewSummary([
      { status: "DONE", score: 4, verdict: "YES" }, { status: "DONE", score: 5, verdict: "STRONG_YES" },
      { status: "DONE", score: 2, verdict: "NO" }, { status: "SCHEDULED", score: null, verdict: null },
    ]);
    assert.deepEqual(s, { count: 3, avg: 3.7, net: 1, noCount: 1 });
    assert.equal(avgDaysToHire([{ createdAt: D("2026-11-01"), stageChangedAt: D("2026-11-21") }, { createdAt: D("2026-11-01"), stageChangedAt: D("2026-12-01") }]), 25);
    assert.equal(avgDaysToHire([]), null);
    assert.equal(normalizeMobile("+966 55 123 4567"), "0551234567");
    assert.equal(normalizeMobile("551234567"), "0551234567");
    assert.equal(normalizeMobile("0112345678"), null);
  });
});

describe("التهيئة وفترة التجربة", () => {
  test("حالة الخطوة حسب الموعد", () => {
    const today = D("2026-12-10");
    assert.equal(taskState({ done: true, dueDate: D("2026-12-01") }, today), "done");
    assert.equal(taskState({ done: false, dueDate: D("2026-12-09") }, today), "late");
    assert.equal(taskState({ done: false, dueDate: D("2026-12-10") }, today), "today");
    assert.equal(taskState({ done: false, dueDate: D("2026-12-11") }, today), "open");
    assert.equal(taskState({ done: false, dueDate: null }, today), "open");
  });
  test("تمديد التجربة لا يتجاوز 180 يوماً من المباشرة", () => {
    const hire = D("2026-01-01");
    assert.equal(maxProbationEnd(hire).toISOString().slice(0, 10), "2026-06-29");
    assert.equal(extensionError(hire, D("2026-03-31"), D("2026-06-29")), null);
    assert.match(extensionError(hire, D("2026-03-31"), D("2026-06-30"))!, /180/);
    assert.match(extensionError(hire, D("2026-03-31"), D("2026-03-31"))!, /بعد/);
    assert.ok(extensionError(hire, D("2026-03-31"), null));
  });
  test("هل ينتظر قراراً", () => {
    const end = D("2026-03-31");
    assert.equal(probationOpen(null, null), false);
    assert.equal(probationOpen(end, null), true);
    assert.equal(probationOpen(end, { decision: "CONFIRMED", newEnd: null }), false);
    assert.equal(probationOpen(end, { decision: "NOT_CONFIRMED", newEnd: null }), false);
    assert.equal(probationOpen(end, { decision: "EXTENDED", newEnd: D("2026-03-31") }), true);
  });
});

describe("الورديات", () => {
  test("التحقق من أوقات الوردية", () => {
    assert.equal(shiftError("08:00", "16:00"), null);
    assert.match(shiftError("22:00", "06:00")!, /اليوم نفسه/);
    assert.match(shiftError("06:00", "19:00")!, /12/);
    assert.ok(shiftError("8:00", "16:00"));
    assert.ok(shiftError("08:00", "08:00"));
  });
  test("بداية الأسبوع وأيام التوزيع", () => {
    assert.equal(weekStart(D("2026-12-17")).toISOString().slice(0, 10), "2026-12-13"); // الخميس ← الأحد
    assert.equal(weekStart(D("2026-12-13")).toISOString().slice(0, 10), "2026-12-13");
    const ds = expandDates(D("2026-12-13"), D("2026-12-26"), [5, 6]); // الجمعة والسبت فقط
    assert.deepEqual(ds.map((d) => d.toISOString().slice(0, 10)), ["2026-12-18", "2026-12-19", "2026-12-25", "2026-12-26"]);
  });
  test("التغطية والنقص عن الحد الأدنى", () => {
    const days = [D("2026-12-13"), D("2026-12-14")];
    const shifts = [{ id: "m", name: "صباحية", minStaff: 2 }, { id: "e", name: "مسائية", minStaff: 0 }];
    const c = coverage([
      { date: D("2026-12-13"), shiftId: "m" }, { date: D("2026-12-13"), shiftId: "m" },
      { date: D("2026-12-14"), shiftId: "m" }, { date: D("2026-12-14"), shiftId: "e" }, { date: D("2026-12-14"), shiftId: null },
    ], shifts, days);
    assert.equal(c.at(days[0], "m"), 2);
    assert.equal(c.at(days[1], "e"), 1);
    assert.equal(c.short.length, 1);
    assert.equal(c.short[0].have, 1);
  });
});

describe("أسطول السيارات", () => {
  const today = D("2026-12-17");
  test("حالة الوثيقة", () => {
    assert.equal(docState(null, today), "missing");
    assert.equal(docState(D("2026-12-16"), today), "expired");
    assert.equal(docState(D("2027-01-10"), today), "soon");
    assert.equal(docState(D("2027-03-01"), today), "ok");
  });
  test("موعد الصيانة: الكيلومترات أو الأشهر أيهما أسبق", () => {
    const base = { serviceEveryKm: 5000, serviceEveryMonths: 6, lastServiceKm: 40000, lastServiceDate: D("2026-08-01") };
    const a = serviceDue({ ...base, odometer: 45200 }, today);
    assert.equal(a.dueKm, 45000); assert.equal(a.overdue, true);
    const b = serviceDue({ ...base, odometer: 44700 }, today);
    assert.equal(b.overdue, false); assert.equal(b.soon, true); // 300 كم متبقية
    const c = serviceDue({ ...base, odometer: 41000, lastServiceDate: D("2026-06-01") }, today);
    assert.equal(c.dueDate!.toISOString().slice(0, 10), "2026-12-01"); assert.equal(c.overdue, true); // تجاوز الأشهر
    assert.equal(serviceDue({ odometer: 1, serviceEveryKm: null, serviceEveryMonths: null, lastServiceKm: null, lastServiceDate: null }, today).unknown, true);
  });
  test("الاستهلاك والتكلفة والمشوار واللوحة", () => {
    assert.equal(fuelEconomy([{ odometer: 1000, liters: 40 }, { odometer: 1500, liters: 50 }, { odometer: 2000, liters: 50 }]), 10);
    assert.equal(fuelEconomy([{ odometer: 1000, liters: 40 }]), null);
    assert.equal(costPerKm(500, 1000), 0.5);
    assert.equal(costPerKm(500, 0), null);
    assert.equal(tripError(100, 150), null);
    assert.ok(tripError(150, 100));
    assert.ok(tripError(0, 5000));
    assert.equal(normalizePlate("  أ ب   ج 1234 "), "أ ب ج 1234");
  });
});

describe("تراخيص الشركة واشتراكاتها", () => {
  test("الحالة حسب مهلة التذكير", () => {
    const t = D("2026-12-17");
    assert.equal(orgState({ status: "ACTIVE", expiryDate: null, remindDays: 30 }, t), "nodate");
    assert.equal(orgState({ status: "ACTIVE", expiryDate: D("2026-12-16"), remindDays: 30 }, t), "expired");
    assert.equal(orgState({ status: "ACTIVE", expiryDate: D("2027-01-10"), remindDays: 30 }, t), "soon");
    assert.equal(orgState({ status: "ACTIVE", expiryDate: D("2027-01-10"), remindDays: 14 }, t), "ok");
    assert.equal(orgState({ status: "CANCELLED", expiryDate: D("2026-01-01"), remindDays: 30 }, t), "cancelled");
  });
  test("التكلفة الشهرية والسنوية", () => {
    assert.equal(monthlyCost({ cost: 1200, everyMonths: 12 }), 100);
    assert.equal(annualCost({ cost: 300, everyMonths: 3 }), 1200);
    assert.equal(monthlyCost({ cost: 500, everyMonths: null }), 0);
    assert.equal(monthlyCost({ cost: 1200, everyMonths: 12, status: "CANCELLED" }), 0);
  });
  test("الانتهاء التالي يثبت آخر الشهر ويبدأ من اليوم إن انتهى منذ زمن", () => {
    const t = D("2026-12-17");
    assert.deepEqual(nextExpiry(D("2027-01-31"), 1, t), D("2027-02-28"));
    assert.deepEqual(nextExpiry(D("2026-12-20"), 12, t), D("2027-12-20"));
    assert.deepEqual(nextExpiry(D("2025-06-01"), 12, t), D("2027-12-17"));
    assert.equal(nextExpiry(D("2026-12-20"), null, t), null);
  });
  test("مراحل التذكير والمقاعد", () => {
    const t = D("2026-12-17");
    assert.equal(reminderStage(D("2027-01-20"), 60, t), "early");
    assert.equal(reminderStage(D("2027-01-20"), 30, t), null);
    assert.equal(reminderStage(D("2026-12-22"), 30, t), "7");
    assert.equal(reminderStage(D("2026-12-10"), 30, t), "expired");
    assert.equal(reminderStage(D("2026-10-01"), 30, t), null);
    assert.equal(seatsState(10, 12), "over");
    assert.equal(seatsState(10, 5), "idle");
    assert.equal(seatsState(10, 9), "ok");
    assert.equal(seatsState(null, 3), null);
  });
});

describe("القاعات والمستلزمات", () => {
  const now = new Date("2026-12-17T06:00:00Z"); // 9:00 بتوقيت السعودية
  const at = (hm: string) => new Date(`2026-12-17T${hm}:00+03:00`);
  test("التحقق من وقت الحجز", () => {
    assert.equal(bookingError(600, 660, at("10:00"), now), null);
    assert.match(bookingError(660, 600, at("11:00"), now)!, /بعد البداية/);
    assert.match(bookingError(360, 420, at("06:00"), now)!, /الحجز بين/);
    assert.match(bookingError(600, 610, at("10:00"), now)!, /أقل مدة/);
    assert.match(bookingError(420, 960, at("07:00"), now)!, /8 ساعات/);
    assert.match(bookingError(480, 540, at("08:00"), now)!, /مضى/);
  });
  test("التعارض والتكرار الأسبوعي", () => {
    assert.equal(overlaps({ startsAt: at("10:00"), endsAt: at("11:00") }, { startsAt: at("10:30"), endsAt: at("12:00") }), true);
    assert.equal(overlaps({ startsAt: at("10:00"), endsAt: at("11:00") }, { startsAt: at("11:00"), endsAt: at("12:00") }), false);
    const w = weeklyDays(D("2026-12-20"), 3);
    assert.deepEqual(w.map((d) => d.toISOString().slice(0, 10)), ["2026-12-20", "2026-12-27", "2027-01-03"]);
    assert.equal(weeklyDays(D("2026-12-20"), 99).length, 12);
  });
  test("الشبكة والإشغال", () => {
    assert.deepEqual(slotBox(7 * 60, 22 * 60), { start: 0, size: 100 });
    assert.equal(Math.round(slotBox(10 * 60, 11 * 60).size * 100) / 100, 6.67);
    assert.equal(utilization(480, 1, 1), 100);
    assert.equal(utilization(240, 2, 1), 25);
    assert.equal(utilization(10, 0, 5), 0);
  });
  test("حد الطلب وخطة الصرف", () => {
    assert.equal(isLow({ stock: 3, minStock: 5 }), true);
    assert.equal(isLow({ stock: 3, minStock: 0 }), false);
    assert.equal(suggestQty({ stock: 2, minStock: 5, reorderQty: null }), 8);
    assert.equal(suggestQty({ stock: 2, minStock: 5, reorderQty: 20 }), 20);
    const stock = new Map([["a", 3], ["b", 10], ["c", 0]]);
    assert.deepEqual(issuePlan([{ itemId: "a", qty: 5 }, { itemId: "b", qty: 4 }, { itemId: "c", qty: 2 }], stock), [{ itemId: "a", issued: 3 }, { itemId: "b", issued: 4 }, { itemId: "c", issued: 0 }]);
    assert.deepEqual(issuePlan([{ itemId: "b", qty: 4 }], stock, new Map([["b", 9]])), [{ itemId: "b", issued: 4 }]);
    assert.deepEqual(issuePlan([{ itemId: "b", qty: 4 }], stock, new Map([["b", 1]])), [{ itemId: "b", issued: 1 }]);
  });
});

describe("سجل المخاطر", () => {
  test("الدرجة والمستوى", () => {
    assert.equal(riskScore(4, 5), 20);
    assert.equal(riskLevel(4), "low");
    assert.equal(riskLevel(5), "medium");
    assert.equal(riskLevel(10), "high");
    assert.equal(riskLevel(15), "critical");
    assert.equal(validScale(3), true);
    assert.equal(validScale(0), false);
    assert.equal(validScale(2.5), false);
  });
  test("المصفوفة والاتجاه وموعد المراجعة", () => {
    const m = riskMatrix([{ likelihood: 5, impact: 4 }, { likelihood: 5, impact: 4 }, { likelihood: 1, impact: 1 }, { likelihood: 9, impact: 1 }]);
    assert.equal(m[5][4], 2);
    assert.equal(m[1][1], 1);
    assert.equal(riskTrend([{ likelihood: 2, impact: 2, createdAt: D("2026-01-01") }, { likelihood: 3, impact: 3, createdAt: D("2026-02-01") }]), "up");
    assert.equal(riskTrend([{ likelihood: 4, impact: 4, createdAt: D("2026-01-01") }, { likelihood: 2, impact: 3, createdAt: D("2026-02-01") }]), "down");
    assert.equal(riskTrend([{ likelihood: 2, impact: 2, createdAt: D("2026-01-01") }]), null);
    assert.deepEqual(nextReviewDate(D("2026-12-17"), 90), D("2027-03-17"));
    assert.deepEqual(nextReviewDate(D("2026-12-17"), 1), D("2026-12-24"));
    assert.equal(reviewDue({ status: "OPEN", nextReviewAt: D("2026-12-17") }, D("2026-12-17")), true);
    assert.equal(reviewDue({ status: "CLOSED", nextReviewAt: D("2026-12-01") }, D("2026-12-17")), false);
  });
});

describe("توقع الإيرادات", () => {
  const D = (s: string) => new Date(`${s}T00:00:00Z`);
  test("فترات العقود والتجديد", () => {
    const monthly = { type: "MONTHLY" as const, startDate: D("2026-03-15"), endDate: D("2027-02-28"), autoRenew: false };
    assert.equal(contractPeriodIn(monthly, "2026-12"), "2026-12");
    assert.equal(contractPeriodIn(monthly, "2026-02"), null);
    assert.equal(contractPeriodIn(monthly, "2027-03"), null);
    assert.equal(contractPeriodIn({ ...monthly, autoRenew: true }, "2027-05"), "2027-05");
    const annual = { type: "ANNUAL" as const, startDate: D("2026-03-01"), endDate: null, autoRenew: false };
    assert.equal(contractPeriodIn(annual, "2027-03"), "2027");
    assert.equal(contractPeriodIn(annual, "2027-04"), null);
    assert.deepEqual(renewalMonths({ ...monthly, endDate: D("2027-02-28") }, ["2027-01", "2027-02", "2027-03", "2027-04"]), ["2027-03", "2027-04"]);
    assert.deepEqual(renewalMonths({ ...annual, endDate: D("2027-02-28") }, ["2027-02", "2027-03", "2027-04"]), ["2027-03"]);
    assert.equal(renewalRateFrom(2, 2), null);
    assert.equal(renewalRateFrom(4, 3), 0.75);
  });
  test("الصفقات والمتوسط والموسمية", () => {
    assert.equal(dealMonth(D("2027-02-10"), "PROPOSAL", D("2026-12-17")), "2027-02");
    assert.equal(dealMonth(D("2026-11-01"), "PROPOSAL", D("2026-12-17")), "2027-01");
    assert.equal(dealMonth(null, "NEGOTIATION", D("2026-12-17")), "2026-12");
    assert.equal(dealMonth(null, "NEW", D("2026-12-17")), "2027-03");
    assert.equal(recencyAverage([100, 200]), 166.67);
    assert.equal(recencyAverage([]), 0);
    assert.equal(addMonthKey("2026-12", 1), "2027-01");
    const h = new Map<string, number>();
    for (let k = 0; k < 12; k++) h.set(addMonthKey("2026-01", k), 100);
    h.set("2026-03", 200); h.set("2026-04", 10);
    assert.equal(seasonFactor(h, "2027-03", "2026-12"), 1.3);
    assert.equal(seasonFactor(h, "2027-04", "2026-12"), 0.7);
    assert.equal(seasonFactor(new Map([["2026-12", 5]]), "2027-03", "2026-12"), 1);
    h.set("2026-06", 0);
    assert.equal(seasonFactor(h, "2027-03", "2026-12"), 1);
  });
  test("السيناريوهات والدقة والمستهدف والإعدادات", () => {
    const sc = scenarios({ actual: 100, contracted: 1000, renewals: 100, pipeline: 200, runRate: 1000 }, { renewals: 110, pipeline: 250 });
    assert.equal(sc.base, 2400);
    assert.equal(sc.low, 100 + 1000 + 70 + 100 + 850);
    assert.equal(sc.high, 100 + 1000 + 110 + 250 + 1150);
    assert.equal(accuracyPct(90, 100), 90);
    assert.equal(accuracyPct(300, 100), 0);
    assert.equal(accuracyPct(0, 0), null);
    assert.deepEqual(targetGap(80, 100), { pct: 80, state: "below" });
    assert.equal(targetGap(90, 100)?.state, "near");
    assert.equal(targetGap(100, null), null);
    assert.deepEqual(parseSettings(null), { runRateMonths: 6, renewalRate: null, seasonality: true });
    assert.deepEqual(parseSettings(JSON.stringify({ runRateMonths: 5, renewalRate: 2, seasonality: false })), { runRateMonths: 6, renewalRate: null, seasonality: false });
    assert.equal(parseSettings("{bad").runRateMonths, 6);
  });
});

describe("مركز المهام", () => {
  const D = (s: string) => new Date(`${s}T00:00:00Z`);
  const today = D("2026-12-18");
  test("مجموعات الاستحقاق", () => {
    assert.equal(bucketOf(D("2026-12-17"), today), "overdue");
    assert.equal(bucketOf(D("2026-12-18"), today), "today");
    assert.equal(bucketOf(D("2026-12-25"), today), "week");
    assert.equal(bucketOf(D("2026-12-26"), today), "later");
    assert.equal(bucketOf(null, today), "none");
    assert.equal(bucketOf(new Date("2026-12-18T09:30:00Z"), today), "today");
    assert.equal(taskNumber(7), "TS-0007");
  });
  test("الموعد التالي للمهام المتكررة", () => {
    assert.deepEqual(nextDue(D("2026-12-18"), "DAILY", today), D("2026-12-19"));
    assert.deepEqual(nextDue(D("2026-12-10"), "WEEKLY", today), D("2026-12-24"));
    assert.deepEqual(nextDue(D("2027-01-31"), "MONTHLY", today), D("2027-02-28"));
    assert.deepEqual(nextDue(D("2026-10-31"), "MONTHLY", today), D("2026-12-31"));
    assert.equal(nextDue(D("2026-12-18"), "NONE", today), null);
  });
  test("قائمة التحقق والترتيب", () => {
    const c = checklistFromText("أ\n\n ب \nج", [{ t: "ب", d: true }, { t: "د", d: true }]);
    assert.deepEqual(c, [{ t: "أ", d: false }, { t: "ب", d: true }, { t: "ج", d: false }]);
    assert.deepEqual(parseChecklist([{ t: "x", d: 1 }, { t: "" }, null, "bad"]), [{ t: "x", d: true }]);
    assert.deepEqual(parseChecklist(null), []);
    const g = groupItems([
      { key: "a", source: "tx", title: "a", due: D("2026-12-18"), href: "/" },
      { key: "b", source: "task", title: "b", due: D("2026-12-18"), href: "/", priority: "URGENT" },
      { key: "c", source: "task", title: "c", due: D("2026-12-01"), href: "/" },
      { key: "d", source: "deal", title: "d", due: null, href: "/" },
    ], today);
    assert.deepEqual(g.get("today")!.map((i) => i.key), ["b", "a"]);
    assert.deepEqual(g.get("overdue")!.map((i) => i.key), ["c"]);
    assert.equal(g.get("none")!.length, 1);
  });
});

import { groupApprovals, isLate, kindCounts, waitingText, type ApprovalItem } from "../../src/lib/approvals";
describe("صندوق الموافقات", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  const ago = (h: number) => new Date(now.getTime() - h * 3_600_000);
  const it = (key: string, kind: ApprovalItem["kind"], h: number): ApprovalItem => ({ key, kind, ref: "x", title: "t", who: null, since: ago(h), href: "/" });
  test("مدة الانتظار والتأخر", () => {
    assert.equal(waitingText(ago(0.5), now), "منذ أقل من ساعة");
    assert.equal(waitingText(ago(2), now), "منذ ساعتين");
    assert.equal(waitingText(ago(30), now), "منذ يوم");
    assert.equal(waitingText(ago(24 * 12), now), "منذ 12 يوماً");
    assert.equal(isLate(ago(47), now), false);
    assert.equal(isLate(ago(49), now), true);
  });
  test("التجميع بترتيب ثابت والأقدم أولاً", () => {
    const g = groupApprovals([it("a", "petty", 5), it("b", "leave", 1), it("c", "advance", 50), it("d", "extension", 3)]);
    assert.deepEqual(g.map((x) => x.group), ["hr", "requests", "accounts"]);
    assert.deepEqual(g[0].items.map((i) => i.key), ["c", "b"]);
    assert.deepEqual(kindCounts([it("a", "petty", 1), it("b", "leave", 1), it("c", "leave", 2)]), [["leave", 2], ["petty", 1]]);
  });
});

import { helpfulPct, kbNumber, nextReview, parseBody, parseTags, reviewState, snippet } from "../../src/lib/kb";
describe("قاعدة المعرفة", () => {
  test("الوسوم والترقيم", () => {
    assert.equal(kbNumber(7), "KB-0007");
    assert.deepEqual(parseTags("إقامات، #جوازات, إقامات\nمقيم"), ["إقامات", "جوازات", "مقيم"]);
  });
  test("تحليل المحتوى المنسق", () => {
    const b = parseBody("## الخطوات\n1. افتح المنصة\n2. ادخل البيانات\n\nفقرة\nتكملة\n> مهم\n> جداً\n- أ\n- ب");
    assert.deepEqual(b.map((x) => x.t), ["h2", "ol", "p", "note", "ul"]);
    assert.deepEqual((b[1] as { items: string[] }).items, ["افتح المنصة", "ادخل البيانات"]);
    assert.equal((b[2] as { text: string }).text, "فقرة\nتكملة");
    assert.equal((b[3] as { text: string }).text, "مهم\nجداً");
  });
  test("المراجعة الدورية والتقييم والمقتطف", () => {
    const d = (s: string) => new Date(`${s}T00:00:00Z`);
    assert.equal(nextReview(d("2026-08-31"), 6)!.toISOString().slice(0, 10), "2027-02-28");
    assert.equal(nextReview(d("2026-01-15"), 0), null);
    assert.equal(reviewState(d("2026-12-17"), d("2026-12-17")), "due");
    assert.equal(reviewState(d("2026-12-25"), d("2026-12-17")), "soon");
    assert.equal(reviewState(null, d("2026-12-17")), "none");
    assert.equal(helpfulPct(1, 1), null);
    assert.equal(helpfulPct(3, 1), 75);
    assert.ok(snippet("## عنوان\nنص طويل عن تجديد الإقامة للعامل", "الإقامة", 20).includes("الإقامة"));
  });
});

describe("تطوير الخدمات: المدة والتسعير والباقات", () => {
  test("المدة المقترحة = 80% من المنجز، ولا اقتراح بعينة صغيرة", () => {
    assert.equal(suggestSla([1, 2, 3, 4], 5), null);
    const r = suggestSla([2, 3, 3, 4, 5, 6, 8, 9, 12, 20], 5)!;
    assert.equal(r.n, 10);
    assert.equal(r.suggested, 10); // q80 = 9.6 ← 10
    assert.equal(r.differs, true);
    assert.equal(r.onTime, 50);
    assert.equal(suggestSla([5, 5, 5, 5, 6], 6)!.differs, false);
    assert.equal(suggestSla([5, 5, 5, 5, 6], null)!.differs, true);
    assert.equal(onTimePct([], 3), null);
  });
  test("تقييم السعر واقتراح سعر يحقق الهامش المستهدف", () => {
    assert.equal(priceAdvice({ n: 2, avgFee: 1000, avgCost: 900, target: 40 }).status, "unknown");
    const loss = priceAdvice({ n: 5, avgFee: 1000, avgCost: 1200, target: 40 });
    assert.equal(loss.status, "loss"); assert.equal(loss.margin, -20); assert.equal(loss.suggested, 2000);
    const thin = priceAdvice({ n: 5, avgFee: 1000, avgCost: 700, target: 40 });
    assert.equal(thin.status, "thin"); assert.equal(thin.suggested, 1200); // 700/0.6=1166.7 ← 1200
    const ok = priceAdvice({ n: 5, avgFee: 1000, avgCost: 300, target: 40 });
    assert.equal(ok.status, "ok"); assert.equal(ok.suggested, null);
  });
  test("توزيع سعر الباقة بنسبة الأسعار المعتادة ومجموعه يساوي السعر", () => {
    const p = splitPrice(1000, [300, 700]);
    assert.deepEqual(p, [300, 700]);
    const q = splitPrice(1000, [1, 1, 1]);
    assert.equal(Math.round(q.reduce((a, b) => a + b, 0) * 100), 100000);
    assert.deepEqual(splitPrice(900, [null, null, null]), [300, 300, 300]);
    assert.deepEqual(splitPrice(600, [null, 1000, 500]), [200, 266.66, 133.34]);
    assert.deepEqual(bundleSaving(900, 1000), { amount: 100, pct: 10 });
    assert.equal(bundleSaving(900, 0), null);
  });
  test("الحركة الشهرية والمدة الفعلية للخطوات", () => {
    const now = new Date("2026-12-15T10:00:00Z");
    const m = monthlyMoves([new Date("2026-12-01T00:00:00Z"), new Date("2026-11-30T22:00:00Z")], [new Date("2026-01-10T00:00:00Z")], 12, now);
    assert.equal(m.length, 12);
    assert.equal(m[11].created, 2); // 22:00 UTC = 1 ديسمبر بتوقيت الرياض
    assert.equal(m[0].done, 1);
    const d0 = new Date("2026-01-01T00:00:00Z"), day = 86400000;
    const s = stepActuals([{ createdAt: d0, steps: [
      { order: 0, title: "أ", days: 1, doneAt: new Date(d0.getTime() + day) },
      { order: 1, title: "ب", days: 1, doneAt: new Date(d0.getTime() + 5 * day) },
      { order: 2, title: "ج", days: 1, doneAt: null },
    ] }]);
    assert.equal(s.length, 2);
    assert.equal(s[0].median, 1); assert.equal(s[0].slow, false);
    assert.equal(s[1].median, 4); assert.equal(s[1].slow, true);
  });
});

describe("قائمة الفحص قبل التقديم", () => {
  test("تحليل القائمة يحذف الترقيم والتكرار", () => {
    assert.deepEqual(parseSvcChecklist("1. صورة الهوية\n- صورة الهوية.\n\n• عقد الإيجار"), ["صورة الهوية", "عقد الإيجار"]);
  });
  test("التأشير والإلغاء والبنود الناقصة", () => {
    const at = new Date("2026-12-01T08:00:00Z");
    let c = toggleCheck({}, "صورة الهوية", "خالد", at);
    assert.deepEqual(missingChecks(["صوره الهويه", "عقد الإيجار"], c), ["عقد الإيجار"]);
    c = toggleCheck(c, "صورة الهوية", "خالد", at);
    assert.equal(Object.keys(c).length, 0);
    assert.deepEqual(readChecks({ a: { by: "x", at: "y" }, b: 1 }), { a: { by: "x", at: "y" } });
  });
  test("اقتراحات الملاحظات ومعدلها", () => {
    assert.deepEqual(extraNotes(["عقد الإيجار"], [{ reason: "عقد الايجار" }, { reason: "خطاب التفويض" }]), [{ reason: "خطاب التفويض" }]);
    assert.equal(notesRate(3, 12), 2.5);
    assert.equal(notesRate(1, 0), null);
  });
});

describe("الورديات مع الإجازات", () => {
  const shifts = [{ id: "m", name: "صباحية", minStaff: 2 }];
  const a = [
    { employeeId: "e1", date: D("2026-12-20"), shiftId: "m" },
    { employeeId: "e2", date: D("2026-12-20"), shiftId: "m" },
    { employeeId: "e3", date: D("2026-12-20"), shiftId: "m" },
    { employeeId: "e1", date: D("2026-12-21"), shiftId: "m" },
    { employeeId: "e2", date: D("2026-12-21"), shiftId: "m" },
  ];
  test("أيام الإجازة داخل الفترة فقط", () => {
    const s = leaveDaySet([{ employeeId: "e3", startDate: D("2026-12-18"), endDate: D("2026-12-20") }], D("2026-12-20"), D("2026-12-26"));
    assert.deepEqual([...s], ["e3|2026-12-20"]);
  });
  test("نقص التغطية إن غاب الموظف", () => {
    const short = leaveShortfall("e1", [D("2026-12-20"), D("2026-12-21")], a, shifts, new Set());
    assert.equal(short.length, 1); // يوم 21 يبقى e2 فقط من 2
    assert.equal(short[0].have, 1);
    // e3 في إجازة يوم 20 أيضاً: يصبح يوم 20 ناقصاً كذلك
    assert.equal(leaveShortfall("e1", [D("2026-12-20"), D("2026-12-21")], a, shifts, new Set(["e3|2026-12-20"])).length, 2);
  });
});

describe("وثائق العميل بانتظار المراجعة", () => {
  const today = D("2026-12-19");
  const doc = (id: string, type: "ZAKAT_CERT" | "CR", title: string | null, at: string) => ({ id, type, title, fileName: "x.pdf", mimeType: "application/pdf", createdAt: new Date(at) });
  test("المرفوعة من العميل ولم يُحدَّث بندها معلّقة", () => {
    const rec = { kind: "ZAKAT", updatedAt: new Date("2026-12-01T00:00:00Z") } as never;
    const r = splitClientUploads({ updatedAt: new Date("2026-12-01T00:00:00Z") }, [rec], [doc("a", "ZAKAT_CERT", "مرفوع من العميل عبر البوابة", "2026-12-10T00:00:00Z"), doc("b", "ZAKAT_CERT", null, "2026-11-01T00:00:00Z")], today);
    assert.deepEqual(r.pending.map((d) => d.id), ["a"]);
    assert.deepEqual(r.verified.map((d) => d.id), ["b"]);
  });
  test("تُعتبر مراجَعة بعد تحديث البند", () => {
    const rec = { kind: "ZAKAT", updatedAt: new Date("2026-12-12T00:00:00Z") } as never;
    const r = splitClientUploads({ updatedAt: new Date("2026-12-01T00:00:00Z") }, [rec], [doc("a", "ZAKAT_CERT", "مرفوع من العميل عبر البوابة", "2026-12-10T00:00:00Z")], today);
    assert.equal(r.pending.length, 0);
  });
  test("نوع الرفع لكل بطاقة", () => {
    assert.equal(uploadTypeFor("MUNICIPAL"), "BALADY_LICENSE");
    assert.equal(uploadTypeFor("GOSI"), "OTHER_LICENSE");
  });
});

describe("عدّ الأرقام في المؤشرات", () => {
  test("يحافظ على التنسيق والعملة", () => {
    const p = splitNumber("\u200f10,500.00 ر.س.\u200f")!;
    assert.equal(p.value, 10500);
    assert.equal(formatLike(0, p), "\u200f0.00 ر.س.\u200f");
    assert.equal(formatLike(1234.5, p), "\u200f1,234.50 ر.س.\u200f");
  });
  test("الأرقام العربية والنسبة", () => {
    const p = splitNumber("٤٥٪")!;
    assert.equal(p.value, 45);
    assert.equal(formatLike(7, p), "٧٪");
  });
  test("لا يعدّ التواريخ والنصوص والصفر", () => {
    assert.equal(splitNumber("22 ديسمبر 2026"), null);
    assert.equal(splitNumber("08:30"), null);
    assert.equal(splitNumber("3 أيام"), null);
    assert.equal(splitNumber("0"), null);
    assert.equal(splitNumber("—"), null);
  });
});
