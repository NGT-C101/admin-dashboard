import Link from "next/link";
import { FileText, Plus } from "lucide-react";
import Badge from "@/components/ui/Badge";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { TEMPLATE_TYPES } from "@/lib/contract-doc";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";

export const metadata = { title: "صيغ العقود" };

export default async function TemplatesPage() {
  await requireSection("clients", "MANAGE");
  const list = await db.contractTemplate.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { _count: { select: { contracts: true } } } });
  return (
    <div className="space-y-6">
      <PageHeader title="صيغ العقود" crumbs={[{ label: "العقود والاتفاقيات", href: "/clients/contracts" }, { label: "صيغ العقود" }]}
        actions={<Link href="/clients/contracts/templates/new" className="btn-primary"><Plus size={16} aria-hidden="true" /> صيغة جديدة</Link>} />
      <p className="text-sm text-navy-100">الصيغة هي النص الثابت للعقد. عند إنشاء عقد تُنسخ الصيغة إليه، فتعديل الصيغة لاحقاً لا يغيّر العقود السابقة.</p>
      <div className="card p-0">
        <ul className="divide-y divide-neutral-100">
          {list.map((t) => (
            <li key={t.id}>
              <Link href={`/clients/contracts/templates/${t.id}`} className={`flex flex-wrap items-center gap-3 p-4 hover:bg-neutral-50 ${t.active ? "" : "opacity-60"}`}>
                <span className="size-10 shrink-0 rounded-xl bg-green-50 text-green-700 flex items-center justify-center" aria-hidden="true"><FileText size={18} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-navy-900">{t.name}</span>
                  <span className="block text-xs text-neutral-500">{TEMPLATE_TYPES[t.type]} · {(t.clauses as unknown[]).length} بنود · {t.services.length} خدمة · استُخدمت في {t._count.contracts} عقد · آخر تعديل {formatDate(t.updatedAt)}</span>
                </span>
                {!t.active && <Badge className="bg-neutral-100 text-neutral-600 ring-neutral-200">موقوفة</Badge>}
              </Link>
            </li>
          ))}
          {list.length === 0 && <li className="p-8 text-center text-neutral-500">لا توجد صيغ</li>}
        </ul>
      </div>
    </div>
  );
}
