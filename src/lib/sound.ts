// أصوات خفيفة جداً للإنجاز والإشعار — اختيارية ومقفولة افتراضياً (تُفعَّل من «حسابي ← المظهر»)
// تُولَّد بالمتصفح (Web Audio) بلا ملفات صوتية.
export const SOUND_KEY = "ngt-sound";

export function soundOn() {
  if (typeof window === "undefined") return false;
  try { return localStorage.getItem(SOUND_KEY) === "on"; } catch { return false; }
}

let ctx: AudioContext | null = null;

export function playSound(kind: "done" | "notify", force = false) {
  if (!force && !soundOn()) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    const notes = kind === "done" ? [659.25, 783.99, 1046.5] : [880, 1174.66];
    const t0 = ctx.currentTime + 0.01;
    notes.forEach((f, i) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const s = t0 + i * 0.09;
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.06, s + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.35);
      o.connect(g).connect(ctx!.destination);
      o.start(s);
      o.stop(s + 0.4);
    });
  } catch { /* المتصفح لا يدعم الصوت */ }
}
