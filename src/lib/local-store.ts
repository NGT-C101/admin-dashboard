// تخزين محلي في متصفح المستخدم فقط (آخر ما فتحه + المسودات) — مفتاح لكل مستخدم، ويُمسح عند تسجيل الخروج
const PREFIXES = ["ngt-recent:", "ngt-draft:"];

export function uid() {
  return typeof document === "undefined" ? "" : (document.querySelector<HTMLElement>(".app-shell[data-uid]")?.dataset.uid ?? "");
}

export function readJSON<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
export function writeJSON(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* المساحة ممتلئة أو التخزين معطّل */ }
}

export function clearLocalData() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && PREFIXES.some((p) => k.startsWith(p))) localStorage.removeItem(k);
    }
  } catch { /* لا شيء */ }
}
