import { PrismaClient } from "@prisma/client";

// العميل الأساسي (بدون سجل التدقيق) — يُستخدم لكتابة سجل التدقيق نفسه
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
export const baseDb = globalForPrisma.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = baseDb;

const WRITES = new Set(["create", "createMany", "createManyAndReturn", "update", "updateMany", "updateManyAndReturn", "upsert", "delete", "deleteMany"]);

// كل إضافة أو تعديل أو حذف يُسجَّل تلقائياً في سجل التدقيق (lib/audit.ts) — فشل التسجيل لا يُفشل العملية.
// النوع يبقى PrismaClient حتى تعمل الدوال التي تستقبل db أو tx كما هي (الامتداد لا يغيّر شكل الاستعلامات).
const extended = baseDb.$extends({
  name: "audit",
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const result = await query(args);
        if (WRITES.has(operation)) {
          try {
            const { auditWrite } = await import("./audit");
            await auditWrite(model, operation, args, result);
          } catch (e) {
            console.error("audit failed", e);
          }
        }
        return result;
      },
    },
  },
});

export const db = extended as unknown as PrismaClient;
