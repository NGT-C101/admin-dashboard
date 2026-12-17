// صفحة الوظائف العامة: الوظائف المنشورة والمفتوحة فقط
import Link from "next/link";
import { Briefcase, MapPin } from "lucide-react";
import { db } from "@/lib/db";
import { EMPLOYMENT_TYPES } from "@/lib/recruitment";
import JobsShell from "./Shell";

export const metadata = { title: "الوظائف المتاحة" };
export const dynamic = "force-dynamic";

export default async function JobsPage() {
  const jobs = await db.jobOpening.findMany({
    where: { published: true, status: "OPEN" }, orderBy: { createdAt: "desc" },
    select: { number: true, title: true, location: true, employmentType: true, orgUnit: { select: { name: true } } },
  });
  return (
    <JobsShell>
      <div className="space-y-4 p-5 sm:p-6">
        <p className="text-sm text-neutral-600">انضم إلى فريقنا. اختر الوظيفة المناسبة وقدّم طلبك في دقيقتين.</p>
        <ul className="space-y-3">
          {jobs.map((j) => (
            <li key={j.number}>
              <Link href={`/jobs/${j.number}`} prefetch={false} className="block rounded-2xl border border-neutral-200 p-4 hover:border-[#0d1a3d] hover:bg-neutral-50">
                <b className="text-base text-[#0d1a3d]">{j.title}</b>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600">
                  <span className="flex items-center gap-1"><Briefcase size={13} /> {EMPLOYMENT_TYPES[j.employmentType] ?? j.employmentType}{j.orgUnit ? ` · ${j.orgUnit.name}` : ""}</span>
                  {j.location && <span className="flex items-center gap-1"><MapPin size={13} /> {j.location}</span>}
                </div>
              </Link>
            </li>
          ))}
          {jobs.length === 0 && <li className="rounded-2xl bg-neutral-50 p-6 text-center text-sm text-neutral-500">لا توجد وظائف متاحة حالياً. تابعنا قريباً.</li>}
        </ul>
      </div>
    </JobsShell>
  );
}
