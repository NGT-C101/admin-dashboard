"use client";

// تسجيل الخروج: يمسح المسودات و«آخر ما فتحته» من هذا المتصفح أولاً
import { LogOut } from "lucide-react";
import { clearLocalData } from "@/lib/local-store";

export default function LogoutForm({ action }: { action: () => void | Promise<void> }) {
  return (
    <form action={action} onSubmit={() => clearLocalData()}>
      <button><LogOut size={16} className="text-rose-300" /> تسجيل الخروج</button>
    </form>
  );
}
