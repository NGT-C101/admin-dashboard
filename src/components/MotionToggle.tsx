"use client";

// «تقليل الحركة»: يوقف التأثيرات المتحركة في المنصة على هذا الجهاز (يُحفظ محلياً)
import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

export default function MotionToggle() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => { setReduce(document.documentElement.dataset.motion === "reduce"); }, []);
  const toggle = () => {
    const next = !reduce;
    if (next) document.documentElement.dataset.motion = "reduce"; else delete document.documentElement.dataset.motion;
    try { localStorage.setItem("ngt-motion", next ? "reduce" : "full"); } catch {}
    setReduce(next);
  };
  return (
    <button type="button" onClick={toggle} role="switch" aria-checked={reduce}>
      <Sparkles size={16} className="text-gold-300" /> {reduce ? "تشغيل الحركة والتأثيرات" : "تقليل الحركة"}
    </button>
  );
}
