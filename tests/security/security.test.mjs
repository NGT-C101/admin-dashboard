// اختبارات أمان تكاملية على خادم محلي شغّال (افتراضياً http://localhost:3000)
// تنشئ بيانات وهمية بالكامل وتحذفها في النهاية. لا تُشغَّل أبداً على خادم الإنتاج.
// التشغيل: npm run test:security   (يحتاج قاعدة بيانات محلية + ‎.env فيه SESSION_SECRET)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { SignJWT } from "jose";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3000";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error("اختبارات الأمان تعمل على خادم محلي فقط");

const db = new PrismaClient();
const tag = `اختبار-أمان-${randomBytes(3).toString("hex")}`;
const tok = () => randomBytes(16).toString("hex");
const num = () => 209_900_000 + Math.floor(Math.random() * 99_999);
const F = {}; // البيانات الوهمية المنشأة

async function cookieFor(userId, v = 0) {
  const s = await db.userSession.create({ data: { userId, ip: "127.0.0.1", userAgent: "security-test" } });
  F.sessions.push(s.id);
  const jwt = await new SignJWT({ userId, v, sid: s.id }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("10m")
    .sign(new TextEncoder().encode(process.env.SESSION_SECRET));
  return `session=${jwt}`;
}
const get = (path, init = {}) => fetch(BASE + path, { redirect: "manual", ...init });
const text = async (path, init) => { const r = await get(path, init); return { status: r.status, body: await r.text() }; };

before(async () => {
  assert.ok((process.env.SESSION_SECRET ?? "").length >= 32, "SESSION_SECRET غير مضبوط");
  F.sessions = [];
  const admin = await db.user.findFirst({ where: { role: "ADMIN", active: true }, select: { id: true } });
  const stage = await db.stage.findFirst({ where: { kind: "OPEN" }, select: { id: true } });
  assert.ok(admin && stage, "قاعدة البيانات المحلية تحتاج مستخدم مدير ومرحلة مفتوحة (شغّل seed)");
  F.adminId = admin.id;

  const mkClient = (suffix, extra = {}) => db.client.create({ data: { name: `${tag} ${suffix}`, portalToken: tok(), ...extra, companies: { create: { name: `${tag} شركة ${suffix}` } } }, include: { companies: true } });
  F.A = await mkClient("أ");
  F.B = await mkClient("ب");
  F.C = await mkClient("مؤرشف", { archivedAt: new Date() });

  const mkTx = (client, title, confidential = false) => db.transaction.create({ data: { number: num(), title, confidential, companyId: client.companies[0].id, stageId: stage.id, createdById: admin.id } });
  F.txA = await mkTx(F.A, `${tag} معاملة عادية`);
  F.txAConf = await mkTx(F.A, `${tag} معاملة سرية`, true);
  F.txB = await mkTx(F.B, `${tag} معاملة العميل ب`);

  F.invB = await db.invoice.create({ data: {
    clientId: F.B.id, companyId: F.B.companies[0].id, status: "ISSUED", number: 990_000 + Math.floor(Math.random() * 9_999), issueDate: new Date(),
    subtotal: 100, vatAmount: 15, total: 115, createdById: admin.id,
    seller: { name: "شركة وهمية للاختبار", vat: "300000000000003" }, buyer: { name: `${tag} شركة ب` },
  } });
  F.opB = await db.onlinePayment.create({ data: { provider: "test", providerId: `test-${tok()}`, invoiceId: F.invB.id, clientId: F.B.id, amount: 115, status: "INITIATED", url: "https://example.invalid/pay" } });

  // مستخدم بصلاحية «المعاملات - عرض» فقط
  const mkUser = (suffix, extra = {}) => db.user.create({ data: {
    name: `${tag} ${suffix}`, email: `sec-test-${tag.slice(-6)}-${suffix}@example.invalid`, passwordHash: "x", ...extra,
    permissions: { create: [{ section: "REQUESTS", level: "VIEW" }] },
  } });
  F.viewer = await mkUser("viewer");
  F.mustChange = await mkUser("mustchange", { mustChangePassword: true });
  F.viewerCookie = await cookieFor(F.viewer.id);
  F.mustChangeCookie = await cookieFor(F.mustChange.id);
  F.adminCookie = await cookieFor(admin.id, (await db.user.findUnique({ where: { id: admin.id }, select: { sessionVersion: true } })).sessionVersion);
});

after(async () => {
  try {
    if (F.opB) await db.onlinePayment.deleteMany({ where: { id: F.opB.id } });
    if (F.invB) await db.invoice.deleteMany({ where: { id: F.invB.id } });
    const txIds = [F.txA, F.txAConf, F.txB].filter(Boolean).map((t) => t.id);
    await db.transactionEvent.deleteMany({ where: { transactionId: { in: txIds } } }).catch(() => {});
    await db.transaction.deleteMany({ where: { id: { in: txIds } } });
    const clients = [F.A, F.B, F.C].filter(Boolean);
    await db.company.deleteMany({ where: { clientId: { in: clients.map((c) => c.id) } } });
    await db.client.deleteMany({ where: { id: { in: clients.map((c) => c.id) } } });
    await db.userSession.deleteMany({ where: { id: { in: F.sessions ?? [] } } });
    await db.user.deleteMany({ where: { id: { in: [F.viewer, F.mustChange].filter(Boolean).map((u) => u.id) } } });
  } finally {
    await db.$disconnect();
  }
});

test("زائر بدون تسجيل دخول لا يصل للصفحات أو الـAPI المحمية", async () => {
  for (const p of ["/", "/requests", "/clients", "/accounts", "/api/export/transactions", "/api/reports/export?source=invoices", "/api/files/x", "/api/notifications"]) {
    const r = await get(p);
    assert.notEqual(r.status, 200, p);
  }
  assert.match((await get("/requests")).headers.get("location") ?? "", /\/login/);
});

test("مهام الجدولة ترفض بدون مفتاح أو بمفتاح خاطئ", async () => {
  assert.equal((await get("/api/cron/reminders", { method: "POST" })).status, 403);
  assert.equal((await get("/api/cron/reminders", { method: "POST", headers: { "x-cron-key": "wrong-key-123456" } })).status, 403);
});

test("إشعار ميسّر بدون السر يُرفض", async () => {
  const r = await get("/api/pay/moyasar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "payment_paid", data: { id: "x" } }) });
  // 404 لو الدفع الإلكتروني غير مفعّل على الخادم المحلي، و401 لو مفعّل والسر ناقص
  assert.ok([401, 404].includes(r.status), `status ${r.status}`);
});

test("صلاحية محدودة: موظف المعاملات لا يصدّر الحسابات", async () => {
  const h = { headers: { cookie: F.viewerCookie } };
  assert.equal((await get("/api/export/transactions", h)).status, 200, "التحكم الإيجابي: يقدر يصدّر المعاملات");
  assert.equal((await get("/api/accounts/ledger", h)).status, 403);
  assert.equal((await get("/api/reports/export?source=invoices", h)).status, 403);
  assert.equal((await get("/api/reports/export?source=payments", h)).status, 403);
});

test("الـAPI تحترم إلزام تغيير كلمة المرور", async () => {
  const r = await get("/api/export/transactions", { headers: { cookie: F.mustChangeCookie } });
  assert.notEqual(r.status, 200);
});

test("بوابة العميل: رابط عميل لا يفتح معاملات أو فواتير أو مدفوعات عميل آخر", async () => {
  const a = F.A.portalToken, b = F.B.portalToken;
  assert.equal((await get(`/portal/${b}/tx/${F.txB.id}`)).status, 200, "التحكم الإيجابي");
  assert.equal((await get(`/portal/${a}/tx/${F.txB.id}`)).status, 404);
  assert.equal((await get(`/account/${b}/invoice/${F.invB.id}`)).status, 200, "التحكم الإيجابي");
  assert.equal((await get(`/account/${a}/invoice/${F.invB.id}`)).status, 404);
  assert.equal((await get(`/portal/${a}/pay/${F.opB.id}`)).status, 404);
});

test("المعاملة السرية لا تظهر للعميل في البوابة", async () => {
  const a = F.A.portalToken;
  const list = await text(`/portal/${a}/transactions`);
  assert.equal(list.status, 200);
  assert.ok(list.body.includes(`${tag} معاملة عادية`), "التحكم الإيجابي: المعاملة العادية ظاهرة");
  assert.ok(!list.body.includes(`${tag} معاملة سرية`));
  assert.equal((await get(`/portal/${a}/tx/${F.txAConf.id}`)).status, 404);
});

test("رابط العميل المؤرشف لا يعمل", async () => {
  const c = F.C.portalToken;
  const home = await text(`/portal/${c}`);
  assert.ok(!home.body.includes(`${tag} مؤرشف`));
  assert.equal((await get(`/account/${c}/invoice/${F.invB.id}`)).status, 404);
});

test("رابط واتساب الذي يسجّل التواصل يرفض الطلب القادم من موقع آخر", async () => {
  const r = await get(`/clients/messages/send?c=${F.A.id}&kind=renewals`, { headers: { cookie: F.adminCookie, "sec-fetch-site": "cross-site" } });
  assert.equal(r.status, 403);
});

test("ترويسات الأمان موجودة", async () => {
  const r = await get("/login");
  assert.equal(r.headers.get("x-frame-options"), "DENY");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.match(r.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  assert.equal((await get(`/portal/${F.A.portalToken}`)).headers.get("referrer-policy"), "no-referrer");
});
