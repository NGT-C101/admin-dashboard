// لحظة بدء السحب: تُلتقط صورة البطاقة وهي «مرفوعة» (ميل بسيط وظل)، ثم تعود البطاقة الأصلية لمكانها كموضع فارغ
export function liftForDrag(el: HTMLElement) {
  el.classList.add("fx-lifting");
  requestAnimationFrame(() => el.classList.remove("fx-lifting"));
}

// البطاقة التي نُقلت تومض في مكانها الجديد
export function flashLanded(id: string) {
  setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`[data-drag-id="${CSS.escape(id)}"]`);
    if (!el) return;
    el.classList.remove("fx-flash");
    void el.offsetWidth;
    el.classList.add("fx-flash");
  }, 60);
}
