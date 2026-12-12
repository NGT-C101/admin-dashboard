"use client";

// زر «تذكير واتساب»: يفتح المحادثة برسالة جاهزة ويسجّل التذكير في سجل التحصيل
import { MessageCircle } from "lucide-react";
import { useTransition } from "react";
import { logReminder } from "@/app/(dashboard)/accounts/collection-actions";

export default function ReminderButton({ clientId, href, label = "تذكير واتساب", small }: { clientId: string; href: string; label?: string; small?: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        window.open(href, "_blank", "noopener,noreferrer");
        start(async () => { await logReminder(clientId); });
      }}
      className={`btn-secondary ${small ? "!px-2 !py-1 !text-xs" : ""}`}
    >
      <MessageCircle size={small ? 14 : 16} /> {label}
    </button>
  );
}
