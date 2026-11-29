"use client";

import { Trash2 } from "lucide-react";
import { deleteComment } from "@/app/(dashboard)/requests/tx-extra-actions";

// زر حذف التعليق مع تأكيد
export default function DeleteCommentButton({ eventId }: { eventId: string }) {
  return (
    <form action={deleteComment} className="mr-auto"
      onSubmit={(e) => { if (!window.confirm("هل تريد حذف هذا التعليق نهائياً مع مرفقاته؟")) e.preventDefault(); }}>
      <input type="hidden" name="eventId" value={eventId} />
      <button className="rounded-lg p-1.5 opacity-60 hover:bg-white hover:text-rose-600 hover:opacity-100" aria-label="حذف التعليق" title="حذف التعليق">
        <Trash2 size={15} />
      </button>
    </form>
  );
}
