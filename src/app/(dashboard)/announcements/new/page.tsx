import { redirect } from "next/navigation";
import { AnnouncementForm } from "@/components/announcements/AnnouncementParts";
import PageHeader from "@/components/ui/PageHeader";
import { canPublish } from "@/lib/announcements";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata = { title: "إعلان جديد" };

export default async function NewAnnouncementPage() {
  const user = await requireUser();
  if (!canPublish(user)) redirect("/announcements");
  const depts = await db.employee.findMany({ where: { status: { not: "TERMINATED" }, orgDepartment: { not: null } }, distinct: ["orgDepartment"], select: { orgDepartment: true }, orderBy: { orgDepartment: "asc" } });
  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader title="إعلان جديد" crumbs={[{ label: "الإعلانات", href: "/announcements" }, { label: "إعلان جديد" }]} />
      <div className="card p-5"><AnnouncementForm departments={depts.map((d) => d.orgDepartment!)} /></div>
    </div>
  );
}
