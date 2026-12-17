// خطر جديد في السجل
import { redirect } from "next/navigation";
import { RiskFields } from "@/components/risks/RiskParts";
import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSeeRisks } from "@/lib/risk-server";
import { createRisk } from "../actions";

export const metadata = { title: "خطر جديد" };

export default async function NewRiskPage() {
  const user = await requireUser();
  if (!(await canSeeRisks(user))) redirect("/");
  const users = await db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  return (
    <div className="space-y-6">
      <PageHeader title="خطر جديد" crumbs={[{ label: "الإدارة التنفيذية", href: "/executive" }, { label: "سجل المخاطر", href: "/executive/risks" }, { label: "خطر جديد" }]} />
      <section className="card p-5"><ActionForm action={createRisk} submitLabel="حفظ الخطر"><RiskFields users={users} /></ActionForm></section>
    </div>
  );
}
