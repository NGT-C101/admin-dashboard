// قراءة بنود الفورم (قوائم متوازية من LineItemsEditor) والتحقق منها — مشتركة بين عروض الأسعار والفواتير
export type Item = { description: string; quantity: number; unitPrice: number; serviceTypeId: string | null };

// البنود تصل كقوائم متوازية: item_desc[] / item_qty[] / item_price[] / item_service[]
export function parseItems(fd: FormData, max = 50): { items?: Item[]; error?: string } {
  const desc = fd.getAll("item_desc").map(String);
  const qty = fd.getAll("item_qty").map(String);
  const price = fd.getAll("item_price").map(String);
  const service = fd.getAll("item_service").map(String);
  const items: Item[] = [];
  for (let i = 0; i < desc.length; i++) {
    const d = desc[i].trim(), q = (qty[i] ?? "").trim(), p = (price[i] ?? "").trim();
    if (!d && !p) continue; // صف فارغ
    const n = i + 1;
    if (d.length < 2) return { error: `يرجى إدخال وصف البند رقم ${n}` };
    if (!/^\d+(\.\d{1,2})?$/.test(q) || Number(q) <= 0 || Number(q) > 99999) return { error: `الكمية في البند رقم ${n} غير صحيحة` };
    if (!/^\d+(\.\d{1,2})?$/.test(p)) return { error: `السعر في البند رقم ${n} يجب أن يكون رقماً (مثال: 1500 أو 1500.50)` };
    items.push({ description: d, quantity: Number(q), unitPrice: Number(p), serviceTypeId: service[i] || null });
  }
  if (items.length === 0) return { error: "يرجى إضافة بند واحد على الأقل" };
  if (items.length > max) return { error: `الحد الأقصى ${max} بنداً` };
  return { items };
}

