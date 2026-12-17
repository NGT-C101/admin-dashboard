// دفعة معاملات متطابقة: أدوات مشتركة (بدون قاعدة بيانات) للتحقق من البنود وبناء العناوين
export const BATCH_MAX = 100;
export const BATCH_EXPIRY_DAYS = 60; // عمال تنتهي إقاماتهم خلال هذه المدة يُحدَّدون مبدئياً

// بنود إضافية: سطر لكل معاملة، بدون تكرار أو أسطر فارغة
export function parseBatchLines(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of raw.split(/\r?\n/)) {
    const v = l.replace(/\s+/g, " ").trim().slice(0, 120);
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

// عنوان كل معاملة: العنوان الأساسي — اسم البند
export const batchItemTitle = (base: string, item: string) => `${base.trim()} — ${item.trim()}`.slice(0, 200);

export type BatchProgress = { total: number; done: number; open: number; canceled: number; overdue: number };
export const batchPercent = (p: BatchProgress) => {
  const active = p.total - p.canceled;
  return active > 0 ? Math.round((p.done / active) * 100) : 0;
};

// المسار المسموح للرجوع بعد الإجراء الجماعي من صفحة الدفعة
export const batchPath = (id: string) => `/requests/batches/${id}`;
export const isBatchPath = (p: string) => /^\/requests\/batches\/[a-z0-9]{10,40}$/.test(p);
