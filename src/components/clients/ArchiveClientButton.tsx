"use client";

// زر أرشفة العميل في رأس الملف: يطلب تأكيداً لأن الأرشفة تُخفي العميل من القوائم
import { Archive, ArchiveRestore } from "lucide-react";
import { toggleArchiveClient } from "@/app/(dashboard)/clients/actions";

export default function ArchiveClientButton({ id, archived, name }: { id: string; archived: boolean; name: string }) {
  const msg = archived
    ? `إلغاء أرشفة «${name}»؟ سيعود العميل للظهور في قائمة العملاء.`
    : `أرشفة «${name}»؟ سيختفي العميل من قائمة العملاء والتنبيهات (لا يُحذف شيء، وتبقى معاملاته)، ويمكن إظهاره من خيار «المؤرشفون».`;
  return (
    <form action={toggleArchiveClient} onSubmit={(e) => { if (!window.confirm(msg)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <button className="nx-hero-btn" aria-label={archived ? "إلغاء الأرشفة" : "أرشفة"} title={archived ? "إلغاء الأرشفة" : "أرشفة"}>
        {archived ? <ArchiveRestore size={17} /> : <Archive size={17} />}
      </button>
    </form>
  );
}
