"use client";

import { useRouter } from "next/navigation";
import { markNotificationRead } from "./actions";

// فتح الإشعار: يُعلَّم كمقروء ثم ينتقل إلى صفحته
export default function OpenNotification({ id, href, unread, className, children }: {
  id: string; href: string; unread: boolean; className?: string; children: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <a href={href} className={className} onClick={async (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) { if (unread) markNotificationRead(id).catch(() => {}); return; }
      e.preventDefault();
      if (unread) await markNotificationRead(id).catch(() => {});
      router.push(href);
    }}>
      {children}
    </a>
  );
}
