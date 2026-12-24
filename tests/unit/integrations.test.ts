// دفعة «التطوير الأشمل»: تنظيف سجل الأخطاء، أرقام الجوال، قوالب الرسائل، وقراءة المستندات
import { test } from "node:test";
import assert from "node:assert/strict";
import { scrub, errorPath } from "../../src/lib/error-log";
import { intlPhone, maskTo, validEmail, emailHtml, fillTemplate } from "../../src/lib/messaging";
import { parseOcrText } from "../../src/lib/ocr-parse";

test("سجل الأخطاء: يُخفي الإيميل والأرقام الطويلة والتوكنات", () => {
  const s = scrub("Failed for ahmed@example.com phone 0551234567 token=abcDEF1234567890abcdef1234567890xyz", 500);
  assert.ok(!s.includes("ahmed@example.com"));
  assert.ok(!s.includes("0551234567"));
  assert.ok(!s.includes("abcDEF1234567890"));
  assert.equal(scrub("ع ".repeat(900), 400).length, 400);
});

test("سجل الأخطاء: المسار بدون أرقام السجلات أو الاستعلام", () => {
  assert.equal(errorPath("/requests/all/cmxne0t8800d47d5bgsny5a67?tab=x"), "/requests/all/[id]");
  assert.equal(errorPath(""), "/");
});

test("الجوال: يتحوّل للصيغة الدولية السعودية", () => {
  assert.equal(intlPhone("0551234567"), "966551234567");
  assert.equal(intlPhone("+966 55 123 4567"), "966551234567");
  assert.equal(intlPhone("551234567"), "966551234567");
  assert.equal(intlPhone("123"), null);
  assert.equal(intlPhone(null), null);
});

test("السجل يُخفي جزءاً من الإيميل والرقم", () => {
  assert.equal(maskTo("ahmed@example.com"), "ah***@example.com");
  assert.equal(maskTo("966551234567"), "96655****67");
});

test("الإيميل: التحقق من العنوان والهروب من HTML", () => {
  assert.ok(validEmail("a.b@c.sa"));
  assert.ok(!validEmail("bad@"));
  assert.ok(!validEmail(null));
  const html = emailHtml({ title: "<script>x</script>", lines: ["سطر & آخر"], button: { label: "فتح", href: "https://x.sa/?a=1&b=2" } }, null);
  assert.ok(!html.includes("<script>x"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("a=1&amp;b=2"));
  assert.ok(html.includes('dir="rtl"'));
});

test("قوالب واتساب: تعبئة المتغيرات بالترتيب", () => {
  assert.equal(fillTemplate("TX_DONE", ["NGT2026-00001", "https://x.sa/p"]), "مرحباً، نفيدكم باكتمال معاملتكم رقم NGT2026-00001. للاطلاع على التفاصيل: https://x.sa/p");
});

test("قراءة المستندات: رقم الإقامة وتاريخ الانتهاء الهجري", () => {
  const text = "المملكة العربية السعودية\nرقم الإقامة 2 1 2 3 4 5 6 7 8 9\nتاريخ الانتهاء ١٤٤٩/٠٣/١٥ هـ\nIssue 01/02/2024";
  const r = parseOcrText(text, "iqama", new Date("2026-12-24T00:00:00Z"));
  assert.deepEqual(r.numbers, ["2123456789"]);
  assert.ok(r.dates.some((d) => d.hijri));
  assert.ok(r.expiry && r.expiry > "2026-12-24", `expiry ${r.expiry}`);
});

test("قراءة المستندات: السجل التجاري يقبل 1/2/4/7 ويرفض غيرها", () => {
  const r = parseOcrText("CR 1010123456 / 9010000000 expiry 2027-05-10", "cr", new Date("2026-12-24T00:00:00Z"));
  assert.deepEqual(r.numbers, ["1010123456"]);
  assert.equal(r.expiry, "2027-05-10");
});
