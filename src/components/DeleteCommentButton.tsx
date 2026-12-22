"use client";

import { startTransition } from "react";
import { Trash2 } from "lucide-react";
import { scheduleUndoable } from "@/lib/undo";
import { deleteComment } from "@/app/(dashboard)/requests/tx-extra-actions";

// زر حذف التعليق مع مهلة تراجع
export default function DeleteCommentButton({ eventId }: { eventId: string }) {
  return (
    <form action={deleteComment} className="mr-auto"
      onSubmit={(e) => {
        // الحذف بعد ٥ ثوانٍ مع زر «تراجع»
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        scheduleUndoable("تم حذف التعليق", () => startTransition(() => { void deleteComment(fd); }));
      }}>
      <input type="hidden" name="eventId" value={eventId} />
      <button className="rounded-lg p-1.5 opacity-60 hover:bg-white hover:text-rose-600 hover:opacity-100" aria-label="حذف التعليق" title="حذف التعليق">
        <Trash2 size={15} />
      </button>
    </form>
  );
}
