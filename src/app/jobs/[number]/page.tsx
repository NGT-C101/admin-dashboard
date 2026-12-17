// تفاصيل وظيفة منشورة ونموذج التقديم عليها
import Link from "next/link";
import { Briefcase, MapPin, XCircle } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { db } from "@/lib/db";
import { EMPLOYMENT_TYPES } from "@/lib/recruitment";
import { applyJob } from "../actions";
import JobsShell, { inputCls } from "../Shell";

export const dynamic = "force-dynamic";

async function load(n: string) {
  const number = Number(n);
  if (!Number.isInteger(number) || number < 1) return null;
  return db.jobOpening.findFirst({
    where: { number, published: true, status: "OPEN" },
    select: { number: true, title: true, location: true, employmentType: true, description: true, requirements: true, orgUnit: { select: { name: true } } },
  });
}

export async function generateMetadata({ params }: { params: Promise<{ number: string }> }) {
  const j = await load((await params).number);
  return { title: j ? `وظيفة: ${j.title}` : "الوظائف المتاحة" };
}

export default async function JobPage({ params }: { params: Promise<{ number: string }> }) {
  const j = await load((await params).number);
  return (
    <JobsShell>
      {!j ? (
        <div className="space-y-3 p-6">
          <p className="flex items-center gap-2 font-bold text-red-700"><XCircle size={22} /> هذه الوظيفة لم تعد متاحة للتقديم.</p>
          <Link href="/jobs" prefetch={false} className="text-sm text-[#0d1a3d] underline">عرض الوظائف المتاحة</Link>
        </div>
      ) : (
        <div className="space-y-6 p-5 sm:p-6">
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-[#0d1a3d]">{j.title}</h1>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600">
              <span className="flex items-center gap-1"><Briefcase size={13} /> {EMPLOYMENT_TYPES[j.employmentType] ?? j.employmentType}{j.orgUnit ? ` · ${j.orgUnit.name}` : ""}</span>
              {j.location && <span className="flex items-center gap-1"><MapPin size={13} /> {j.location}</span>}
            </div>
            <p className="whitespace-pre-line text-sm leading-7">{j.description}</p>
            {j.requirements && (<><h2 className="pt-2 font-semibold">المتطلبات</h2><p className="whitespace-pre-line text-sm leading-7">{j.requirements}</p></>)}
          </div>
          <ActionForm action={applyJob} submitLabel="إرسال الطلب" className="space-y-3 rounded-2xl bg-neutral-50 p-4">
            <h2 className="font-semibold">التقديم على الوظيفة</h2>
            <input type="hidden" name="job" value={j.number} />
            <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
            <label className="block space-y-1 text-sm"><span>الاسم الكامل *</span><input name="fullName" required minLength={6} maxLength={100} className={inputCls} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-sm"><span>رقم الجوال *</span><input name="phone" required inputMode="tel" dir="ltr" maxLength={20} placeholder="05xxxxxxxx" className={inputCls} /></label>
              <label className="block space-y-1 text-sm"><span>البريد الإلكتروني</span><input name="email" type="email" dir="ltr" maxLength={120} className={inputCls} /></label>
              <label className="block space-y-1 text-sm"><span>المسمى الوظيفي الحالي</span><input name="currentTitle" maxLength={120} className={inputCls} /></label>
              <label className="block space-y-1 text-sm"><span>سنوات الخبرة</span><input name="yearsExp" type="number" min={0} max={60} className={inputCls} /></label>
              <label className="block space-y-1 text-sm"><span>المدينة</span><input name="city" maxLength={60} className={inputCls} /></label>
            </div>
            <label className="block space-y-1 text-sm"><span>نبذة عنك (اختيارية)</span><textarea name="coverNote" rows={3} maxLength={1500} className={inputCls} /></label>
            <label className="block space-y-1 text-sm"><span>السيرة الذاتية (PDF حتى 5 ميجابايت) *</span>
              <input type="file" name="cv" required accept="application/pdf" className="block w-full text-sm file:me-3 file:rounded-lg file:border-0 file:bg-[#0d1a3d] file:px-3 file:py-2 file:text-white" />
            </label>
            <label className="flex items-start gap-2 text-xs text-neutral-600">
              <input type="checkbox" name="consent" required className="mt-0.5 size-4" />
              <span>أوافق على استخدام بياناتي وسيرتي الذاتية لأغراض التوظيف فقط، وفق نظام حماية البيانات الشخصية.</span>
            </label>
          </ActionForm>
        </div>
      )}
    </JobsShell>
  );
}
