import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import StageBadge from "@/components/ui/StageBadge";
import { STAGE_PALETTE } from "@/lib/stage-colors";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { saveListItem } from "./actions";

type Item = { id: string; name: string; order: number; active: boolean; kind?: string; govEntityId?: string | null; readyForDelivery?: boolean; color?: string | null;
  maxDays?: number | null; wipLimit?: number | null; requirePlatformRef?: boolean; requireOutput?: boolean; requireReview?: boolean; requireChecklist?: boolean; clientNote?: string | null };
type ListKey = "serviceType" | "govEntity" | "stage";
type Entity = { id: string; name: string };

const KINDS = { OPEN: "جارية", DONE: "مكتملة", CANCELLED: "ملغاة" };

function ItemFields({ list, item, nextOrder, entities, entityId }: {
  list: ListKey; item?: Item; nextOrder?: number; entities?: Entity[]; entityId?: string | null;
}) {
  return (
    <>
      <input type="hidden" name="list" value={list} />
      {item && <input type="hidden" name="id" value={item.id} />}
      <input name="order" type="number" min={0} defaultValue={item?.order ?? nextOrder} title="الترتيب" className="input w-20" />
      <input name="name" required defaultValue={item?.name} placeholder="الاسم" className="input flex-1 min-w-48" />
      {list === "stage" && (
        <select name="kind" defaultValue={item?.kind ?? "OPEN"} className="input w-auto" title="نوع المرحلة">
          {Object.entries(KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      )}
      {list === "stage" && (
        <select name="color" defaultValue={item?.color ?? ""} className="input w-auto" title="لون المرحلة" aria-label="لون المرحلة">
          <option value="">لون تلقائي حسب النوع</option>
          {Object.entries(STAGE_PALETTE).map(([k, c]) => <option key={k} value={k}>{c.name}</option>)}
        </select>
      )}
      {list === "stage" && item && <StageBadge name={item.name} kind={(item.kind ?? "OPEN") as "OPEN"} color={item.color} />}
      {list === "stage" && (
        <select name="readyForDelivery" defaultValue={item?.readyForDelivery ? "on" : "off"} className="input w-auto" title="هل المخرجات جاهزة للتسليم في هذه المرحلة؟">
          <option value="off">—</option>
          <option value="on">جاهزة للتسليم</option>
        </select>
      )}
      {list === "stage" && (item?.kind ?? "OPEN") === "OPEN" && (
        <input name="maxDays" type="number" min={1} max={365} defaultValue={item?.maxDays ?? ""} placeholder="أقصى أيام" aria-label="الحد الأقصى لأيام المرحلة"
          title="الحد الأقصى للبقاء في المرحلة بالأيام — بعده يُنبَّه المسؤول، وعند ضعفه المدير المباشر، وعند ثلاثة أضعافه الإدارة" className="input w-28" />
      )}
      {list === "stage" && (item?.kind ?? "OPEN") === "OPEN" && (
        <input name="wipLimit" type="number" min={1} max={999} defaultValue={item?.wipLimit ?? ""} placeholder="حد المعاملات" aria-label="حد العمل الجاري"
          title="حد العمل الجاري (WIP): أقصى عدد معاملات في المرحلة في وقت واحد — يظهر باللون الأحمر في لوحة المتابعة عند تجاوزه" className="input w-32" />
      )}
      {list === "stage" && (
        <select name="requirePlatformRef" defaultValue={item?.requirePlatformRef ? "on" : "off"} className="input w-auto" aria-label="شرط رقم المنصة" title="لا يُسمح بالانتقال لهذه المرحلة قبل إدخال رقم الطلب على المنصة">
          <option value="off">بلا شرط رقم المنصة</option>
          <option value="on">تتطلب رقم المنصة</option>
        </select>
      )}
      {list === "stage" && (
        <select name="requireOutput" defaultValue={item?.requireOutput ? "on" : "off"} className="input w-auto" aria-label="شرط المخرجات" title="لا يُسمح بالانتقال لهذه المرحلة قبل رفع مستند مخرَج">
          <option value="off">بلا شرط مخرجات</option>
          <option value="on">تتطلب رفع مخرَج</option>
        </select>
      )}
      {list === "stage" && (
        <select name="requireReview" defaultValue={item?.requireReview ? "on" : "off"} className="input w-auto" aria-label="شرط المراجعة" title="لا يُسمح بالانتقال لهذه المرحلة قبل موافقة المراجع (المدير المباشر أو الإدارة)">
          <option value="off">بلا مراجعة</option>
          <option value="on">تتطلب موافقة المراجعة</option>
        </select>
      )}
      {list === "stage" && (item?.kind ?? "OPEN") !== "CANCELLED" && (
        <select name="requireChecklist" defaultValue={item?.requireChecklist ? "on" : "off"} className="input w-auto" aria-label="شرط قائمة الفحص" title="لا يُسمح بالانتقال لهذه المرحلة قبل تأشير كل بنود قائمة فحص الخدمة (تُضبط من مكتبة الإجراءات)">
          <option value="off">بلا شرط قائمة الفحص</option>
          <option value="on">تتطلب إكمال قائمة الفحص</option>
        </select>
      )}
      {list === "stage" && (item?.kind ?? "OPEN") !== "CANCELLED" && (
        <input name="clientNote" maxLength={500} defaultValue={item?.clientNote ?? ""} className="input basis-full"
          placeholder="رسالة العميل عند دخول المرحلة (اختياري) — مثال: تم رفع طلبكم على المنصة وننتظر رد {{الشركة}}…"
          aria-label="رسالة العميل عند دخول المرحلة" title="تظهر جاهزة للإرسال على واتساب عند نقل المعاملة لهذه المرحلة. المتغيرات: {{اسم_العميل}} {{الشركة}} {{رقم_المعاملة}} {{عنوان_المعاملة}} {{المرحلة}} {{الموعد}} {{رابط_المتابعة}} {{الموظف}}" />
      )}
      {list === "serviceType" && entities && (
        <select name="govEntityId" defaultValue={item?.govEntityId ?? entityId ?? ""} className="input w-auto max-w-56" title="الجهة">
          <option value="">خدمة عامة</option>
          {entities.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      )}
      {item && (
        <select name="active" defaultValue={item.active ? "on" : "off"} className="input w-auto">
          <option value="on">مفعّل</option>
          <option value="off">موقوف</option>
        </select>
      )}
    </>
  );
}

function ItemRows({ list, items, entities }: { list: ListKey; items: Item[]; entities?: Entity[] }) {
  return (
    <div className="space-y-3">
      {items.map((item) => (
        <ActionForm key={item.id} action={saveListItem} submitLabel="حفظ" resetOnSuccess={false}
          className={`flex flex-wrap items-center gap-2 ${item.active ? "" : "opacity-50"}`}>
          <ItemFields list={list} item={item} entities={entities} />
        </ActionForm>
      ))}
    </div>
  );
}

function AddRow({ list, items, entities, entityId }: { list: ListKey; items: Item[]; entities?: Entity[]; entityId?: string | null }) {
  const nextOrder = Math.max(-1, ...items.map((i) => i.order)) + 1;
  return (
    <ActionForm action={saveListItem} submitLabel="إضافة" className="flex flex-wrap items-center gap-2">
      <ItemFields list={list} nextOrder={nextOrder} entities={entities} entityId={entityId} />
    </ActionForm>
  );
}

function ListCard({ title, hint, list, items }: { title: string; hint: string; list: ListKey; items: Item[] }) {
  return (
    <section className="card p-5 space-y-4">
      <div>
        <h2 className="font-semibold">{title}</h2>
        <p className="text-sm text-neutral-500">{hint}</p>
      </div>
      <ItemRows list={list} items={items} />
      <div className="border-t border-neutral-100 pt-4">
        <p className="text-sm font-medium mb-2">إضافة جديد</p>
        <AddRow list={list} items={items} />
      </div>
    </section>
  );
}

export default async function ListsPage() {
  await requireAdmin();
  const [services, entities, stages] = await Promise.all([
    db.serviceType.findMany({ orderBy: { order: "asc" } }),
    db.govEntity.findMany({ orderBy: { order: "asc" } }),
    db.stage.findMany({ orderBy: { order: "asc" } }),
  ]);
  const groups: { id: string | null; name: string; items: Item[] }[] = [
    ...entities.map((e) => ({ id: e.id as string | null, name: e.name, items: services.filter((s) => s.govEntityId === e.id) })),
    { id: null, name: "خدمات عامة (غير مرتبطة بجهة)", items: services.filter((s) => !s.govEntityId) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="القوائم والمراحل" crumbs={[{ label: "الإعدادات" }, { label: "القوائم والمراحل" }]} />
      <p className="text-sm text-neutral-600">
        الرقم الصغير على اليمين هو <b>الترتيب</b>. لإيقاف عنصر دون حذفه اختر &quot;موقوف&quot;، ولن يظهر حينها في المعاملات الجديدة.
      </p>

      <ListCard title="مراحل المعاملة" list="stage" items={stages}
        hint="تبدأ المعاملة الجديدة من أول مرحلة جارية، ولا تظهر المراحل المكتملة والملغاة في لوحة المتابعة. المعاملات في المراحل المعلَّمة «جاهزة للتسليم» تظهر في صفحة تسليم المخرجات." />

      <ListCard title="الجهات والمنصات الحكومية" list="govEntity" items={entities}
        hint="الجهات الحكومية التي تُنجز لديها المعاملات" />

      <section className="card p-5 space-y-4">
        <div>
          <h2 className="font-semibold">الخدمات حسب الجهة</h2>
          <p className="text-sm text-neutral-500">
            عند اختيار جهة في المعاملة تظهر خدماتها إضافة إلى الخدمات العامة. اضغط على أي جهة لعرض خدماتها،
            ولنقل خدمة إلى جهة أخرى غيّر الجهة المجاورة لها ثم اضغط &quot;حفظ&quot;.
          </p>
        </div>
        {groups.map((g) => (
          <details key={g.id ?? "general"} className="rounded-lg border border-neutral-200">
            <summary className="cursor-pointer select-none p-3 font-medium flex items-center justify-between">
              <span>{g.name}</span>
              <span className="text-xs rounded-full bg-neutral-100 px-2 py-0.5">
                {g.items.filter((i) => i.active).length} خدمة
              </span>
            </summary>
            <div className="border-t border-neutral-100 p-3 space-y-4">
              <ItemRows list="serviceType" items={g.items} entities={entities} />
              <div className={g.items.length ? "border-t border-neutral-100 pt-3" : ""}>
                <p className="text-sm font-medium mb-2">إضافة خدمة {g.id ? `لـ ${g.name}` : "عامة"}</p>
                <AddRow list="serviceType" items={g.items} entities={entities} entityId={g.id} />
              </div>
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}
