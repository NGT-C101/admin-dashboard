// الحذف بمهلة تراجع: الإجراء لا يُرسل للخادم إلا بعد ٥ ثوانٍ، وزر «تراجع» يلغيه
export const UNDO_MS = 5000;
export type UndoJob = { id: number; label: string; run: () => void };
let seq = 0;

export function scheduleUndoable(label: string, run: () => void) {
  window.dispatchEvent(new CustomEvent<UndoJob>("ngt:undoable", { detail: { id: ++seq, label, run } }));
}

// أزرار الحذف التي تأخذ مهلة التراجع بدل نافذة التأكيد
export const isDeleteLabel = (label: string) => /^حذف/.test(label.trim());
