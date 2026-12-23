// احتفالية صغيرة عند الإنجاز (معاملة مكتملة، صفقة مكسوبة): قصاصات ذهبية تنطلق من أعلى الشاشة وتختفي خلال ثانية ونصف
// اختيارية: تُطفأ من قائمة الحساب، ولا تظهر مع «تقليل الحركة»
export const CELEBRATE_KEY = "ngt-celebrate";

export function celebrationOn() {
  if (typeof window === "undefined") return false;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce") return false;
  try { return localStorage.getItem(CELEBRATE_KEY) !== "off"; } catch { return true; }
}

const COLORS = ["#e9c46a", "#f6d98b", "#c9a24f", "#10b981", "#ffffff", "#d4a548"];

import { playSound } from "./sound";

export function celebrate() {
  playSound("done");
  if (!celebrationOn()) return;
  const box = document.createElement("div");
  box.className = "fx-confetti";
  box.setAttribute("aria-hidden", "true");
  const n = 34;
  for (let i = 0; i < n; i++) {
    const s = document.createElement("i");
    const angle = (Math.PI * (0.15 + 0.7 * (i / (n - 1)))) + (Math.random() - 0.5) * 0.25; // نصف دائرة نحو الأسفل
    const dist = 140 + Math.random() * 220;
    s.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
    s.style.setProperty("--dy", `${Math.sin(angle) * dist * 0.9 + 60}px`);
    s.style.setProperty("--r", `${Math.round((Math.random() - 0.5) * 720)}deg`);
    s.style.setProperty("--d", `${Math.round(Math.random() * 120)}ms`);
    s.style.background = COLORS[i % COLORS.length];
    if (i % 3 === 0) s.style.borderRadius = "50%";
    box.appendChild(s);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 1700);
}
