// التوقيع الإلكتروني للموظف: توقيع يُرسم مرة ويُحفظ، ويُعتمد كل إقرار بكلمة المرور مع سجل إثبات كامل
// (قرار المالك 2026-12-01). ليس بديلاً قانونياً عن التوقيع الإلكتروني المعتمد — إثبات داخلي للمنشأة.
import "server-only";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "crypto";
import type { SignatureKind } from "@prisma/client";
import { headers } from "next/headers";
import { clientIp } from "./audit";
import type { CurrentUser } from "./auth";
import { db } from "./db";

export const sigNumber = (n: number) => `SIG-${String(n).padStart(6, "0")}`;
export const SIG_PASSWORD_FIELD = "sigPassword";

export const SIGNATURE_KIND_LABELS: Record<SignatureKind, string> = {
  CUSTODY: "استلام عهدة",
  VIOLATION_REPLY: "إفادة على مخالفة",
  REVIEW_ACK: "الاطلاع على تقييم الأداء",
  GOALS_AGREE: "الموافقة على الأهداف الشهرية",
  ANNOUNCEMENT_ACK: "الإقرار بالاطلاع على إعلان",
  TX_ACCEPT: "استلام معاملة بتعهد",
};

export const textHash = (s: string) => createHash("sha256").update(s.normalize("NFC")).digest("hex");

// يتحقق من التوقيع المحفوظ وكلمة المرور ثم يسجّل التوقيع. يُستدعى قبل تنفيذ الإقرار نفسه.
export async function recordSignature(user: Pick<CurrentUser, "id" | "name">, fd: FormData, doc: { kind: SignatureKind; refId: string; title: string; statement: string }) {
  const u = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true, signatureKey: true, name: true } });
  if (!u?.signatureKey) return { error: "يرجى رسم توقيعك أولاً من «خدماتي ← توقيعي»" } as const;
  const password = String(fd.get(SIG_PASSWORD_FIELD) ?? "");
  if (!password) return { error: "يرجى إدخال كلمة المرور لاعتماد التوقيع" } as const;
  if (!(await bcrypt.compare(password, u.passwordHash))) return { error: "كلمة المرور غير صحيحة — لم يُعتمد التوقيع" } as const;
  const h = await headers();
  const sig = await db.signature.create({
    data: {
      userId: user.id, signerName: u.name, kind: doc.kind, refId: doc.refId, title: doc.title.slice(0, 300), statement: doc.statement.slice(0, 8000),
      textHash: textHash(doc.statement), imageKey: u.signatureKey, ip: await clientIp(), userAgent: h.get("user-agent")?.slice(0, 250) ?? null,
      token: randomBytes(12).toString("hex"),
    },
  });
  return { sig } as const;
}

export const SIGNATURE_SELECT = { id: true, number: true, signerName: true, createdAt: true, token: true, textHash: true, kind: true, title: true } as const;
export async function latestSignature(kind: SignatureKind, refId: string, userId?: string) {
  return db.signature.findFirst({ where: { kind, refId, ...(userId ? { userId } : {}) }, orderBy: { createdAt: "desc" }, select: SIGNATURE_SELECT });
}

// رابط التحقق العام (من عنوان الطلب الحالي)
export async function signatureVerifyUrl(token: string) {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}/verify/sig/${token}`;
}
