import Link from "next/link";
import { redirect } from "next/navigation";
import { Tv } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { boardPath, getBoardSettings } from "@/lib/board";

export const dynamic = "force-dynamic";

// اختصار القائمة الجانبية «شاشة المكتب»: يفتح الشاشة إن كان رابطها مفعّلاً، وإلا يوجّه المدير لإعداداتها
export default async function OfficeBoardShortcut() {
  const user = await requireUser();
  const s = await getBoardSettings();
  if (s.token) redirect(boardPath(s.token));
  if (user.isAdmin) redirect("/leaderboard#board");
  return (
    <div className="space-y-6">
      <PageHeader title="شاشة المكتب" crumbs={[{ label: "الرئيسية", href: "/" }, { label: "شاشة المكتب" }]} />
      <div className="card flex flex-col items-center gap-3 p-10 text-center">
        <Tv size={40} className="text-neutral-400" />
        <p className="text-lg font-semibold">شاشة المكتب غير مفعّلة حالياً.</p>
        <p className="text-sm text-neutral-600">يفعّلها مدير النظام من صفحة «لوحة الشرف».</p>
        <Link href="/leaderboard" className="link text-sm">الذهاب إلى لوحة الشرف</Link>
      </div>
    </div>
  );
}
