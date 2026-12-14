// بيانات تجريبية وهمية لاختبار الدخان: تضيف سجلاً واحداً لكل صفحة تفاصيل لا تصلها البذرة الأساسية
// (فاتورة، مصروف، أصل وعهدة، خطاب صادر، طلب شراء، مورد، تعميم، شكوى، سلفة، مخالفة، مسير وقسيمة،
// خطاب تعريف، دورة وشهادة، تسليم معاملة) حتى يفتحها اختبار الدخان ويتأكد أنها تعمل.
//
// للنسخة المحلية فقط: يرفض العمل إذا لم تكن قاعدة البيانات على هذا الجهاز.
// يُشغَّل مرة واحدة بعد البذرة الأساسية، وتكراره آمن (لا يكرر ما أضافه):
//   npx tsx scripts/smoke-seed.ts
import { PrismaClient } from "@prisma/client";

const url = process.env.DATABASE_URL ?? "";
const host = (() => { try { return new URL(url).hostname; } catch { return ""; } })();
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  console.error("بيانات الفحص للنسخة المحلية فقط: قاعدة البيانات ليست على هذا الجهاز. لم يُضف شيء.");
  process.exit(2);
}

const db = new PrismaClient();
const TAG = "(بيانات فحص)";
const day = (n: number) => new Date(Date.now() + n * 86_400_000);

async function once<T>(label: string, exists: () => Promise<unknown>, create: () => Promise<T>) {
  if (await exists()) { console.log(`• ${label}: موجود`); return; }
  await create();
  console.log(`✓ ${label}`);
}

async function main() {
  const admin = await db.user.findFirst({ where: { role: "ADMIN", active: true }, orderBy: { createdAt: "asc" } });
  const employee = await db.employee.findFirst({ where: { status: { not: "TERMINATED" } }, orderBy: { number: "asc" } });
  const client = await db.client.findFirst({ where: { archivedAt: null, companies: { some: {} } }, include: { companies: { take: 1 } }, orderBy: { createdAt: "asc" } });
  const tx = await db.transaction.findFirst({ orderBy: { createdAt: "asc" } });
  const vType = await db.violationType.findFirst({ where: { active: true }, orderBy: { order: "asc" } });
  if (!admin || !employee || !client || !tx || !vType) {
    console.error("شغّل البذرة الأساسية أولاً (npm run seed): لا يوجد مدير نظام أو موظف أو عميل بشركة أو معاملة أو أنواع مخالفات.");
    process.exit(2);
  }
  const by = admin.id;
  const company = client.companies[0];

  // فاتورة صادرة (صفحة الطباعة لا تعمل للمسودات). الرقم التالي في التسلسل حتى لا تتكرر الأرقام
  await once("فاتورة صادرة", () => db.invoice.findFirst({ where: { notes: TAG } }), async () => db.invoice.create({
    data: {
      clientId: client.id, companyId: company.id, subtotal: 1000, vatAmount: 150, total: 1150, createdById: by, notes: TAG,
      status: "ISSUED", issueDate: day(0), dueDate: day(30), issuedAt: new Date(),
      // نسخة بيانات البائع والمشتري تُحفظ عند الإصدار (وهمية هنا)
      seller: { name: "منشأة تجريبية", vat: "300000000000003" }, buyer: { name: client.name },
      number: ((await db.invoice.aggregate({ where: { kind: "INVOICE" }, _max: { number: true } }))._max.number ?? 0) + 1,
      items: { create: [{ description: `خدمة تجريبية ${TAG}`, quantity: 1, unitPrice: 1000, lineTotal: 1000 }] },
    },
  }));
  await once("مصروف", () => db.expense.findFirst({ where: { description: { contains: TAG } } }), () => db.expense.create({
    data: { date: day(-3), category: "أخرى", description: `مصروف تجريبي ${TAG}`, amount: 250, createdById: by },
  }));
  await once("مورد", () => db.supplier.findFirst({ where: { name: { contains: TAG } } }), () => db.supplier.create({ data: { name: `مورد تجريبي ${TAG}` } }));
  await once("طلب شراء", () => db.purchaseRequest.findFirst({ where: { title: { contains: TAG } } }), () => db.purchaseRequest.create({
    data: { title: `طلب شراء تجريبي ${TAG}`, justification: "للفحص", status: "PENDING_APPROVAL", requestedById: by },
  }));
  await once("أصل وعهدة", () => db.asset.findFirst({ where: { name: { contains: TAG } } }), async () => {
    const cat = (await db.assetCategory.findFirst()) ?? (await db.assetCategory.create({ data: { name: "أجهزة" } }));
    const asset = await db.asset.create({ data: { name: `حاسب محمول ${TAG}`, categoryId: cat.id, createdById: by } });
    await db.custody.create({ data: { assetId: asset.id, employeeId: employee.id, assignedById: by, conditionOut: "جديد" } });
  });
  await once("خطاب صادر", () => db.letter.findFirst({ where: { subject: { contains: TAG } } }), () => db.letter.create({
    data: { direction: "OUTGOING", status: "DRAFT", subject: `خطاب تجريبي ${TAG}`, body: "نص تجريبي.", party: "جهة تجريبية", createdById: by },
  }));
  await once("تعميم", () => db.announcement.findFirst({ where: { title: { contains: TAG } } }), () => db.announcement.create({
    data: { title: `تعميم تجريبي ${TAG}`, body: "نص تعميم تجريبي.", createdById: by },
  }));
  await once("شكوى عميل", () => db.clientComplaint.findFirst({ where: { subject: { contains: TAG } } }), () => db.clientComplaint.create({
    data: { clientId: client.id, subject: `شكوى تجريبية ${TAG}`, createdById: by },
  }));
  await once("سلفة", () => db.salaryAdvance.findFirst({ where: { reason: TAG } }), () => db.salaryAdvance.create({
    data: { employeeId: employee.id, requestedById: by, requestedAmount: 1000, amount: 1000, installments: 2, status: "PENDING_HR", reason: TAG },
  }));
  await once("مخالفة صدر فيها جزاء", () => db.violation.findFirst({ where: { description: { contains: TAG } } }), () => db.violation.create({
    data: {
      employeeId: employee.id, typeId: vType.id, occurredAt: day(-10), discoveredAt: day(-9), description: `مخالفة تجريبية ${TAG}`,
      reportedById: by, replyDeadline: day(-4), status: "DECIDED", occurrence: 1, penaltyKind: "WARNING", penaltyText: "إنذار كتابي",
      decidedById: by, decidedAt: day(-2),
    },
  }));
  // مسير شهر قديم حتى لا يتعارض مع مسيرات حقيقية
  await once("مسير رواتب وقسيمة", () => db.payrollRun.findFirst({ where: { notes: TAG } }), async () => {
    const month = "2000-01";
    if (await db.payrollRun.findUnique({ where: { month } })) return;
    await db.payrollRun.create({
      data: {
        month, notes: TAG, createdById: by,
        slips: { create: [{ employeeId: employee.id, basic: 5000, housing: 1250, gross: 6250, totalDeductions: 0, net: 6250 }] },
      },
    });
  });
  await once("خطاب تعريف مكتمل", () => db.hrRequest.findFirst({ where: { details: TAG } }), () => db.hrRequest.create({
    data: { employeeId: employee.id, type: "EMPLOYMENT_CERT", addressee: "إلى من يهمه الأمر", status: "COMPLETED", createdById: by, handledById: by, handledAt: day(-1), issuedAt: day(-1), details: TAG },
  }));
  await once("دورة تدريبية", () => db.trainingCourse.findFirst({ where: { title: { contains: TAG } } }), () => db.trainingCourse.create({
    data: { title: `دورة تجريبية ${TAG}`, startDate: day(7), createdById: by },
  }));
  await once("شهادة موظف", () => db.employeeCertificate.findFirst({ where: { name: { contains: TAG } } }), () => db.employeeCertificate.create({
    data: { employeeId: employee.id, name: `شهادة تجريبية ${TAG}`, addedById: by },
  }));
  await once("تسليم معاملة", () => db.delivery.findFirst({ where: { note: TAG } }), () => db.delivery.create({
    data: { transactionId: tx.id, deliveredAt: day(-1), channel: "HAND", recipientName: "مستلم تجريبي", deliveredById: by, note: TAG },
  }));
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());
