import "server-only";
// كل اللي محتاج متابعة في العملاء: متابعات، مستندات وسجلات هتنتهي، عقود قربت تخلص
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { endOfToday, inDays } from "./clients";

export const ALERT_HORIZON_DAYS = 60; // المستندات والسجلات: نبّه قبلها بـ 60 يوم
export const CONTRACT_HORIZON_DAYS = 30;

type Scope = { clientId?: string; managerId?: string; followUpAssigneeId?: string };

export async function getClientAlerts(scope: Scope = {}) {
  const docHorizon = inDays(ALERT_HORIZON_DAYS);
  const contractHorizon = inDays(CONTRACT_HORIZON_DAYS);
  const clientWhere: Prisma.ClientWhereInput = {
    ...(scope.clientId ? { id: scope.clientId } : { archivedAt: null }),
    ...(scope.managerId ? { accountManagerId: scope.managerId } : {}),
  };
  const viaClient = { client: clientWhere };
  const docOwner: Prisma.DocumentWhereInput = { OR: [{ client: clientWhere }, { company: { client: clientWhere } }] };

  const workerDocs = [{ iqamaExpiry: { lte: docHorizon } }, { workPermitExpiry: { lte: docHorizon } }, { insuranceExpiry: { lte: docHorizon } }, { passportExpiry: { lte: docHorizon } }];
  const [followUps, documents, crs, contracts, workers, compliance, reps, branches] = await Promise.all([
    db.interaction.findMany({
      where: {
        ...viaClient,
        followUpDone: false,
        followUpAt: { not: null, lte: inDays(7) },
        ...(scope.followUpAssigneeId ? { assigneeId: scope.followUpAssigneeId } : {}),
      },
      include: { client: { select: { id: true, name: true } }, assignee: { select: { name: true } } },
      orderBy: { followUpAt: "asc" },
    }),
    db.document.findMany({
      where: { ...docOwner, expiresAt: { not: null, lte: docHorizon } },
      include: {
        client: { select: { id: true, name: true } },
        company: { select: { id: true, name: true, client: { select: { id: true, name: true } } } },
      },
      orderBy: { expiresAt: "asc" },
    }),
    db.company.findMany({
      where: { ...viaClient, crExpiry: { not: null, lte: docHorizon } },
      select: { id: true, name: true, crNumber: true, crExpiry: true, client: { select: { id: true, name: true } } },
      orderBy: { crExpiry: "asc" },
    }),
    db.contract.findMany({
      where: { ...viaClient, cancelledAt: null, endDate: { not: null, lte: contractHorizon, gte: inDays(-90) } },
      include: { client: { select: { id: true, name: true } }, company: { select: { name: true } } },
      orderBy: { endDate: "asc" },
    }),
    // وثائق عمالة الشركات (إقامة، رخصة عمل، تأمين، جواز)
    db.companyWorker.findMany({
      where: { status: { in: ["ACTIVE", "VACATION", "ABSCONDED"] }, company: viaClient, OR: workerDocs },
      select: {
        id: true, name: true, iqamaNumber: true, iqamaExpiry: true, workPermitExpiry: true, insuranceExpiry: true, passportExpiry: true,
        company: { select: { id: true, name: true, client: { select: { id: true, name: true } } } },
        transactions: { where: { stage: { kind: "OPEN" } }, select: { id: true }, take: 1 },
      },
      take: 300,
    }),
    // الالتزامات النظامية للشركات (رخص وشهادات)
    db.companyCompliance.findMany({
      where: { notApplicable: false, expiryDate: { not: null, lte: docHorizon }, company: viaClient },
      select: {
        id: true, title: true, number: true, expiryDate: true,
        company: { select: { id: true, name: true, client: { select: { id: true, name: true } } } },
        transactions: { where: { stage: { kind: "OPEN" } }, select: { id: true }, take: 1 },
      },
      orderBy: { expiryDate: "asc" },
      take: 300,
    }),
    db.clientRepresentative.findMany({
      where: { authExpiry: { not: null, lte: docHorizon }, client: clientWhere },
      select: { id: true, name: true, role: true, authExpiry: true, client: { select: { id: true, name: true } } },
      orderBy: { authExpiry: "asc" }, take: 200,
    }),
    db.companyBranch.findMany({
      where: { company: viaClient, OR: [{ crExpiry: { lte: docHorizon } }, { licenseExpiry: { lte: docHorizon } }] },
      select: { id: true, name: true, crExpiry: true, licenseExpiry: true, company: { select: { id: true, name: true, client: { select: { id: true, name: true } } } } },
      take: 200,
    }),
  ]);

  const today = endOfToday();
  const now = new Date();
  return {
    followUps,
    documents,
    crs,
    contracts,
    workers,
    compliance,
    reps,
    branches,
    counts: {
      followUpsDue: followUps.filter((f) => f.followUpAt! <= today).length,
      expired: documents.filter((d) => d.expiresAt! < now).length + crs.filter((c) => c.crExpiry! < now).length
        + workers.filter((w) => [w.iqamaExpiry, w.workPermitExpiry, w.insuranceExpiry, w.passportExpiry].some((d) => d && d < now)).length
        + compliance.filter((x) => x.expiryDate! < now).length
        + reps.filter((r) => r.authExpiry! < now).length
        + branches.filter((b) => [b.crExpiry, b.licenseExpiry].some((d) => d && d < now)).length,
      total: followUps.filter((f) => f.followUpAt! <= today).length + documents.length + crs.length + contracts.length + workers.length + compliance.length + reps.length + branches.length,
    },
  };
}
export type ClientAlerts = Awaited<ReturnType<typeof getClientAlerts>>;
